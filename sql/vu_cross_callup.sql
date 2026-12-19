CREATE OR REPLACE FUNCTION public.validate_match_player()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_match_cat uuid;
  v_player_cat uuid;
  v_count integer;
  v_old_player uuid;
  v_old_match uuid;
BEGIN

  IF TG_OP = 'UPDATE' THEN
    v_old_player := OLD.player_id;
    v_old_match := OLD.match_id;
  END IF;

  SELECT category_id INTO v_match_cat
  FROM public.matches
  WHERE id = NEW.match_id
  FOR UPDATE;

  SELECT category_id INTO v_player_cat
  FROM public.players
  WHERE id = NEW.player_id;

  IF v_match_cat IS NULL OR v_player_cat IS NULL THEN
    RAISE EXCEPTION 'Partita o calciatore non trovato';
  END IF;

  IF session_user = 'postgres' AND auth.uid() IS NULL AND current_setting('role',true) = 'none' THEN
    RETURN NEW;
  END IF;
  IF NOT (
    public.is_admin()
    OR public.can_call_up_category(v_match_cat)
  ) THEN
    RAISE EXCEPTION 'Operazione non autorizzata';
  END IF;

  IF v_match_cat = v_player_cat THEN
    RETURN NEW;
  END IF;

  IF public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND NEW.match_id = OLD.match_id
     AND NEW.player_id = OLD.player_id THEN
    RETURN NEW;
  END IF;

  SELECT count(*)
  INTO v_count
  FROM public.match_players mp
  JOIN public.players p ON p.id = mp.player_id
  WHERE mp.match_id = NEW.match_id
    AND p.category_id <> v_match_cat
    AND (
      TG_OP = 'INSERT'
      OR mp.player_id IS DISTINCT FROM v_old_player
      OR mp.match_id IS DISTINCT FROM v_old_match
    );

  IF v_count >= 5 THEN
    RAISE EXCEPTION
      'Hai raggiunto il limite massimo di 5 calciatori di altri gruppi';
  END IF;

  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.vu_cross_callup_directory(p_week_end date DEFAULT NULL)
 RETURNS TABLE(id uuid, category_id uuid, first_name text, last_name text, active boolean, category_name text, training_count integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT p.id, p.category_id, p.first_name, p.last_name, p.active, source.name,
   CASE WHEN p_week_end IS NULL THEN NULL ELSE (
     SELECT count(DISTINCT s.training_date)::integer
     FROM public.training_sessions s JOIN public.training_attendance a ON a.session_id = s.id
     WHERE s.category_id = p.category_id AND a.player_id = p.id AND a.present IS TRUE
       AND s.training_date BETWEEN date_trunc('week', p_week_end::timestamp)::date AND LEAST(p_week_end, (now() AT TIME ZONE 'Europe/Rome')::date)
   ) END
 FROM public.players p JOIN public.categories source ON source.id = p.category_id
 WHERE p.active IS DISTINCT FROM false
 AND (p_week_end IS NULL OR p_week_end BETWEEN (now() AT TIME ZONE 'Europe/Rome')::date - 90 AND (now() AT TIME ZONE 'Europe/Rome')::date + 14) AND EXISTS (
   SELECT 1 FROM public.coach_categories cc
   JOIN public.categories target ON target.id = cc.category_id
   JOIN public.profiles profile ON profile.id = cc.user_id
   WHERE cc.user_id = (SELECT auth.uid())
     AND profile.role = 'coach' AND profile.active AND NOT profile.must_change_password
     AND cc.can_call_up = true AND target.id <> source.id
 );
$function$
;
REVOKE ALL ON FUNCTION public.vu_cross_callup_directory(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vu_cross_callup_directory(date) TO authenticated;
