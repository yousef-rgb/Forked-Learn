-- Forked Learn — database setup (profiles + game_states + masar_progress + masar_certificates + AI chat history & files, Row Level Security, signup trigger)
--
-- HOW TO RUN: Supabase Dashboard → SQL Editor → New query → paste this whole file → Run.
-- SAFE TO RE-RUN: it only creates what is missing and re-creates policies/trigger. It never drops
-- tables, columns or rows, so existing users and their progress are preserved.

-- ───────────── profiles ─────────────
create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  name          text not null default 'Adventurer',
  username      text not null default 'adventurer',
  goal          text,
  level         text,
  track         text,
  daily_minutes integer,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Bring a pre-existing table up to the shape the app expects (no-ops when the column already exists).
alter table public.profiles add column if not exists name          text;
alter table public.profiles add column if not exists username      text;
alter table public.profiles add column if not exists goal          text;
alter table public.profiles add column if not exists level         text;
alter table public.profiles add column if not exists track         text;
alter table public.profiles add column if not exists daily_minutes integer;
alter table public.profiles add column if not exists created_at    timestamptz default now();
alter table public.profiles add column if not exists updated_at    timestamptz default now();

-- ───────────── game_states (one JSON progress document per user) ─────────────
create table if not exists public.game_states (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  state      jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.game_states add column if not exists state      jsonb default '{}'::jsonb;
alter table public.game_states add column if not exists updated_at timestamptz default now();

-- Keep a single row from growing without bound (1 MB is far above real usage).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'game_states_state_size') then
    alter table public.game_states add constraint game_states_state_size check (pg_column_size(state) < 1000000);
  end if;
end $$;

-- ───────────── Row Level Security: every user can only touch their own rows ─────────────
alter table public.profiles    enable row level security;
alter table public.game_states enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_select_own" on public.profiles for select to authenticated using      ((select auth.uid()) = id);
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "profiles_update_own" on public.profiles for update to authenticated using      ((select auth.uid()) = id) with check ((select auth.uid()) = id);

drop policy if exists "game_states_select_own" on public.game_states;
drop policy if exists "game_states_insert_own" on public.game_states;
drop policy if exists "game_states_update_own" on public.game_states;
create policy "game_states_select_own" on public.game_states for select to authenticated using      ((select auth.uid()) = user_id);
create policy "game_states_insert_own" on public.game_states for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "game_states_update_own" on public.game_states for update to authenticated using      ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Signed-out visitors (anon) get no access at all; signed-in users get no DELETE (rows go with the account).
revoke all on public.profiles    from anon;
revoke all on public.game_states from anon;
grant select, insert, update on public.profiles    to authenticated;
grant select, insert, update on public.game_states to authenticated;

-- ───────────── masar_progress (Masar Neonz: one row per user + track + lesson) ─────────────
-- Quiz results are written through masar_save_result(), which keeps the best score and never un-completes a lesson,
-- so an old device can never overwrite progress made on another one.
create table if not exists public.masar_progress (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  track      text        not null check (track in ('js', 'python', 'cs')),
  lesson     integer     not null check (lesson between 1 and 100),
  best       integer     not null default 0 check (best >= 0),
  total      integer     not null default 0 check (total >= 0),
  done       boolean     not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, track, lesson),
  check (best <= total)
);

alter table public.masar_progress enable row level security;

drop policy if exists "masar_progress_select_own" on public.masar_progress;
drop policy if exists "masar_progress_insert_own" on public.masar_progress;
drop policy if exists "masar_progress_update_own" on public.masar_progress;
drop policy if exists "masar_progress_delete_own" on public.masar_progress;
create policy "masar_progress_select_own" on public.masar_progress for select to authenticated using      ((select auth.uid()) = user_id);
create policy "masar_progress_insert_own" on public.masar_progress for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "masar_progress_update_own" on public.masar_progress for update to authenticated using      ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- DELETE is needed only for Settings → Reset progress (own rows only).
create policy "masar_progress_delete_own" on public.masar_progress for delete to authenticated using      ((select auth.uid()) = user_id);

revoke all on public.masar_progress from anon;
grant select, insert, update, delete on public.masar_progress to authenticated;

create or replace function public.masar_save_result(p_track text, p_lesson integer, p_score integer, p_total integer, p_passed boolean)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  tot integer := greatest(coalesce(p_total, 0), 1);
  sc  integer := least(greatest(coalesce(p_score, 0), 0), greatest(coalesce(p_total, 0), 1));
