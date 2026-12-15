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
