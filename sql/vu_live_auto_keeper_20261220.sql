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
      if k='against' and e->'auto_keeper'='true'::jsonb then
        -- Only infer a keeper if exactly one athlete in the replayed lineup
        -- has Portiere as the primary registered role.
        select case when count(*)=1 then min(p2.id::text) end into who
        from (
          select distinct case
            when x ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then x::uuid end pid
          from jsonb_array_elements_text(line) roster(x)
        ) ids
        join public.players p2 on p2.id=ids.pid
        where lower(btrim(p2.primary_role))='portiere';
      end if;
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

