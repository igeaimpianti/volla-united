create table if not exists vu_website_internal.player_newyear_2027_cards (
 player_id uuid primary key references public.players(id) on delete cascade,
 source_digest text not null check(source_digest ~ '^[0-9a-f]{32}$'),
 source_role text not null,
 source_birth_year integer not null,
 first_name text not null, last_name text not null, jersey_number integer,
 image_data text not null check(length(image_data) between 1000 and 900000 and image_data like 'data:image/webp;base64,%'),
 created_at timestamptz not null default now()
);
alter table vu_website_internal.player_newyear_2027_cards enable row level security;
revoke all on vu_website_internal.player_newyear_2027_cards from public, anon, authenticated;
create or replace function vu_app_portraits_private.read_newyear_2027_card(p_player uuid)
 returns text language sql stable security definer set search_path='' as $fn$
 select h.image_data
 from vu_website_internal.player_newyear_2027_cards h
 join vu_website_internal.vu_current_portrait_sources s on s.player_id=h.player_id and s.source_digest=h.source_digest and s.role_code=h.source_role and s.birth_year=h.source_birth_year
 join public.players p on p.id=s.player_id and p.active and p.first_name=h.first_name and p.last_name=h.last_name and p.jersey_number is not distinct from h.jersey_number
 where s.player_id=p_player and now() >= timestamptz '2026-12-31 23:00:00+00'
 and (select auth.uid()) is not null
 and (public.vu_parent_has_player(p_player) or public.can_access_category(s.category_id))
 $fn$;
revoke all on function vu_app_portraits_private.read_newyear_2027_card(uuid) from public,anon,authenticated;
grant execute on function vu_app_portraits_private.read_newyear_2027_card(uuid) to authenticated;
create or replace function public.vu_app_newyear_2027_card(p_player uuid) returns text language sql stable set search_path='' as $fn$ select vu_app_portraits_private.read_newyear_2027_card(p_player) $fn$;
revoke all on function public.vu_app_newyear_2027_card(uuid) from public,anon,authenticated;
grant execute on function public.vu_app_newyear_2027_card(uuid) to authenticated;
;
