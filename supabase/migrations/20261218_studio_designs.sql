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
