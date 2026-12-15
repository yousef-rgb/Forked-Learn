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
