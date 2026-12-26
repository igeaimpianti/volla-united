create table public.vu_coaching_sessions (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id) on delete cascade,
 title text not null check (char_length(title) between 1 and 120),
 plan jsonb not null check (jsonb_typeof(plan)='object' and jsonb_typeof(plan->'c')='object' and jsonb_typeof(plan->'blocks')='array' and jsonb_array_length(plan->'blocks') between 1 and 50 and octet_length(plan::text)<=200000),
 updated_at timestamptz not null default now()
);
create index vu_coaching_sessions_owner_updated_idx on public.vu_coaching_sessions(owner_id,updated_at desc);
alter table public.vu_coaching_sessions enable row level security;
revoke all on public.vu_coaching_sessions from public,anon,authenticated;
grant select,insert,update,delete on public.vu_coaching_sessions to authenticated;
create policy "Mister Igea owns training plans" on public.vu_coaching_sessions for all to authenticated
 using (owner_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='coach' and p.username='misterigea' and p.active=true))
 with check (owner_id=(select auth.uid()) and exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.role='coach' and p.username='misterigea' and p.active=true));
