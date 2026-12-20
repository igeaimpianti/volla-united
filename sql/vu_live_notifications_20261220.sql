set local lock_timeout = '4s';

alter table public.notifications
  drop constraint notifications_kind_check,
  add constraint notifications_kind_check check (kind = any(array[
    'general','callup','reminder','change','cancel','tournament','tournament_goal',
    'live_start','live_goal','goal_cancelled','live_goal_conceded','live_conceded_cancelled'
  ]::text[])) not valid;

create or replace function vu_touchline.live_notice_events(doc jsonb)
returns table(event_key text, kind text, player_id uuid, period_n integer,
  secs bigint, wall_ms bigint, game_name text)
language plpgsql stable
set search_path = ''
as $live$
declare
  g record; e jsonb; k text; p integer; t bigint; origin bigint;
  line jsonb; who text; wall bigint;
begin
  if jsonb_typeof(doc->'games') is distinct from 'array' then return; end if;
  for g in select value,ordinality from jsonb_array_elements(doc->'games') with ordinality
  loop
    line := '[]'::jsonb; origin := null; p := null;
    if jsonb_typeof(g.value->'events') is distinct from 'array' then continue; end if;
    for e in select value from jsonb_array_elements(g.value->'events')
    loop
      if coalesce(e->>'period','') !~ '^[1-4]$' or coalesce(e->>'t','') !~ '^[0-9]{1,6}$' then continue; end if;
      k:=e->>'kind'; t:=(e->>'t')::bigint;
      if k='start' then
        p:=(e->>'period')::int; origin:=t;
        line:=case when jsonb_typeof(e->'ids')='array' then e->'ids' else '[]'::jsonb end;
      elsif origin is null or (e->>'period')::int<>p or t<origin then
        continue;
      elsif k='sub' then
        if line ? (e->>'out') and nullif(e->>'in','') is not null then
          line:=(line-(e->>'out'))||jsonb_build_array(e->>'in');
        end if;
        continue;
      elsif k='end' then
        line:='[]'::jsonb; origin:=null;
        continue;
      elsif k not in ('goal','against') or k is null then
        continue;
      end if;
      who:=case k when 'goal' then e->>'id' when 'against' then e->>'keeper' end;
      if k<>'start' and (coalesce(who,'') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or not (line ? who)) then
        continue;
      end if;
      wall:=null;
      if coalesce(e->>'wall','') ~ '^[0-9]{13}$' then
        wall:=(e->>'wall')::bigint;
      elsif g.value->>'status'='run' and coalesce(g.value->>'start','') ~ '^[0-9]{13}$'
        and coalesce(g.value->>'base','') ~ '^[0-9]{1,6}$' and coalesce(g.value->>'period','')=p::text then
        wall:=(g.value->>'start')::bigint + (t-(g.value->>'base')::bigint)*1000;
      end if;
      event_key:=g.ordinality::text||':'||e::text;
      kind:=k; player_id:=case when k='start' then null else who::uuid end;
      period_n:=p; secs:=t-origin; wall_ms:=wall; game_name:=left(nullif(btrim(g.value->>'name'),''),100);
      return next;
    end loop;
  end loop;
end
$live$;
revoke all on function vu_touchline.live_notice_events(jsonb) from public, anon, authenticated;

create or replace function vu_touchline.notify_live_goals()
returns trigger language plpgsql security definer set search_path = ''
as $live$
declare
  old_doc jsonb := '{}'::jsonb;
  m record; e record; who text; opponent text; timing text; notice_kind text; notice_title text; notice_body text;
  now_ms bigint := (extract(epoch from statement_timestamp())*1000)::bigint;
