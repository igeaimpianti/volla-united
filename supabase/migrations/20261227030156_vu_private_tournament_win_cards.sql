create or replace view vu_website_internal.vu_tournament_win_card_sources as
select m.id match_id,m.category_id,c.name category_name,m.match_date,coalesce(nullif(trim(m.tournament_name),''),nullif(trim(m.opponent),''),'TORNEO') tournament_name,upper(trim(m.tournament_band)) band,
r.roster,r.roster_count,r.played_count,md5(jsonb_build_object('match_id',m.id,'category',c.name,'date',m.match_date,'name',coalesce(nullif(trim(m.tournament_name),''),nullif(trim(m.opponent),''),'TORNEO'),'band',upper(trim(m.tournament_band)),'roster',r.roster)::text) source_digest
from public.matches m join public.categories c on c.id=m.category_id
join lateral (select jsonb_agg(jsonb_build_object('player_id',p.id,'last_name',p.last_name,'jersey_number',p.jersey_number,'role',p.primary_role,'played',mp.played) order by mp.sort_order nulls last,p.id) roster,count(*) roster_count,count(*) filter(where mp.played is true) played_count from public.match_players mp join public.players p on p.id=mp.player_id where mp.match_id=m.id) r on r.roster_count>0
where m.status='completed' and m.match_type='TORNEO' and m.tournament_position=1 and upper(trim(m.tournament_band)) in ('ORO','PLATINO');
revoke all on vu_website_internal.vu_tournament_win_card_sources from public,anon,authenticated;
create table if not exists vu_website_internal.tournament_win_cards (
 match_id uuid primary key references public.matches(id) on delete cascade,
 source_digest text not null check(source_digest ~ '^[0-9a-f]{32}$'),
 image_data text not null check(length(image_data) between 1000 and 900000 and image_data like 'data:image/webp;base64,%'),
 created_at timestamptz not null default now()
);
alter table vu_website_internal.tournament_win_cards enable row level security;
revoke all on vu_website_internal.tournament_win_cards from public,anon,authenticated;
create or replace function vu_app_portraits_private.read_tournament_win_card(p_match uuid,p_player uuid) returns text language sql stable security definer set search_path='' as $fn$
 select h.image_data from vu_website_internal.vu_tournament_win_card_sources s
 join vu_website_internal.tournament_win_cards h on h.match_id=s.match_id and h.source_digest=s.source_digest
 join public.match_players mp on mp.match_id=s.match_id and mp.player_id=p_player and mp.played is true
 join public.players p on p.id=mp.player_id
 where s.match_id=p_match and (select auth.uid()) is not null and (public.vu_parent_has_player(p_player) or public.can_access_category(p.category_id))
 $fn$;
revoke all on function vu_app_portraits_private.read_tournament_win_card(uuid,uuid) from public,anon,authenticated;
grant execute on function vu_app_portraits_private.read_tournament_win_card(uuid,uuid) to authenticated;
create or replace function public.vu_app_tournament_win_card(p_match uuid,p_player uuid) returns text language sql stable set search_path='' as $fn$ select vu_app_portraits_private.read_tournament_win_card(p_match,p_player) $fn$;
revoke all on function public.vu_app_tournament_win_card(uuid,uuid) from public,anon,authenticated;
grant execute on function public.vu_app_tournament_win_card(uuid,uuid) to authenticated;