alter table public.notifications add column album_player_id uuid references public.players(id) on delete cascade;
create index vu_album_player_notifications on public.notifications(album_player_id) where album_player_id is not null;
create schema vu_album_private;
revoke all on schema vu_album_private from public,anon,authenticated;
create table vu_album_private.earned(
 player_id uuid references public.players(id) on delete cascade,
 card_key text not null, created_at timestamptz not null default now(), primary key(player_id,card_key)
);
alter table vu_album_private.earned enable row level security;
revoke all on vu_album_private.earned from public,anon,authenticated;

-- The same completed appearances, scores and tournament bands as the family album.
create view vu_album_private.available as
with roster as (
 select p.id,p.primary_role from public.players p where p.active
), games as (
 select mp.player_id,mp.match_id, m.match_type,m.tournament_position,m.tournament_band,
 (mp.played is true and m.status='completed') as played,
 case when jsonb_typeof(m.figc_periods)='array' and m.figc_periods<>'[]'::jsonb then
  not exists(select 1 from jsonb_array_elements(m.figc_periods) t where t->>1 is distinct from '0')
 else m.goals_against=0 end as clean,
 exists(select 1 from public.match_scorers s where s.match_id=m.id and s.player_id=mp.player_id and s.goals>0) as scored
 from public.match_players mp join public.matches m on m.id=mp.match_id
 join roster p on p.id=mp.player_id where m.status in ('published','completed')
), totals as (
 select player_id,count(*) filter(where played) as appearances,bool_or(played and scored) as goal,
 count(*) filter(where played and match_type is distinct from 'TORNEO' and clean) as clean_games
 from games group by player_id
), season as (
 select extract(year from ((now() at time zone 'Europe/Rome')::date-interval '8 months'))::int y
)
select id player_id,'season-'||y as card_key,'Card ufficiale' as label from roster cross join season
union all select player_id,'callup','Prima convocazione' from totals
union all select player_id,'goal','Primo gol' from totals where goal
union all select player_id,'played-'||n,n||' presenze' from totals cross join unnest(array[10,25,50]) n where appearances>=n
union all select player_id,'keeper-'||n,case when n=1 then 'Prima porta inviolata' else n||' porte inviolate' end
 from totals join roster p on p.id=player_id cross join unnest(array[1,5,10,25,50]) n
 where clean_games>=n and lower(trim(p.primary_role)) in ('p','por','portiere','gk')
union all select player_id,'cup-'||match_id,case when tournament_position=1 then 'Primo posto al torneo' else 'Torneo disputato' end from games where played and match_type='TORNEO'
union all select h.player_id,'cartoon','Caricatura'
 from vu_website_internal.vu_current_caricature_sources s join vu_website_internal.player_profile_caricatures h
 on h.player_id=s.player_id and h.source_digest=s.source_digest and h.source_role=s.role_code and h.source_birth_year=s.birth_year;
revoke all on vu_album_private.available from public,anon,authenticated;

-- Baseline first, without creating any parent notifications.
insert into vu_album_private.earned(player_id,card_key) select player_id,card_key from vu_album_private.available on conflict do nothing;
create function vu_album_private.dispatch() returns integer language plpgsql security invoker set search_path='' as $$
declare sent integer;
begin
 if not pg_try_advisory_xact_lock(20261213,2026) then return 0; end if;
 with cards as materialized (select * from vu_album_private.available),
 fresh as (insert into vu_album_private.earned(player_id,card_key)
 select player_id,card_key from cards on conflict do nothing returning player_id,card_key),
 batches as (select f.player_id,string_agg(c.label,', ' order by c.label) labels,count(*) n
 from fresh f join cards c using(player_id,card_key) group by f.player_id)
 insert into public.notifications(id,recipient_id,album_player_id,kind,title,body)
 select distinct on (pp.parent_id,b.player_id) gen_random_uuid(),pp.parent_id,b.player_id,'general',
 case when b.n=1 then 'Nuova card nell’album' else b.n||' nuove card nell’album' end,
 b.labels||'. Apri l’album per vedere le novità.'
 from batches b join public.parent_players pp on pp.player_id=b.player_id
 join public.profiles pr on pr.id=pp.parent_id and pr.active and pr.role='parent';
 get diagnostics sent=row_count;
 return sent;
end $$;
revoke all on function vu_album_private.dispatch() from public,anon,authenticated;
-- Keep the existing 09:00 schedule, recipient checks and delivery log.
do $$
declare src text:=pg_get_functiondef('public.vu_send_birthday_notifications()'::regprocedure);
patched text;
begin
 patched:=replace(replace(src,'notifications(id,recipient_id,match_id,title,body,kind)','notifications(id,recipient_id,match_id,title,body,kind,album_player_id)'),
 'NULL,v_title,v_body,''general'');',
 'NULL,v_title,case when v_recipient.is_coach then v_body else v_body||'' La card di compleanno ti aspetta nell’album.'' end,''general'',case when not v_recipient.is_coach then v_player.player_id end);');
 if patched=src or position('album_player_id' in patched)=0 or position('La card di compleanno' in patched)=0 then raise exception 'Unexpected birthday notification function';end if;
 execute patched;
end $$;
select cron.schedule('vu-album-new-cards','*/2 * * * *','select vu_album_private.dispatch()');
