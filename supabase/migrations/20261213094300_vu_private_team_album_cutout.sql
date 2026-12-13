alter table vu_website_internal.team_group_photos
  add column if not exists album_cutout text,
  add column if not exists album_source_digest text;

create or replace function vu_app_portraits_private.read_private_team_group_cutout(p_player uuid)
returns text language sql stable security definer set search_path to ''
as $$
 select q.album_cutout
 from public.players p join vu_website_internal.team_group_photos q on q.category_id=p.category_id
 where p.id=p_player and p.active is true and (select auth.uid()) is not null
 and (public.vu_parent_has_player(p.id) or public.can_access_category(p.category_id))
 and q.album_source_digest=md5(q.photo)
 and vu_website_internal.current_group_photo(q.category_id,q.members)
$$;
revoke all on function vu_app_portraits_private.read_private_team_group_cutout(uuid) from public,anon,authenticated;
grant execute on function vu_app_portraits_private.read_private_team_group_cutout(uuid) to authenticated;

create or replace function public.vu_app_team_group_cutout(p_player uuid)
returns text language sql stable security invoker set search_path to ''
as $$ select vu_app_portraits_private.read_private_team_group_cutout(p_player) $$;
revoke all on function public.vu_app_team_group_cutout(uuid) from public,anon,authenticated;
grant execute on function public.vu_app_team_group_cutout(uuid) to authenticated;
