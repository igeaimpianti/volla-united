ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS mvp_player_id uuid
 REFERENCES public.players(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS vu_notifications_mvp_match_idx
 ON public.notifications(match_id,mvp_player_id) WHERE mvp_player_id IS NOT NULL;

CREATE OR REPLACE FUNCTION vu_mvp_private.notify_parent()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=''
AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.player_id IS NOT DISTINCT FROM OLD.player_id THEN RETURN NEW; END IF;
 IF TG_OP IN ('UPDATE','DELETE') THEN
   DELETE FROM public.notifications n WHERE n.match_id=OLD.match_id AND n.mvp_player_id=OLD.player_id;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 INSERT INTO public.notifications (id,recipient_id,match_id,mvp_player_id,title,body,kind)
 SELECT gen_random_uuid(),recipient.parent_id,NEW.match_id,NEW.player_id,
        '🏆 Nuovo MVP della partita',
        'Una card MVP ti aspetta nell’app. Aprila per salvarla o condividerla.',
        'general'
 FROM (SELECT DISTINCT pp.parent_id FROM public.parent_players pp WHERE pp.player_id=NEW.player_id) recipient
 JOIN public.profiles p ON p.id=recipient.parent_id AND p.active IS TRUE AND p.role='parent';
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION vu_mvp_private.notify_parent() FROM PUBLIC,anon,authenticated;

DROP TRIGGER IF EXISTS vu_mvp_notify_parent ON vu_mvp_private.match_awards;
CREATE TRIGGER vu_mvp_notify_parent
AFTER INSERT OR UPDATE OF player_id OR DELETE ON vu_mvp_private.match_awards
FOR EACH ROW EXECUTE FUNCTION vu_mvp_private.notify_parent();
NOTIFY pgrst, 'reload schema';