begin
  if uid is null then raise exception 'not authenticated'; end if;
  insert into public.masar_progress as m (user_id, track, lesson, best, total, done, updated_at)
  values (uid, p_track, p_lesson, sc, tot, coalesce(p_passed, false), now())
  on conflict (user_id, track, lesson) do update
    set best       = least(greatest(m.best, excluded.best), excluded.total),
        total      = excluded.total,
        done       = m.done or excluded.done,
        updated_at = now();
end;
$$;

create or replace function public.masar_reset()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.masar_progress where user_id = (select auth.uid());
end;
$$;

revoke all on function public.masar_save_result(text, integer, integer, integer, boolean) from public, anon;
revoke all on function public.masar_reset() from public, anon;
grant execute on function public.masar_save_result(text, integer, integer, integer, boolean) to authenticated;
grant execute on function public.masar_reset() to authenticated;

-- ───────────── Masar certificates (issued ONCE per user + course, never edited) ─────────────
-- One row per (user, track). The row is written only by public.masar_issue_certificate(), which
--   • reads the name from the user's profile (the client can not send a different one),
--   • refuses unless every lesson of the course is cleared in masar_progress,
--   • is idempotent: calling it again just returns the certificate that already exists, it never creates a second one
--     and never changes the name / date / number.
-- There is no UPDATE or DELETE policy, so the certificate stays exactly as issued even if the profile name changes later
-- or progress is reset. Nobody can insert directly either (no INSERT policy / grant): only the function can.
create sequence if not exists public.masar_certificate_seq start 1;

create table if not exists public.masar_certificates (
  user_id      uuid        not null references auth.users (id) on delete cascade,
  track        text        not null check (track in ('js', 'python', 'cs')),
  full_name    text        not null check (char_length(full_name) between 3 and 60),
  cert_no      text        not null unique,
  completed_at timestamptz not null,
  issued_at    timestamptz not null default now(),
  primary key (user_id, track)
);

alter table public.masar_certificates enable row level security;
drop policy if exists "masar_certificates_select_own" on public.masar_certificates;
create policy "masar_certificates_select_own" on public.masar_certificates for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.masar_certificates from public, anon, authenticated;
grant select on public.masar_certificates to authenticated;

-- A person's name: letters (Latin with accents, or Arabic with diacritics) separated by single spaces. Same set as src/utils/name.ts.
create or replace function public.is_valid_person_name(p_name text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_name ~ '^[A-Za-zÀ-ÖØ-öø-ɏء-ؿف-ْٰ-ۓە]+( [A-Za-zÀ-ÖØ-öø-ɏء-ؿف-ْٰ-ۓە]+)*$'
$$;

create or replace function public.masar_issue_certificate(p_track text)
returns public.masar_certificates
language plpgsql
security definer
set search_path = ''
as $$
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

  -- Already issued? Return it untouched. This is what makes issuing a one-time action.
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
            to_char(now() at time zone 'utc', 'YYYY') || '-' || lpad(nextval('public.masar_certificate_seq')::text, 4, '0'),
          coalesce(done_at, now()))
  on conflict (user_id, track) do nothing;

  select * into cert from public.masar_certificates where user_id = uid and track = p_track;
  return cert;
end;
$$;

revoke all on function public.masar_issue_certificate(text) from public, anon;
grant execute on function public.masar_issue_certificate(text) to authenticated;
revoke all on function public.is_valid_person_name(text) from public, anon;
grant execute on function public.is_valid_person_name(text) to authenticated;

-- Public verification: anyone holding a certificate number can check that it is real (returns name, course and dates only).
create or replace function public.masar_verify_certificate(p_no text)
returns table (full_name text, track text, completed_at timestamptz, issued_at timestamptz)
language sql
security definer
set search_path = ''
stable
as $$
  select c.full_name, c.track, c.completed_at, c.issued_at from public.masar_certificates c where c.cert_no = upper(btrim(p_no)) limit 1
$$;
revoke all on function public.masar_verify_certificate(text) from public;
grant execute on function public.masar_verify_certificate(text) to anon, authenticated;

-- ───────────── create the profile automatically at signup ─────────────
-- Runs inside the database when auth.users gets a row, so the name typed on the signup form
-- (stored in raw_user_meta_data) is kept even when email confirmation is required, and OAuth users
-- (Google: full_name, GitHub: user_name) get a profile too. ON CONFLICT DO NOTHING => never duplicates.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta  jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  uname text;
  nm    text;
