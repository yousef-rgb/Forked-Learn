-- Forked Learn — Image Studio saved designs ("My images" → Designs). SAFE TO RE-RUN.
-- The table already exists in the live project; this file records it so a fresh project gets the same thing.
-- The files (background picture + preview) live in the existing private bucket "chat-files" at <user id>/studio/<design id>/<name>,
-- which that bucket's own-folder policies already allow, so no new bucket or storage policy is needed.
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
create policy "studio_designs_select_own" on public.studio_designs for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "studio_designs_insert_own" on public.studio_designs;
create policy "studio_designs_insert_own" on public.studio_designs for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "studio_designs_update_own" on public.studio_designs;
create policy "studio_designs_update_own" on public.studio_designs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "studio_designs_delete_own" on public.studio_designs;
create policy "studio_designs_delete_own" on public.studio_designs for delete to authenticated using ((select auth.uid()) = user_id);
