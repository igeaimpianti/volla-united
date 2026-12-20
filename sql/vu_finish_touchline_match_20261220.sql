create or replace function public.vu_finish_touchline_match(p_match_id uuid, p_rev integer, p_data jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $finish$
declare
  m public.matches%rowtype;
  b record;
  g jsonb; e jsonb; kind text;
  n integer; current_period integer:=1; period_open boolean:=false;
  home_goals int[]:=array[0,0,0,0]; away_goals int[]:=array[0,0,0,0];
  lineup uuid[]:=array[]::uuid[]; participants uuid[]:=array[]::uuid[];
  scorer uuid; outgoing uuid; incoming uuid; goals_by_player jsonb:='{}'::jsonb;
  score_rows jsonb; p_periods jsonb:='[]'::jsonb; idx integer;
  total_home integer:=0; total_away integer:=0; saved_rev jsonb;
begin
  if auth.uid() is null or not coalesce(public.can_edit_match(p_match_id),false)
    or not exists(select 1 from public.profiles p where p.id=auth.uid() and p.active
      and not p.must_change_password and p.role in ('admin','coach')) then
    raise exception using errcode='42501',message='Gara non autorizzata';
  end if;
  select * into m from public.matches where id=p_match_id for update;
  if not found or m.match_type='TORNEO' then raise exception 'Il piazzamento del torneo va registrato separatamente'; end if;
  if m.status='completed' then
    return jsonb_build_object('status','already_completed','goals_for',m.goals_for,'goals_against',m.goals_against,'figc_periods',m.figc_periods);
  end if;
  if m.status<>'published' then raise exception 'Gara non pubblicata'; end if;
  if p_data->'final_requested' is distinct from 'true'::jsonb
    or jsonb_typeof(p_data->'games') is distinct from 'array'
    or octet_length(p_data::text)>500000
    or coalesce(p_data->>'token','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Richiesta di chiusura non valida';
  end if;
  if jsonb_array_length(p_data->'games')<>1 then raise exception 'Le gare di un torneo vanno gestite separatamente'; end if;
  g:=p_data->'games'->0;
  if g->>'status' is distinct from 'done' or coalesce(g->>'n','') !~ '^[1-4]$'
     or g->>'period' is distinct from g->>'n'
     or jsonb_typeof(g->'events') is distinct from 'array' then raise exception 'La partita non è finita'; end if;
  n:=(g->>'n')::integer;
  if m.match_type in ('FIGC','TORNEO FIGC') and n not in (3,4) then raise exception 'Servono 3 o 4 tempi FIGC'; end if;
  for e in select value from jsonb_array_elements(g->'events') loop
    kind:=e->>'kind';
    if current_period>n or coalesce(e->>'period','')<>current_period::text
      or coalesce(e->>'t','') !~ '^[0-9]{1,6}$' then raise exception 'Cronologia tempi non valida';end if;
    if kind='start' and not period_open then
      if jsonb_typeof(e->'ids') is distinct from 'array' then raise exception 'Formazione mancante'; end if;
      select array_agg(distinct v::uuid) into lineup from jsonb_array_elements_text(e->'ids') x(v);
      if coalesce(cardinality(lineup),0)=0 or array_position(lineup,null) is not null then
        raise exception 'Formazione non valida';
      end if;
      participants:=participants||lineup;
      period_open:=true;
    elsif not period_open then
      raise exception 'Azione registrata fuori dal tempo di gioco';
    elsif kind='sub' then
      outgoing:=(e->>'out')::uuid; incoming:=(e->>'in')::uuid;
      if not coalesce(outgoing=any(lineup),false) or incoming is null or incoming=any(lineup) then
        raise exception 'Sostituzione non valida';
      end if;
      lineup:=array_replace(lineup,outgoing,incoming);
      participants:=array_append(participants,incoming);
    elsif kind='goal' then
      home_goals[current_period]:=home_goals[current_period]+1;
      scorer:=nullif(e->>'id','')::uuid;
      if scorer is not null then
        if not (scorer=any(lineup)) then raise exception 'Marcatore non in campo'; end if;
        goals_by_player:=jsonb_set(goals_by_player,array[scorer::text],
          to_jsonb(coalesce((goals_by_player->>scorer::text)::int,0)+1),true);
      end if;
    elsif kind='against' then
      away_goals[current_period]:=away_goals[current_period]+1;
    elsif kind='end' then
      period_open:=false;current_period:=current_period+1;
    else raise exception 'Azione non riconosciuta';
    end if;
  end loop;
  if period_open or current_period<>n+1 then raise exception 'Non tutti i tempi sono conclusi'; end if;
  for idx in 1..n loop
    p_periods:=p_periods||jsonb_build_array(jsonb_build_array(home_goals[idx],away_goals[idx]));
    total_home:=total_home+home_goals[idx];
    total_away:=total_away+away_goals[idx];
  end loop;
  select array_agg(distinct id order by id) into participants from unnest(participants) x(id);
  select coalesce(jsonb_agg(jsonb_build_object('player_id',key,'goals',value::int) order by key),'[]'::jsonb)
    into score_rows from jsonb_each_text(goals_by_player);

  select data,rev into b from vu_touchline.board where mid=p_match_id;
  if found and b.data->>'token'=p_data->>'token' then
    if b.data is distinct from p_data then raise exception 'CONFLITTO: versione bordocampo diversa';end if;
    saved_rev:=to_jsonb(b.rev);
  else
    saved_rev:=public.vu_touch('write',p_match_id,jsonb_build_object('rev',p_rev,'data',p_data));
  end if;
  if m.match_type in ('FIGC','TORNEO FIGC') then
    perform public.vu_complete_figc_match(p_match_id,p_periods,participants,score_rows);
  else
    perform public.vu_complete_match(p_match_id,total_home,total_away,participants,score_rows);
  end if;
  return jsonb_build_object('status','completed','rev',saved_rev,'goals_for',total_home,'goals_against',total_away,
    'figc_periods',case when m.match_type in ('FIGC','TORNEO FIGC') then p_periods else null end,
    'played_ids',participants,'scorers',score_rows);
end
$finish$;
revoke all on function public.vu_finish_touchline_match(uuid,integer,jsonb) from public, anon, authenticated;
grant execute on function public.vu_finish_touchline_match(uuid,integer,jsonb) to authenticated;
