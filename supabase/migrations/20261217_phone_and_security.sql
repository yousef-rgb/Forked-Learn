-- Forked Learn — phone numbers + security hardening. SAFE TO RE-RUN; no rows are changed or deleted.

-- ───────────── 1) phone number ─────────────
-- Stored in E.164 (+201012345678). Private: profiles is readable only by its owner (RLS).
-- The browser validates against full numbering plans (libphonenumber); the database enforces the E.164 shape
-- for every country and the exact mobile plan for Egypt (010 / 011 / 012 / 015).
alter table public.profiles add column if not exists phone text;

create or replace function public.is_valid_phone(p_phone text)
returns boolean language sql immutable set search_path = '' as $$
  select p_phone ~ '^\+[1-9][0-9]{7,14}$' and (p_phone not like '+20%' or p_phone ~ '^\+201[0125][0-9]{8}$')
$$;
revoke all on function public.is_valid_phone(text) from public, anon;
grant execute on function public.is_valid_phone(text) to authenticated;

alter table public.profiles drop constraint if exists profiles_phone_valid;
alter table public.profiles add constraint profiles_phone_valid check (phone is null or public.is_valid_phone(phone));

-- Signup trigger: keeps the phone typed on the signup form. A malformed phone on an email signup is rejected.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  meta  jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  uname text;
  nm    text;
  ph    text := nullif(btrim(meta->>'phone'), '');
begin
  uname := lower(regexp_replace(
             split_part(coalesce(nullif(meta->>'username', ''), nullif(meta->>'user_name', ''),
                                 nullif(meta->>'preferred_username', ''), new.email, ''), '@', 1),
             '[^a-zA-Z0-9_]', '', 'g'));
  uname := left(coalesce(nullif(uname, ''), 'adventurer'), 16);
  nm    := coalesce(nullif(trim(meta->>'name'), ''), nullif(trim(meta->>'full_name'), ''), initcap(uname));

  if ph is not null and not public.is_valid_phone(ph) then
    if coalesce(new.raw_app_meta_data->>'provider', 'email') = 'email' then raise exception 'invalid_phone'; end if;
    ph := null;
  end if;

  insert into public.profiles (id, name, username, phone)
  values (new.id, left(nm, 60), uname, ph)
  on conflict (id) do nothing;

  return new;
end;
$$;

-- ───────────── 2) profile field limits (the API is public: never trust the form) ─────────────
alter table public.profiles drop constraint if exists profiles_field_limits;
alter table public.profiles add constraint profiles_field_limits check (
  char_length(name) between 1 and 60 and char_length(username) between 1 and 16
  and char_length(coalesce(goal, '')) <= 100 and char_length(coalesce(level, '')) <= 100
  and coalesce(daily_minutes, 0) between 0 and 600
);

-- ───────────── 3) remove the old duplicate policies (they applied to every role) ─────────────
drop policy if exists "Users can view their own profile"      on public.profiles;
drop policy if exists "Users can insert their own profile"    on public.profiles;
drop policy if exists "Users can update their own profile"    on public.profiles;
drop policy if exists "Users can view their own game state"   on public.game_states;
drop policy if exists "Users can insert their own game state" on public.game_states;
drop policy if exists "Users can update their own game state" on public.game_states;

-- ───────────── 4) least privilege ─────────────
-- TRUNCATE ignores Row Level Security, so no client role should hold it.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;

-- Trigger functions are never meant to be called through the API.
revoke all on function public.handle_new_user() from public, anon, authenticated;
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke all on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- ───────────── 5) leaderboard: the browser can no longer post any XP it likes ─────────────
-- Learning XP is computed in the browser, so the server caps it at what the curriculum can actually pay:
-- learning_xp_cap (all lessons, quests, paths, achievements) + one daily bonus per day the account has existed.
-- Raise learning_xp_cap when lessons are added.
insert into public.play_config (key, int_value) values ('learning_xp_cap', 12000) on conflict (key) do nothing;

create or replace function public.leaderboard_submit(p_xp integer)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); nm text; cap integer;
begin
  if uid is null then return; end if;
  select public.play_cfg('learning_xp_cap') + 25 * ((now()::date - coalesce(u.created_at, now())::date) + 2) into cap from auth.users u where u.id = uid;
  select left(coalesce(nullif(split_part(trim(name), ' ', 1), ''), 'Adventurer'), 24) into nm from public.profiles where id = uid;
  insert into public.leaderboard as l (user_id, display_name, xp, updated_at)
  values (uid, coalesce(nm, 'Adventurer'), least(greatest(coalesce(p_xp, 0), 0), coalesce(cap, 0)), now())
  on conflict (user_id) do update set xp = excluded.xp, display_name = excluded.display_name, updated_at = now();
end $$;

create or replace function public.leaderboard_set_hidden(p_hidden boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.leaderboard set hidden = coalesce(p_hidden, false) where user_id = (select auth.uid());
end $$;

-- ───────────── 6) certificate numbers can no longer be guessed ─────────────
-- Verification is public and returns the holder's full name, so sequential numbers allowed harvesting every name.
-- Certificates already issued keep their number.
create or replace function public.masar_issue_certificate(p_track text)
returns public.masar_certificates language plpgsql security definer set search_path = '' as $$
declare
  uid     uuid := (select auth.uid());
  need    constant integer := 10;            -- lessons per Masar course
  nm      text;
  n_done  integer;
  done_at timestamptz;
  cert    public.masar_certificates;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_track is null or p_track not in ('js', 'python', 'cs') then raise exception 'unknown_track'; end if;

  select * into cert from public.masar_certificates where user_id = uid and track = p_track;
  if found then return cert; end if;

  select count(*), max(updated_at) into n_done, done_at
  from public.masar_progress where user_id = uid and track = p_track and done and lesson between 1 and need;
  if n_done < need then raise exception 'course_not_complete'; end if;

  select regexp_replace(btrim(name), ' {2,}', ' ', 'g') into nm from public.profiles where id = uid;
  if nm is null or nm = '' or not public.is_valid_person_name(nm) or position(' ' in nm) = 0 then
    raise exception 'invalid_name';
  end if;

  insert into public.masar_certificates (user_id, track, full_name, cert_no, completed_at)
  values (uid, p_track, left(nm, 60),
          'FL-' || case p_track when 'cs' then 'CS' when 'python' then 'PY' else 'JS' end || '-' ||
            to_char(now() at time zone 'utc', 'YYYY') || '-' || upper(left(replace(gen_random_uuid()::text, '-', ''), 10)),
          coalesce(done_at, now()))
  on conflict (user_id, track) do nothing;

  select * into cert from public.masar_certificates where user_id = uid and track = p_track;
  return cert;
end;
$$;
