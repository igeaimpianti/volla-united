create or replace function vu_app_portraits_private.read_public_team_group_photo(p_slug text)
returns text language sql stable security definer set search_path to ''
as $$
 with group_photo as materialized (
  select q.category_id,q.members,q.thumbnail
  from vu_website_internal.team_group_photos q
  where q.roster_slug=p_slug
 ), pictured_players as materialized (
  select member.id::uuid id
  from group_photo q cross join lateral jsonb_object_keys(q.members) member(id)
 ), photo_consent as materialized (
  select a.player_id from public.vu_public_roster_previews(array(select id from pictured_players)) a
 ), ready as (
  select count(distinct r.player_id) as n
  from pictured_players p
  join public.vu_public_rosters r on r.player_id=p.id and r.roster_slug=p_slug
  join photo_consent c on c.player_id=p.id
 )
 select q.thumbnail from group_photo q
 where (select n from ready)=(select count(*) from pictured_players)
 and vu_website_internal.current_group_photo(q.category_id,q.members)
$$;
