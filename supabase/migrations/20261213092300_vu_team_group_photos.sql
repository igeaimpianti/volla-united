create table vu_website_internal.team_group_photos (
 category_id uuid primary key references public.categories(id) on delete cascade,
 roster_slug text not null unique check (roster_slug ~ '^[a-z0-9-]{2,45}$'),
 members jsonb not null check (jsonb_typeof(members)='object' and members<>'{}'::jsonb),
 thumbnail text not null check (left(thumbnail,23)='data:image/webp;base64,' and length(thumbnail) between 40 and 240000),
 photo text not null check (left(photo,23)='data:image/webp;base64,' and length(photo) between 40 and 950000),
 updated_at timestamptz not null default now()
);
alter table vu_website_internal.team_group_photos enable row level security;
revoke all on vu_website_internal.team_group_photos from public, anon, authenticated;

create function vu_website_internal.current_group_photo(p_category uuid,p_members jsonb)
returns boolean language sql stable set search_path to ''
as $$
 select not exists (
   select 1 from jsonb_each_text(p_members) member
   where not exists(
     select 1 from vu_website_internal.vu_current_portrait_sources s
     join vu_website_internal.player_profile_portraits h on h.player_id=s.player_id and h.source_digest=s.source_digest and h.source_role=s.role_code and h.source_birth_year=s.birth_year
     where s.category_id=p_category and s.player_id=member.key::uuid and md5(h.image_data)=member.value
   )
 )
$$;
revoke all on function vu_website_internal.current_group_photo(uuid,jsonb) from public,anon,authenticated;

create function vu_app_portraits_private.read_public_team_group_photo(p_slug text)
returns text language sql stable security definer set search_path to ''
as $$
 select q.thumbnail from vu_website_internal.team_group_photos q
 where q.roster_slug=p_slug
 and vu_website_internal.current_group_photo(q.category_id,q.members)
 and not exists (
  select 1 from jsonb_object_keys(q.members) as member(id)
  where not exists (
    select 1 from public.vu_public_rosters r
    join public.vu_public_profile_portraits v on v.player_id=r.player_id
    where r.roster_slug=q.roster_slug and r.player_id=member.id::uuid
  )
 )
$$;
revoke all on function vu_app_portraits_private.read_public_team_group_photo(text) from public,anon,authenticated;

create function public.vu_public_team_group_photo(p_slug text)
returns text language sql stable security definer set search_path to ''
as $$ select vu_app_portraits_private.read_public_team_group_photo(p_slug) $$;
revoke all on function public.vu_public_team_group_photo(text) from public,anon,authenticated;
grant execute on function public.vu_public_team_group_photo(text) to anon,authenticated;

create function vu_app_portraits_private.read_private_team_group_photo(p_player uuid,p_hd boolean)
returns text language sql stable security definer set search_path to ''
as $$
 select case when p_hd then q.photo else q.thumbnail end
 from public.players p join vu_website_internal.team_group_photos q on q.category_id=p.category_id
 where p.id=p_player and p.active is true and (select auth.uid()) is not null
 and (public.vu_parent_has_player(p.id) or public.can_access_category(p.category_id))
 and vu_website_internal.current_group_photo(q.category_id,q.members)
$$;
revoke all on function vu_app_portraits_private.read_private_team_group_photo(uuid,boolean) from public,anon,authenticated;
grant execute on function vu_app_portraits_private.read_private_team_group_photo(uuid,boolean) to authenticated;

create function public.vu_app_team_group_photo(p_player uuid,p_hd boolean default false)
returns text language sql stable security invoker set search_path to ''
as $$ select vu_app_portraits_private.read_private_team_group_photo(p_player,p_hd) $$;
revoke all on function public.vu_app_team_group_photo(uuid,boolean) from public,anon,authenticated;
grant execute on function public.vu_app_team_group_photo(uuid,boolean) to authenticated;
