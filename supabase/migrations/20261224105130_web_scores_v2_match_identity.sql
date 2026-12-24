CREATE OR REPLACE FUNCTION public.vu_web_scores_v2()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with app as (
 select m.id, m.category_id, c.name team, m.match_date as day, left(m.kick_off_time::text,5) as tip, m.home_away side,
 m.status, m.match_type kind, m.tournament_position place,
 coalesce(nullif(trim(m.opponent),''),nullif(trim(m.tournament_name),''),'Torneo') opponent,
 case when m.status='completed' then m.figc_periods end periods,
 case when m.status='completed' and m.goals_for is not null and m.goals_against is not null then jsonb_build_array(m.goals_for,m.goals_against) end score,
 case when m.status='published' and coalesce(g.live,true) and m.match_date between (now() at time zone 'Europe/Rome')::date-1 and (now() at time zone 'Europe/Rome')::date and b.saved>now()-interval '4 hours' then b.data->'games'->-1 end game
 from public.matches m join public.categories c on c.id=m.category_id
 left join vu_portal.games g on g.mid=m.id left join vu_touchline.board b on b.mid=m.id
 where m.status in ('published','completed') and m.match_date is not null
 and (m.publish_at is null or m.publish_at<=now())
 and not exists(select from vu_portal.excluded x where x.mid=m.id)
 ), merged as (
 select team,day,tip,side,kind,opponent,score,place,periods,status,'app' source,game,md5('app:'||id::text) as fixture_key,null::smallint as round_number,null::text as season from app
 union all
 select c.name,f.match_date,left(f.kick_off_time::text,5),case when f.home_team='VOLLA UNITED' then 'home' else 'away' end,
 f.provider,opp.name,case when f.status='completed' then case when f.home_team='VOLLA UNITED' then jsonb_build_array(f.home_score,f.away_score) else jsonb_build_array(f.away_score,f.home_score) end end,
 null,null,f.status,'calendar',null,md5('calendar:'||f.id::text),f.round_number,f.season
 from public.external_calendar_fixtures f join public.categories c on c.id=f.category_id
 cross join lateral(select case when f.home_team='VOLLA UNITED' then f.away_team else f.home_team end as name) opp
 where 'VOLLA UNITED' in (f.home_team,f.away_team) and f.match_date is not null and
 ((f.status='scheduled')
 or (f.status='completed' and f.home_score is not null and f.away_score is not null))
 and not exists(select from public.matches m where m.category_id=f.category_id and abs(m.match_date-f.match_date)<=7 and regexp_replace(upper(m.opponent),'[^A-Z0-9]','','g')=regexp_replace(upper(opp.name),'[^A-Z0-9]','','g') and regexp_replace(upper(m.match_type),'[^A-Z0-9]','','g')=regexp_replace(split_part(upper(f.provider),' · ',1),'[^A-Z0-9]','','g') and (m.home_away is null or m.home_away=case when f.home_team='VOLLA UNITED' then 'home' else 'away' end) and (m.status='postponed' or exists(select from vu_portal.excluded x where x.mid=m.id)))
 )
 select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
 'team',team,'day',day,'time',tip,'side',side,'kind',kind,'opponent',opponent,'source',source,'fixtureKey',fixture_key,'round',round_number,'season',season,
 'score',score,'finished',status='completed','place',case when status='completed' then place end,
 'periods',case when jsonb_typeof(periods)='array' then (select jsonb_agg(jsonb_build_array((p->>0)::int,(p->>1)::int) order by n) from jsonb_array_elements(periods) with ordinality t(p,n) where p->>0 ~ '^[0-9]{1,3}$' and p->>1 ~ '^[0-9]{1,3}$') end,
 'live',case when game->>'status' in ('run','paused','setup') and exists(select from jsonb_array_elements(game->'events') e where e->>'kind'='start') then
 jsonb_build_object('period',(game->>'period')::int,'status',game->>'status','base',(game->>'base')::numeric,'start',(game->>'start')::numeric,
 'opponent',case when kind='TORNEO' then left(game->>'name',80) end,
 'events',(select jsonb_agg(jsonb_build_object('kind',e->>'kind','period',(e->>'period')::int,'t',(e->>'t')::numeric) order by n)
 from jsonb_array_elements(game->'events') with ordinality t(e,n) where e->>'kind' in ('start','goal','against','end'))) end))
 order by day,tip,team,opponent),'[]'::jsonb) from merged
$function$;

REVOKE ALL ON FUNCTION public.vu_web_scores_v2() FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.vu_web_scores_v2() TO anon, authenticated;