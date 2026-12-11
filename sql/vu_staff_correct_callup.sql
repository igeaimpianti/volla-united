create function public.vu_staff_correct_callup(p_match_id uuid, p_player_id uuid, p_response text, p_expected_at timestamptz)
returns table(response text, responded_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  category uuid;
  corrected_at timestamptz;
begin
  if actor is null then raise exception using errcode='42501', message='Accesso richiesto'; end if;
  if p_response is null or p_response not in ('present','absent') or p_expected_at is null then
    raise exception using errcode='22023', message='Risposta non valida';
  end if;
  select m.category_id into category from public.matches m
    where m.id=p_match_id and m.status='published' for update;
  if not found or not exists (
    select 1 from public.profiles p where p.id=actor and p.active is true and p.must_change_password is false
      and (p.role='admin' or (p.role='coach' and exists (
        select 1 from public.coach_categories c where c.user_id=actor and c.category_id=category
      )))
  ) then raise exception using errcode='42501', message='Convocazione non disponibile o non autorizzata'; end if;
  if not exists (
    select 1 from public.match_players mp where mp.match_id=p_match_id and mp.player_id=p_player_id
  ) then raise exception using errcode='22023', message='Calciatore non convocato'; end if;
  update public.vu_callup_responses r
     set response=p_response, responded_by=actor, responded_at=clock_timestamp()
   where r.match_id=p_match_id and r.player_id=p_player_id and r.responded_at=p_expected_at
     and r.response<>p_response
   returning r.responded_at into corrected_at;
  if not found then
    raise exception using errcode='40001', message='La risposta è cambiata. Aggiorna e riprova.';
  end if;
  if p_response='absent' then
    insert into public.vu_callup_absences(match_id,player_id,reported_by)
    values(p_match_id,p_player_id,actor) on conflict do nothing;
  else
    delete from public.vu_callup_absences a where a.match_id=p_match_id and a.player_id=p_player_id;
  end if;
  return query select p_response, corrected_at;
end; $$;
revoke all on function public.vu_staff_correct_callup(uuid,uuid,text,timestamptz) from public, anon, authenticated;
grant execute on function public.vu_staff_correct_callup(uuid,uuid,text,timestamptz) to authenticated;
comment on function public.vu_staff_correct_callup(uuid,uuid,text,timestamptz) is
  'Corrects an existing family RSVP on a published call-up; restricted to active category coaches and admins. Does not alter actual attendance or send notifications.';
