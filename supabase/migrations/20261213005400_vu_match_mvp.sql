CREATE SCHEMA IF NOT EXISTS vu_mvp_private;
REVOKE ALL ON SCHEMA vu_mvp_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA vu_mvp_private TO authenticated;

CREATE TABLE IF NOT EXISTS vu_mvp_private.match_awards (
 match_id uuid PRIMARY KEY REFERENCES public.matches(id) ON DELETE CASCADE,
 player_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
 awarded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS vu_mvp_match_awards_player_idx ON vu_mvp_private.match_awards(player_id);
ALTER TABLE vu_mvp_private.match_awards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vu_mvp_private.match_awards FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION vu_mvp_private.can_award(category uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT EXISTS (
 SELECT 1 FROM public.profiles p
 WHERE p.id=(SELECT auth.uid()) AND p.active IS TRUE AND p.must_change_password IS FALSE
 AND (p.role='admin' OR (p.role='coach' AND EXISTS (
 SELECT 1 FROM public.coach_categories c
 WHERE c.user_id=p.id AND c.category_id=$1 AND c.can_call_up IS TRUE)))
) $$;
REVOKE ALL ON FUNCTION vu_mvp_private.can_award(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION vu_mvp_private.complete(p_match_id uuid,p_goals_for integer,p_goals_against integer,p_periods jsonb,p_played_ids uuid[],p_scorers jsonb,p_mvp_player uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_category uuid; v_type text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION USING errcode='42501',message='Accesso richiesto'; END IF;
 SELECT category_id,match_type INTO v_category,v_type FROM public.matches WHERE id=p_match_id FOR UPDATE;
 IF NOT FOUND OR NOT vu_mvp_private.can_award(v_category) THEN
   RAISE EXCEPTION USING errcode='42501',message='Partita non disponibile o non autorizzata';
 END IF;
 IF v_type='TORNEO' THEN RAISE EXCEPTION 'L’MVP si assegna a una singola partita'; END IF;
 IF p_mvp_player IS NOT NULL AND (
   NOT coalesce(p_mvp_player=ANY(p_played_ids),false)
   OR NOT EXISTS(SELECT 1 FROM public.match_players mp WHERE mp.match_id=p_match_id AND mp.player_id=p_mvp_player)
 ) THEN RAISE EXCEPTION USING errcode='22023',message='L’MVP deve essere un calciatore che ha giocato'; END IF;
 IF v_type IN ('TORNEO FIGC','FIGC') THEN
   PERFORM public.vu_complete_figc_match(p_match_id,p_periods,p_played_ids,p_scorers);
 ELSE
   PERFORM public.vu_complete_match(p_match_id,p_goals_for,p_goals_against,p_played_ids,p_scorers);
 END IF;
 IF p_mvp_player IS NULL THEN
   DELETE FROM vu_mvp_private.match_awards WHERE match_id=p_match_id;
 ELSE
   INSERT INTO vu_mvp_private.match_awards AS a (match_id,player_id) VALUES (p_match_id,p_mvp_player)
   ON CONFLICT (match_id) DO UPDATE SET player_id=excluded.player_id,awarded_at=clock_timestamp()
   WHERE a.player_id IS DISTINCT FROM excluded.player_id;
 END IF;
END $$;

CREATE OR REPLACE FUNCTION vu_mvp_private.for_match(p_match_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT a.player_id FROM vu_mvp_private.match_awards a JOIN public.matches m ON m.id=a.match_id
 JOIN public.match_players mp ON mp.match_id=m.id AND mp.player_id=a.player_id AND mp.played IS TRUE
 WHERE m.id=$1 AND m.status='completed' AND vu_mvp_private.can_award(m.category_id)
$$;

CREATE OR REPLACE FUNCTION vu_mvp_private.for_player(p_player_id uuid)
RETURNS TABLE(match_id uuid, match_date date, opponent text, goals_for integer, goals_against integer, figc_periods jsonb, week_ends_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT m.id,m.match_date,m.opponent,m.goals_for,m.goals_against,m.figc_periods, (date_trunc('week',a.awarded_at AT TIME ZONE 'Europe/Rome') + interval '1 week') AT TIME ZONE 'Europe/Rome'
 FROM vu_mvp_private.match_awards a
 JOIN public.matches m ON m.id=a.match_id
 JOIN public.match_players mp ON mp.match_id=m.id AND mp.player_id=a.player_id AND mp.played IS TRUE
 JOIN public.players p ON p.id=a.player_id
 JOIN public.profiles actor ON actor.id=(SELECT auth.uid()) AND actor.active IS TRUE AND actor.must_change_password IS FALSE
 WHERE a.player_id=$1 AND m.status='completed'
   AND ((actor.role='parent' AND public.vu_parent_has_player(p.id))
     OR (actor.role IN ('admin','coach') AND public.can_access_category(p.category_id)))
 ORDER BY m.match_date DESC,m.id
$$;

CREATE OR REPLACE FUNCTION public.vu_mvp_complete(p_match_id uuid,p_goals_for integer,p_goals_against integer,p_periods jsonb,p_played_ids uuid[],p_scorers jsonb,p_mvp_player uuid)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $$ SELECT vu_mvp_private.complete($1,$2,$3,$4,$5,$6,$7) $$;
CREATE OR REPLACE FUNCTION public.vu_mvp_for_match(p_match_id uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT vu_mvp_private.for_match($1) $$;
CREATE OR REPLACE FUNCTION public.vu_mvp_for_player(p_player_id uuid)
RETURNS TABLE(match_id uuid, match_date date, opponent text, goals_for integer, goals_against integer, figc_periods jsonb, week_ends_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$ SELECT * FROM vu_mvp_private.for_player($1) $$;

REVOKE ALL ON FUNCTION vu_mvp_private.complete(uuid,integer,integer,jsonb,uuid[],jsonb,uuid),vu_mvp_private.for_match(uuid),vu_mvp_private.for_player(uuid),public.vu_mvp_complete(uuid,integer,integer,jsonb,uuid[],jsonb,uuid),public.vu_mvp_for_match(uuid),public.vu_mvp_for_player(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION vu_mvp_private.complete(uuid,integer,integer,jsonb,uuid[],jsonb,uuid),vu_mvp_private.for_match(uuid),vu_mvp_private.for_player(uuid),public.vu_mvp_complete(uuid,integer,integer,jsonb,uuid[],jsonb,uuid),public.vu_mvp_for_match(uuid),public.vu_mvp_for_player(uuid) TO authenticated;