begin
  select ma.id,ma.opponent,ma.match_type,ma.tournament_name into m from public.matches ma
    where ma.id=new.mid and ma.status='published' and ma.match_date=(statement_timestamp() at time zone 'Europe/Rome')::date;
  if not found then return new; end if;
  if tg_op='UPDATE' then old_doc:=old.data; end if;
  -- Multiset differences: one notice per recorded event; unrelated edits do not resend it.
  for e in
    with was as (
      select event_key,kind,player_id,period_n,secs,max(wall_ms) wall_ms,max(game_name) game_name,count(*) qty
      from vu_touchline.live_notice_events(old_doc) where kind<>'start' group by 1,2,3,4,5
    ), is_now as (
      select event_key,kind,player_id,period_n,secs,max(wall_ms) wall_ms,max(game_name) game_name,count(*) qty
      from vu_touchline.live_notice_events(new.data) where kind<>'start' group by 1,2,3,4,5
    )
    select coalesce(n.kind,w.kind) kind,coalesce(n.player_id,w.player_id) player_id,
      coalesce(n.period_n,w.period_n) period_n,coalesce(n.secs,w.secs) secs,
      coalesce(n.wall_ms,w.wall_ms) wall_ms,coalesce(n.game_name,w.game_name) game_name,
      coalesce(n.qty,0)-coalesce(w.qty,0) delta
      from is_now n full join was w on n.event_key=w.event_key
      where coalesce(n.qty,0)<>coalesce(w.qty,0)
  loop
    if e.wall_ms is null or e.wall_ms>now_ms+120000
      or e.wall_ms<now_ms-(case when e.delta>0 then 600000 else 7200000 end) then continue; end if;
    select trim(p.first_name||' '||p.last_name) into who from public.players p
      join public.match_players mp on mp.player_id=p.id and mp.match_id=new.mid where p.id=e.player_id;
    if not found or nullif(who,'') is null then continue; end if;
    opponent:=case when upper(m.match_type) like 'TORNEO%' then e.game_name end;
    opponent:=coalesce(opponent,nullif(btrim(m.opponent),''),nullif(btrim(m.tournament_name),''),'avversari');
    timing:=e.period_n||'° tempo · '||lpad((e.secs/60)::text,greatest(2,length((e.secs/60)::text)),'0')||':'||lpad((e.secs%60)::text,2,'0');
    if e.kind='goal' and e.delta>0 then
      notice_kind:='live_goal'; notice_title:='⚽ Gol Volla United!';
      notice_body:=who||' ha segnato! '||timing||' · Volla United contro '||opponent||'.';
    elsif e.kind='goal' then
      notice_kind:='goal_cancelled'; notice_title:='↩️ Gol annullato';
      notice_body:='Il gol di '||who||' ('||timing||') contro '||opponent||' è stato annullato.';
    elsif e.delta>0 then
      notice_kind:='live_goal_conceded'; notice_title:='⚽ Gol subito';
      notice_body:=who||' ha subito un gol. '||timing||' · Volla United contro '||opponent||'.';
    else
      notice_kind:='live_conceded_cancelled'; notice_title:='↩️ Gol subito annullato';
      notice_body:='Il gol subito da '||who||' ('||timing||') contro '||opponent||' è stato annullato.';
    end if;
    insert into public.notifications(recipient_id,match_id,title,body,kind)
      select pp.parent_id,new.mid,notice_title,notice_body,notice_kind
      from (select distinct l.parent_id from public.parent_players l
        join public.profiles p on p.id=l.parent_id and p.role='parent' and p.active
        where l.player_id=e.player_id) pp
      cross join generate_series(1,abs(e.delta))
      where e.delta>0 or exists(
        select from public.notifications n
        where n.match_id=new.mid and n.recipient_id=pp.parent_id
          and n.kind=case when e.kind='goal' then 'live_goal' else 'live_goal_conceded' end
          and n.body=who||case when e.kind='goal' then ' ha segnato! ' else ' ha subito un gol. ' end
            ||timing||' · Volla United contro '||opponent||'.'
      );
  end loop;
  return new;
exception when others then
  -- A delivery failure must never roll back the match clock, score or changes.
  raise warning 'Live goal notice failed (SQLSTATE %)',sqlstate;
  return new;
end
$live$;

create or replace function vu_touchline.notify_live_start()
returns trigger language plpgsql security definer set search_path = ''
as $live$
declare m record; e record; now_ms bigint := (extract(epoch from statement_timestamp())*1000)::bigint;
begin
  select id,opponent,tournament_name into m from public.matches
    where id=new.mid and status='published' and match_date=(statement_timestamp() at time zone 'Europe/Rome')::date;
  if not found then return new; end if;
  if tg_op='UPDATE' and exists(select from vu_touchline.live_notice_events(old.data) where kind='start') then return new; end if;
  select wall_ms into e from vu_touchline.live_notice_events(new.data) where kind='start' and period_n=1 limit 1;
  if not found or e.wall_ms is null or e.wall_ms not between now_ms-600000 and now_ms+120000 then return new; end if;
  insert into public.notifications(recipient_id,match_id,title,body,kind)
  select distinct pp.parent_id,new.mid,'⚽ È iniziata la partita!',
    'Volla United contro '||coalesce(nullif(btrim(m.opponent),''),nullif(btrim(m.tournament_name),''),'avversari')||
    '. Segui il Live Match nell’Area Genitori.','live_start'
  from public.match_players mp join public.parent_players pp on pp.player_id=mp.player_id
  join public.profiles p on p.id=pp.parent_id and p.role='parent' and p.active
  where mp.match_id=new.mid
    and not exists(select from public.notifications n where n.match_id=new.mid and n.recipient_id=pp.parent_id and n.kind='live_start');
  return new;
exception when others then
  raise warning 'Live start notice failed (SQLSTATE %)',sqlstate;
  return new;
end
$live$;