begin
  uname := lower(regexp_replace(
             split_part(coalesce(nullif(meta->>'username', ''), nullif(meta->>'user_name', ''),
                                 nullif(meta->>'preferred_username', ''), new.email, ''), '@', 1),
             '[^a-zA-Z0-9_]', '', 'g'));
  uname := left(coalesce(nullif(uname, ''), 'adventurer'), 16);
  nm    := coalesce(nullif(trim(meta->>'name'), ''), nullif(trim(meta->>'full_name'), ''), initcap(uname));

  insert into public.profiles (id, name, username)
  values (new.id, left(nm, 60), uname)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────── Forked AI chat history: conversations + messages + files (+ private Storage bucket) ─────────────
-- Everything the user sends or the AI creates is kept per user:
--   • chat_conversations : one row per chat (shown in the sidebar)
--   • chat_messages      : every message (text, notices, image-generation cards)
--   • chat_files         : metadata of every file — uploaded images/code AND images/code created by the AI
--   • Storage bucket "chat-files" (private): the file bytes, stored at  <user id>/<conversation id>/<file id>
-- Row Level Security: a user can only read / write / delete their own rows and their own folder in the bucket.
-- Certificates (masar_certificates) are NOT touched by this section.
create table if not exists public.chat_conversations (
  id         uuid        primary key default gen_random_uuid(),
  user_id    uuid        not null references auth.users (id) on delete cascade,
  title      text        not null default 'New chat' check (char_length(title) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists chat_conversations_user_updated_idx on public.chat_conversations (user_id, updated_at desc);

create table if not exists public.chat_messages (
  id              uuid        primary key,
  seq             bigint      generated always as identity,
  conversation_id uuid        not null references public.chat_conversations (id) on delete cascade,
  user_id         uuid        not null references auth.users (id) on delete cascade,
  role            text        not null check (role in ('user', 'ai')),
  body            text        check (body is null or char_length(body) <= 200000),
  info            boolean     not null default false,
  error           boolean     not null default false,
  stopped         boolean     not null default false,
  fail_note       text        check (fail_note is null or char_length(fail_note) <= 1000),
  files           jsonb,
  gen             jsonb,
  created_at      timestamptz not null default now()
);
create index if not exists chat_messages_conversation_idx on public.chat_messages (conversation_id, created_at, seq);

create table if not exists public.chat_files (
  id              uuid        primary key,
  user_id         uuid        not null references auth.users (id) on delete cascade,
  conversation_id uuid        not null references public.chat_conversations (id) on delete cascade,
  message_id      uuid,
  origin          text        not null check (origin in ('upload', 'generated')),
  kind            text        not null check (kind in ('image', 'code')),
  name            text        not null check (char_length(name) between 1 and 200),
  mime            text,
  size            bigint      not null default 0 check (size >= 0),
  language        text,
  lines           integer,
  created_at      timestamptz not null default now()
);
create index if not exists chat_files_conversation_idx on public.chat_files (conversation_id, created_at);
create index if not exists chat_files_message_idx on public.chat_files (message_id);

alter table public.chat_conversations enable row level security;
alter table public.chat_messages      enable row level security;
alter table public.chat_files         enable row level security;

drop policy if exists "chat_conversations_select_own" on public.chat_conversations;
drop policy if exists "chat_conversations_insert_own" on public.chat_conversations;
drop policy if exists "chat_conversations_update_own" on public.chat_conversations;
drop policy if exists "chat_conversations_delete_own" on public.chat_conversations;
create policy "chat_conversations_select_own" on public.chat_conversations for select to authenticated using      ((select auth.uid()) = user_id);
create policy "chat_conversations_insert_own" on public.chat_conversations for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "chat_conversations_update_own" on public.chat_conversations for update to authenticated using      ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "chat_conversations_delete_own" on public.chat_conversations for delete to authenticated using      ((select auth.uid()) = user_id);

drop policy if exists "chat_messages_select_own" on public.chat_messages;
drop policy if exists "chat_messages_insert_own" on public.chat_messages;
drop policy if exists "chat_messages_update_own" on public.chat_messages;
drop policy if exists "chat_messages_delete_own" on public.chat_messages;
create policy "chat_messages_select_own" on public.chat_messages for select to authenticated using ((select auth.uid()) = user_id);
create policy "chat_messages_insert_own" on public.chat_messages for insert to authenticated
  with check ((select auth.uid()) = user_id and exists (select 1 from public.chat_conversations c where c.id = conversation_id and c.user_id = (select auth.uid())));
create policy "chat_messages_update_own" on public.chat_messages for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and exists (select 1 from public.chat_conversations c where c.id = conversation_id and c.user_id = (select auth.uid())));
create policy "chat_messages_delete_own" on public.chat_messages for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "chat_files_select_own" on public.chat_files;
drop policy if exists "chat_files_insert_own" on public.chat_files;
drop policy if exists "chat_files_delete_own" on public.chat_files;
create policy "chat_files_select_own" on public.chat_files for select to authenticated using ((select auth.uid()) = user_id);
create policy "chat_files_insert_own" on public.chat_files for insert to authenticated
  with check ((select auth.uid()) = user_id and exists (select 1 from public.chat_conversations c where c.id = conversation_id and c.user_id = (select auth.uid())));
create policy "chat_files_delete_own" on public.chat_files for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.chat_conversations from anon;
revoke all on public.chat_messages      from anon;
revoke all on public.chat_files         from anon;
grant select, insert, update, delete on public.chat_conversations to authenticated;
grant select, insert, update, delete on public.chat_messages      to authenticated;
grant select, insert, delete         on public.chat_files         to authenticated;

-- Private bucket for the files (50 MB per file: the Supabase free-plan ceiling; large files are uploaded here and read back by the backend). Nobody can list or read another user's folder.
insert into storage.buckets (id, name, public, file_size_limit)
values ('chat-files', 'chat-files', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists "chat_files_storage_select_own" on storage.objects;
drop policy if exists "chat_files_storage_insert_own" on storage.objects;
drop policy if exists "chat_files_storage_delete_own" on storage.objects;
create policy "chat_files_storage_select_own" on storage.objects for select to authenticated
  using (bucket_id = 'chat-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "chat_files_storage_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-files' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "chat_files_storage_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'chat-files' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ───────────── optional check: list every policy on these tables ─────────────
-- Run this separately and make sure no extra permissive policy (for example "using (true)") exists:
--   select tablename, policyname, cmd, roles, qual from pg_policies
--   where schemaname = 'public' and tablename in ('profiles', 'game_states', 'masar_progress', 'chat_conversations', 'chat_messages', 'chat_files');
-- Forked Learn — Play Area (4 mini-games, XP ledger, achievements, daily challenge)
-- HOW TO RUN: Supabase Dashboard → SQL Editor → paste this file → Run. Safe to re-run (creates what is missing, re-creates policies/functions).
-- It never touches profiles, game_states, masar_* or chat_* and uses the existing auth.users accounts (no second profile system).
--
-- TRUST MODEL
--   • Clients can only READ their own rows. There is no INSERT/UPDATE/DELETE grant on any play_* table.
--   • Every write goes through play_start() / play_submit(), which are SECURITY DEFINER, bind to auth.uid(), and pay XP from play_config.
--     The client never sends an XP amount. Rewards are idempotent: play_xp_ledger has primary key (user_id, key).
--   • LIMIT (documented): the database cannot re-run a student's Python/JavaScript, so "the level was solved" is reported by the browser.
--     The server therefore enforces what it can: a started attempt, a minimum play time, valid ranges, one payout per reward key.

-- ───────────── configuration (the numbers behind the XP economy; edit here, then redeploy nothing) ─────────────
create table if not exists public.play_config (
  key       text primary key,
  int_value integer not null check (int_value >= 0)
);
insert into public.play_config (key, int_value) values
  ('level_xp', 50), ('no_mistakes_bonus', 20), ('first_try_bonus', 15), ('full_game_bonus', 150),
  ('daily_xp', 75), ('perf_bonus_xp', 10), ('min_seconds', 3)
on conflict (key) do nothing;

create table if not exists public.play_daily_challenges (
  slot  integer primary key check (slot between 0 and 31),
  game  text    not null check (game in ('logic-quest', 'code-breaker', 'bug-hunter', 'robot-run')),
  level integer not null check (level between 1 and 8)
);
insert into public.play_daily_challenges (slot, game, level)
select s, (array['logic-quest', 'code-breaker', 'bug-hunter', 'robot-run'])[s % 4 + 1], (s / 4) % 8 + 1 from generate_series(0, 31) s
on conflict (slot) do nothing;

-- ───────────── per-user data ─────────────
create table if not exists public.play_attempts (
  id           uuid        primary key default gen_random_uuid(),
  user_id      uuid        not null references auth.users (id) on delete cascade,
  game         text        not null check (game in ('logic-quest', 'code-breaker', 'bug-hunter', 'robot-run')),
  level        integer     not null check (level between 1 and 8),
  started_at   timestamptz not null default now(),
  submitted_at timestamptz,
  mistakes     integer     not null default 0 check (mistakes between 0 and 1000),
  hints        integer     not null default 0 check (hints between 0 and 100),
  stars        integer     check (stars between 1 and 3),
  proof        text        check (proof is null or char_length(proof) <= 4000),   -- the program / code that solved it (audit + future re-verification)
  xp_awarded   integer     not null default 0 check (xp_awarded >= 0),
  result       jsonb
);
create index if not exists play_attempts_user_level_idx on public.play_attempts (user_id, game, level, started_at);
create index if not exists play_attempts_user_recent_idx on public.play_attempts (user_id, submitted_at desc);

create table if not exists public.play_game_progress (
  user_id          uuid        not null references auth.users (id) on delete cascade,
  game             text        not null check (game in ('logic-quest', 'code-breaker', 'bug-hunter', 'robot-run')),
  level            integer     not null check (level between 1 and 8),
  first_cleared_at timestamptz not null default now(),
  best_stars       integer     check (best_stars between 1 and 3),
  attempts         integer     not null default 1 check (attempts >= 1),
  perfect          boolean     not null default false,
  primary key (user_id, game, level)
);

-- One row per reward ever paid. The primary key is what makes duplicate rewards impossible.
create table if not exists public.play_xp_ledger (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  key        text        not null check (char_length(key) between 3 and 80),
  xp         integer     not null check (xp > 0 and xp <= 1000),
  reason     text        not null,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);

create table if not exists public.play_achievements (
  user_id        uuid        not null references auth.users (id) on delete cascade,
  achievement_id text        not null check (achievement_id in ('first-mission', 'logic-master', 'code-warrior', 'bug-slayer', 'robot-commander', 'consistency', 'flawless', 'daily-driver')),
  unlocked_at    timestamptz not null default now(),
  primary key (user_id, achievement_id)
);

-- ───────────── Row Level Security: read-only for the owner, nothing for anyone else ─────────────
alter table public.play_config           enable row level security;
alter table public.play_daily_challenges enable row level security;
alter table public.play_attempts         enable row level security;
alter table public.play_game_progress    enable row level security;
alter table public.play_xp_ledger        enable row level security;
alter table public.play_achievements     enable row level security;

drop policy if exists "play_config_read" on public.play_config;
drop policy if exists "play_daily_read" on public.play_daily_challenges;
drop policy if exists "play_attempts_select_own" on public.play_attempts;
drop policy if exists "play_progress_select_own" on public.play_game_progress;
drop policy if exists "play_ledger_select_own" on public.play_xp_ledger;
drop policy if exists "play_ach_select_own" on public.play_achievements;
create policy "play_config_read"         on public.play_config           for select to authenticated using (true);
create policy "play_daily_read"          on public.play_daily_challenges for select to authenticated using (true);
create policy "play_attempts_select_own" on public.play_attempts         for select to authenticated using ((select auth.uid()) = user_id);
create policy "play_progress_select_own" on public.play_game_progress    for select to authenticated using ((select auth.uid()) = user_id);
create policy "play_ledger_select_own"   on public.play_xp_ledger        for select to authenticated using ((select auth.uid()) = user_id);
create policy "play_ach_select_own"      on public.play_achievements     for select to authenticated using ((select auth.uid()) = user_id);

revoke all on public.play_config, public.play_daily_challenges, public.play_attempts, public.play_game_progress, public.play_xp_ledger, public.play_achievements from public, anon, authenticated;
grant select on public.play_config, public.play_daily_challenges, public.play_attempts, public.play_game_progress, public.play_xp_ledger, public.play_achievements to authenticated;

-- ───────────── helpers (internal: not callable by clients) ─────────────
create or replace function public.play_cfg(p_key text)
returns integer language sql stable security definer set search_path = '' as $$
  select int_value from public.play_config where key = p_key
$$;

-- Pays a reward once. Returns the xp actually paid (0 when this key was already paid).
create or replace function public.play_grant(p_uid uuid, p_key text, p_xp integer, p_reason text)
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if p_xp is null or p_xp <= 0 then return 0; end if;
  insert into public.play_xp_ledger (user_id, key, xp, reason) values (p_uid, p_key, p_xp, p_reason) on conflict (user_id, key) do nothing;
  get diagnostics n = row_count;
  return case when n = 1 then p_xp else 0 end;
end;
$$;

revoke all on function public.play_cfg(text) from public, anon, authenticated;
revoke all on function public.play_grant(uuid, text, integer, text) from public, anon, authenticated;

-- ───────────── play_start: opens an attempt (the clock the server checks against) ─────────────
create or replace function public.play_start(p_game text, p_level integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  new_id uuid;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  if p_game is null or p_game not in ('logic-quest', 'code-breaker', 'bug-hunter', 'robot-run') then raise exception 'unknown_game'; end if;
  if p_level is null or p_level not between 1 and 8 then raise exception 'unknown_level'; end if;
  -- a runaway client cannot fill the table
  if (select count(*) from public.play_attempts where user_id = uid and started_at > now() - interval '1 hour') >= 200 then raise exception 'rate_limited'; end if;
  insert into public.play_attempts (user_id, game, level) values (uid, p_game, p_level) returning id into new_id;
  return new_id;
end;
$$;

-- ───────────── play_submit: validates, pays XP from config, records progress and achievements ─────────────
create or replace function public.play_submit(p_attempt uuid, p_mistakes integer, p_hints integer, p_stars integer, p_proof text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid       uuid := (select auth.uid());
  a         public.play_attempts;
  v_mist    integer := least(greatest(coalesce(p_mistakes, 0), 0), 1000);
  v_hnt     integer := least(greatest(coalesce(p_hints, 0), 0), 100);
  v_stars   integer := case when p_stars between 1 and 3 then p_stars else null end;
  ordinal   integer;
  first_clr boolean;
  v_perfect boolean;
  today     date := (now() at time zone 'utc')::date;
  d_slot    integer;
  d_game    text;
  d_level   integer;
  daily_ok  boolean := false;
  paid      integer;
  total     integer := 0;
  lines     jsonb := '[]'::jsonb;
  new_ach   jsonb := '[]'::jsonb;
  done_n    integer;
  ach       text;
  got       integer;
  res       jsonb;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select * into a from public.play_attempts where id = p_attempt and user_id = uid for update;
  if not found then raise exception 'attempt_not_found'; end if;
  if a.submitted_at is not null then return a.result; end if;          -- idempotent: a repeated submit returns the first result
  if now() - a.started_at < make_interval(secs => public.play_cfg('min_seconds')) then raise exception 'too_fast'; end if;
  if a.game not in ('logic-quest', 'robot-run') then v_stars := null; end if;

  select count(*) into ordinal from public.play_attempts where user_id = uid and game = a.game and level = a.level and started_at <= a.started_at;
  first_clr := not exists (select 1 from public.play_game_progress where user_id = uid and game = a.game and level = a.level);
  v_perfect := (v_mist = 0 and v_hnt = 0);

  insert into public.play_game_progress as p (user_id, game, level, best_stars, perfect)
  values (uid, a.game, a.level, v_stars, v_perfect)
  on conflict (user_id, game, level) do update
    set attempts   = p.attempts + 1,
        best_stars = case when excluded.best_stars is null then p.best_stars else greatest(coalesce(p.best_stars, 0), excluded.best_stars) end,
        perfect    = p.perfect or excluded.perfect;

  if first_clr then
    paid := public.play_grant(uid, 'level:' || a.game || ':' || a.level, public.play_cfg('level_xp'), 'Level cleared');
    if paid > 0 then lines := lines || jsonb_build_array(jsonb_build_object('key', 'level', 'label', 'Level cleared', 'xp', paid)); total := total + paid; end if;
    if v_perfect then
      paid := public.play_grant(uid, 'clean:' || a.game || ':' || a.level, public.play_cfg('no_mistakes_bonus'), 'No mistakes');
      if paid > 0 then lines := lines || jsonb_build_array(jsonb_build_object('key', 'clean', 'label', 'No mistakes', 'xp', paid)); total := total + paid; end if;
    end if;
    if ordinal = 1 then
      paid := public.play_grant(uid, 'first:' || a.game || ':' || a.level, public.play_cfg('first_try_bonus'), 'First try');
      if paid > 0 then lines := lines || jsonb_build_array(jsonb_build_object('key', 'first', 'label', 'First try', 'xp', paid)); total := total + paid; end if;
    end if;
  end if;

  if a.game = 'robot-run' and v_stars = 3 then
    paid := public.play_grant(uid, 'perf:' || a.game || ':' || a.level, public.play_cfg('perf_bonus_xp'), 'Efficient program');
    if paid > 0 then lines := lines || jsonb_build_array(jsonb_build_object('key', 'perf', 'label', 'Efficient program', 'xp', paid)); total := total + paid; end if;
  end if;

  select count(*) into done_n from public.play_game_progress where user_id = uid and game = a.game;
  if done_n >= 8 then
    paid := public.play_grant(uid, 'game:' || a.game, public.play_cfg('full_game_bonus'), 'Game complete');
    if paid > 0 then lines := lines || jsonb_build_array(jsonb_build_object('key', 'game', 'label', 'Game complete', 'xp', paid)); total := total + paid; end if;
  end if;

  -- the daily challenge is a fixed (game, level) per UTC day, from the predefined play_daily_challenges table
  d_slot := ((((today - date '2026-01-01') * 13) % 32) + 32) % 32;
  select game, level into d_game, d_level from public.play_daily_challenges where slot = d_slot;
  if d_game = a.game and d_level = a.level then
    paid := public.play_grant(uid, 'daily:' || to_char(today, 'YYYY-MM-DD'), public.play_cfg('daily_xp'), 'Daily challenge');
    if paid > 0 then lines := lines || jsonb_build_array(jsonb_build_object('key', 'daily', 'label', 'Daily challenge', 'xp', paid)); total := total + paid; daily_ok := true; end if;
  end if;

  update public.play_attempts set submitted_at = now(), mistakes = v_mist, hints = v_hnt, stars = v_stars, proof = left(p_proof, 4000), xp_awarded = total where id = a.id;

  -- achievements (each is inserted once; only newly inserted ones are reported)
  for ach in
    select id from (values
      ('first-mission',   (select count(*) from public.play_game_progress where user_id = uid) >= 1),
      ('logic-master',    (select count(*) from public.play_game_progress where user_id = uid and game = 'logic-quest') >= 8),
      ('code-warrior',    (select count(*) from public.play_game_progress where user_id = uid and game = 'code-breaker') >= 8),
      ('bug-slayer',      (select count(*) from public.play_game_progress where user_id = uid and game = 'bug-hunter') >= 8),
      ('robot-commander', (select count(*) from public.play_game_progress where user_id = uid and game = 'robot-run') >= 8),
      ('consistency',     (select count(distinct (submitted_at at time zone 'utc')::date) from public.play_attempts where user_id = uid and submitted_at is not null) >= 3),
      ('flawless',        (select count(*) from public.play_game_progress where user_id = uid and perfect) >= 5),
      ('daily-driver',    exists (select 1 from public.play_xp_ledger where user_id = uid and key like 'daily:%'))
    ) as t(id, ok) where ok
  loop
    insert into public.play_achievements (user_id, achievement_id) values (uid, ach) on conflict (user_id, achievement_id) do nothing;
    get diagnostics got = row_count;
    if got = 1 then new_ach := new_ach || to_jsonb(ach); end if;
  end loop;

  res := jsonb_build_object(
    'ok', true, 'xp_gained', total, 'lines', lines, 'new_achievements', new_ach, 'first_clear', first_clr, 'daily_done', daily_ok,
    'total_xp', (select coalesce(sum(xp), 0) from public.play_xp_ledger where user_id = uid));
  update public.play_attempts set result = res where id = a.id;
  return res;
end;
$$;

-- ───────────── play_summary: everything the dashboard shows, in one round trip ─────────────
create or replace function public.play_summary()
returns jsonb language plpgsql security definer stable set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  return jsonb_build_object(
    'progress', coalesce((select jsonb_agg(jsonb_build_object('game', game, 'level', level, 'at', first_cleared_at, 'stars', best_stars, 'attempts', attempts, 'perfect', perfect) order by game, level) from public.play_game_progress where user_id = uid), '[]'::jsonb),
    'achievements', coalesce((select jsonb_agg(jsonb_build_object('id', achievement_id, 'at', unlocked_at)) from public.play_achievements where user_id = uid), '[]'::jsonb),
    'total_xp', (select coalesce(sum(xp), 0) from public.play_xp_ledger where user_id = uid),
    'activity', coalesce((select jsonb_agg(x) from (select jsonb_build_object('game', game, 'level', level, 'at', submitted_at, 'xp', xp_awarded, 'stars', stars) as x from public.play_attempts where user_id = uid and submitted_at is not null order by submitted_at desc limit 12) q), '[]'::jsonb),
    'days', coalesce((select jsonb_agg(d order by d) from (select distinct to_char(submitted_at at time zone 'utc', 'YYYY-MM-DD') as d from public.play_attempts where user_id = uid and submitted_at is not null) z), '[]'::jsonb),
    'dailies_done', (select count(*) from public.play_xp_ledger where user_id = uid and key like 'daily:%'),
    'daily_claimed_today', exists (select 1 from public.play_xp_ledger where user_id = uid and key = 'daily:' || to_char((now() at time zone 'utc')::date, 'YYYY-MM-DD'))
  );
end;
$$;

revoke all on function public.play_start(text, integer) from public, anon;
revoke all on function public.play_submit(uuid, integer, integer, integer, text) from public, anon;
revoke all on function public.play_summary() from public, anon;
grant execute on function public.play_start(text, integer) to authenticated;
grant execute on function public.play_submit(uuid, integer, integer, integer, text) to authenticated;
grant execute on function public.play_summary() to authenticated;

-- ───────────── optional check: nothing but SELECT is granted on the play tables ─────────────
--   select grantee, table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name like 'play\_%' and grantee in ('anon', 'authenticated');

-- ───────────── leaderboard (see migrations/20261122_leaderboard.sql) ─────────────
-- Forked Learn — leaderboard (total XP per learner). SAFE TO RE-RUN.
-- Run in Supabase Dashboard → SQL Editor. Also appended to schema.sql.
create table if not exists public.leaderboard (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Adventurer',
  xp           integer not null default 0 check (xp >= 0 and xp <= 1000000),
  hidden       boolean not null default false,
  updated_at   timestamptz not null default now()
);
create index if not exists leaderboard_xp_idx on public.leaderboard (xp desc) where hidden = false;
alter table public.leaderboard enable row level security;
drop policy if exists "leaderboard_select" on public.leaderboard;
create policy "leaderboard_select" on public.leaderboard for select to authenticated using (hidden = false or (select auth.uid()) = user_id);
revoke all on public.leaderboard from anon;
revoke insert, update, delete on public.leaderboard from authenticated;
grant select on public.leaderboard to authenticated;

-- Only the first word of the profile name is ever shown.
create or replace function public.leaderboard_submit(p_xp integer)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := (select auth.uid()); nm text;
begin
  if uid is null then return; end if;
  select left(coalesce(nullif(split_part(trim(name), ' ', 1), ''), 'Adventurer'), 24) into nm from public.profiles where id = uid;
  insert into public.leaderboard as l (user_id, display_name, xp, updated_at)
  values (uid, coalesce(nm, 'Adventurer'), least(greatest(coalesce(p_xp, 0), 0), 1000000), now())
  on conflict (user_id) do update set xp = excluded.xp, display_name = excluded.display_name, updated_at = now();
end $$;

create or replace function public.leaderboard_set_hidden(p_hidden boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.leaderboard set hidden = coalesce(p_hidden, false) where user_id = (select auth.uid());
end $$;

revoke all on function public.leaderboard_submit(integer), public.leaderboard_set_hidden(boolean) from public, anon;
grant execute on function public.leaderboard_submit(integer), public.leaderboard_set_hidden(boolean) to authenticated;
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

-- ───────────── saved Image Studio designs (see migrations/20261218_studio_designs.sql) ─────────────
-- Forked Learn — saved Image Studio designs. SAFE TO RE-RUN; no existing rows are changed.
-- A design is the layers (small JSON) plus its background picture and a thumbnail kept in the private "chat-files"
-- bucket under <user id>/studio/<design id>/…, which the existing storage policies already limit to the owner.
create table if not exists public.studio_designs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  title      text not null default '' check (char_length(title) <= 80),
  doc        jsonb not null check (jsonb_typeof(doc) = 'object' and pg_column_size(doc) <= 100000),
  base_path  text check (base_path is null or char_length(base_path) <= 300),
  thumb_path text check (thumb_path is null or char_length(thumb_path) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists studio_designs_user_idx on public.studio_designs (user_id, updated_at desc);

alter table public.studio_designs enable row level security;
drop policy if exists "studio_designs_select_own" on public.studio_designs;
drop policy if exists "studio_designs_insert_own" on public.studio_designs;
drop policy if exists "studio_designs_update_own" on public.studio_designs;
drop policy if exists "studio_designs_delete_own" on public.studio_designs;
create policy "studio_designs_select_own" on public.studio_designs for select to authenticated using ((select auth.uid()) = user_id);
create policy "studio_designs_insert_own" on public.studio_designs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "studio_designs_update_own" on public.studio_designs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "studio_designs_delete_own" on public.studio_designs for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.studio_designs from anon;
grant select, insert, update, delete on public.studio_designs to authenticated;

-- At most 100 designs each, so storage cannot grow without limit.
create or replace function public.studio_designs_limit() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.studio_designs where user_id = new.user_id) >= 100 then
    raise exception 'Design limit reached (100). Delete an old design first.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists studio_designs_limit on public.studio_designs;
create trigger studio_designs_limit before insert on public.studio_designs for each row execute function public.studio_designs_limit();

create or replace function public.studio_designs_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists studio_designs_touch on public.studio_designs;
create trigger studio_designs_touch before update on public.studio_designs for each row execute function public.studio_designs_touch();
revoke execute on function public.studio_designs_limit(), public.studio_designs_touch() from public, anon, authenticated;
