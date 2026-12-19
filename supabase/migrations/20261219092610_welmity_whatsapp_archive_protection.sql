CREATE OR REPLACE FUNCTION welmity_admin.whatsapp_live_archive_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $$
DECLARE
 v_status text;
BEGIN
 SELECT status INTO v_status
 FROM welmity_admin.whatsapp_live_conversations
 WHERE recipient_id=NEW.recipient_id
 FOR UPDATE;

 IF v_status='archived' THEN
  RAISE EXCEPTION 'Archived conversation must be reopened before dispatch'
   USING ERRCODE='42501';
 END IF;

 RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
 welmity_admin.whatsapp_live_archive_guard()
 FROM PUBLIC,anon,authenticated,welmity_admin_runtime;

DROP TRIGGER IF EXISTS whatsapp_live_archive_guard
 ON welmity_admin.whatsapp_live_dispatch;

CREATE TRIGGER whatsapp_live_archive_guard
 BEFORE INSERT
 ON welmity_admin.whatsapp_live_dispatch
 FOR EACH ROW
 EXECUTE FUNCTION welmity_admin.whatsapp_live_archive_guard();

DO $migration$
DECLARE
 v_definition text;
 v_checkpoint text;
BEGIN
 SELECT pg_get_functiondef(
  'welmity_admin.whatsapp_live_manage_conversation(uuid,integer,text,text,uuid,timestamptz)'::regprocedure
 ) INTO v_definition;

 v_checkpoint :=
 'v_actor := current_setting(''welmity.whatsapp_actor'',true)::uuid;';

 IF strpos(v_definition,v_checkpoint)=0 THEN
  RAISE EXCEPTION 'Conversation management checkpoint missing';
 END IF;

 IF strpos(v_definition,'Live inbox disabled')=0 THEN
  v_definition := replace(
   v_definition,
   v_checkpoint,
   'IF NOT EXISTS (
     SELECT 1
     FROM welmity_admin.whatsapp_live_inbox_control
     WHERE singleton AND enabled
    ) THEN
     RAISE EXCEPTION ''Live inbox disabled''
      USING ERRCODE=''22023'';
    END IF;

    '||v_checkpoint
  );

  EXECUTE v_definition;
 END IF;
END;
$migration$;
