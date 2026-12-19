create function public.vu_save_callup_v1(p_id uuid,p_expected timestamptz,p_match jsonb,p_players uuid[])
returns uuid language plpgsql security invoker set search_path='' as $$
declare
 m public.matches;
 prev public.matches;
begin
 m := jsonb_populate_record(null::public.matches,p_match);
 if auth.uid() is null or m.status is null or m.status not in ('published','draft','scheduled') or p_players is null then
   raise exception 'Convocazione non valida';
 end if;
 if p_expected is null then
   insert into public.matches(id,created_by,category_id,match_type,field_name,match_date,opponent,meeting_time,kick_off_time,jersey_color,shorts_color,socks_color,notice,coaches_text,status,tournament_name,home_away,dirigente_text,publish_at,published_at)
   values(p_id,auth.uid(),m.category_id,m.match_type,m.field_name,m.match_date,m.opponent,m.meeting_time,m.kick_off_time,m.jersey_color,m.shorts_color,m.socks_color,m.notice,m.coaches_text,m.status,m.tournament_name,m.home_away,m.dirigente_text,m.publish_at,m.published_at);
   perform public.vu_replace_match_players(p_id,p_players);
 else
   select * into prev from public.matches where id=p_id for update;
   if not found or prev.updated_at is distinct from p_expected or prev.category_id is distinct from m.category_id or prev.status in ('completed','cancelled') or (prev.status='published' and m.status<>'published') then
     raise exception 'Convocazione cambiata. Controlla lo storico prima di riprovare.';
   end if;
   if prev.status <> 'published' then
     perform public.vu_replace_match_players(p_id,p_players);
   end if;
   update public.matches set updated_at=clock_timestamp(),
     match_type=m.match_type,
     field_name=m.field_name,
     match_date=m.match_date,
     opponent=m.opponent,
     meeting_time=m.meeting_time,
     kick_off_time=m.kick_off_time,
     jersey_color=m.jersey_color,
     shorts_color=m.shorts_color,
     socks_color=m.socks_color,
     notice=m.notice,
     coaches_text=m.coaches_text,
     status=m.status,
     tournament_name=m.tournament_name,
     home_away=m.home_away,
     dirigente_text=m.dirigente_text,
     publish_at=m.publish_at,
     published_at=m.published_at
   where id=p_id;
   if not found then raise exception 'Modifica non autorizzata'; end if;
   if prev.status='published' then
     perform public.vu_replace_match_players(p_id,p_players);
   end if;
 end if;
 return p_id;
end;
$$;
revoke all on function public.vu_save_callup_v1(uuid,timestamptz,jsonb,uuid[]) from public,anon;
grant execute on function public.vu_save_callup_v1(uuid,timestamptz,jsonb,uuid[]) to authenticated;