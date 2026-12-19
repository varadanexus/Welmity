ALTER TABLE welmity_admin.whatsapp_live_conversations
 ADD COLUMN last_read_message_id uuid;

CREATE INDEX whatsapp_live_read_order_idx
 ON welmity_admin.whatsapp_live_messages
 (conversation_id,occurred_at,id)
 WHERE direction='inbound';

CREATE OR REPLACE FUNCTION welmity_admin.whatsapp_live_mark_read(
 p_conversation uuid,
 p_revision integer,
 p_message uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $$
DECLARE
 v_row welmity_admin.whatsapp_live_conversations%ROWTYPE;
 v_checkpoint timestamptz;
 v_actor uuid;
 v_revision integer;
BEGIN
 IF NOT coalesce(welmity_admin.whatsapp_live_owner(),false) THEN
  RAISE EXCEPTION 'Owner access required'
   USING ERRCODE='42501';
 END IF;

 IF NOT EXISTS (
  SELECT 1
  FROM welmity_admin.whatsapp_live_inbox_control
  WHERE singleton AND enabled
 ) THEN
  RAISE EXCEPTION 'Live inbox disabled'
   USING ERRCODE='22023';
 END IF;

 v_actor := current_setting('welmity.whatsapp_actor',true)::uuid;

 SELECT * INTO v_row
 FROM welmity_admin.whatsapp_live_conversations
 WHERE id=p_conversation
 FOR UPDATE;

 IF NOT FOUND THEN
  RAISE EXCEPTION 'Conversation not found'
   USING ERRCODE='P0002';
 END IF;

 IF p_revision IS NULL OR p_revision<0 THEN
  RAISE EXCEPTION 'Invalid revision'
   USING ERRCODE='22023';
 END IF;

 IF v_row.revision<>p_revision THEN
  RAISE EXCEPTION 'Conversation changed'
   USING ERRCODE='40001';
 END IF;

 SELECT occurred_at INTO v_checkpoint
 FROM welmity_admin.whatsapp_live_messages
 WHERE id=p_message
 AND conversation_id=p_conversation
 AND direction='inbound';

 IF NOT FOUND
  OR NOT isfinite(v_checkpoint)
  OR v_checkpoint>clock_timestamp()
  OR v_row.last_inbound_at IS NULL
  OR v_checkpoint>v_row.last_inbound_at
 THEN
  RAISE EXCEPTION 'Invalid inbound message checkpoint'
   USING ERRCODE='22023';
 END IF;

 IF v_row.last_read_at IS NOT NULL THEN
  IF v_checkpoint<v_row.last_read_at THEN
   RETURN v_row.revision;
  END IF;

  IF v_checkpoint=v_row.last_read_at AND (
   v_row.last_read_message_id IS NULL
   OR p_message<=v_row.last_read_message_id
  ) THEN
   RETURN v_row.revision;
  END IF;
 END IF;

 v_revision := v_row.revision+1;

 UPDATE welmity_admin.whatsapp_live_conversations
 SET last_read_at=v_checkpoint,
     last_read_message_id=p_message,
     revision=v_revision,
     updated_at=clock_timestamp()
 WHERE id=p_conversation;

 INSERT INTO welmity_admin.whatsapp_live_conversation_events(
  conversation_id,event_type,
  previous_status,new_status,
  previous_assignee,new_assignee,
  revision,recorded_by
 )
 VALUES(
  p_conversation,'marked_read',
  v_row.status,v_row.status,
  v_row.assigned_to,v_row.assigned_to,
  v_revision,v_actor
 );

 RETURN v_revision;
END;
$$;

REVOKE ALL ON FUNCTION
 welmity_admin.whatsapp_live_mark_read(uuid,integer,uuid)
 FROM PUBLIC,anon,authenticated,welmity_admin_runtime;

GRANT EXECUTE ON FUNCTION
 welmity_admin.whatsapp_live_mark_read(uuid,integer,uuid)
 TO welmity_admin_runtime;

DO $migration$
DECLARE
 v_definition text;
 v_updated text;
BEGIN
 SELECT pg_get_functiondef(
  'welmity_admin.whatsapp_live_manage_conversation(uuid,integer,text,text,uuid,timestamptz)'::regprocedure
 ) INTO v_definition;

 v_updated := regexp_replace(
  v_definition,
  'WHEN ''mark_read'' THEN',
  'WHEN ''mark_read'' THEN
   RAISE EXCEPTION ''Unique message checkpoint required''
    USING ERRCODE=''22023'';'
 );

 IF v_updated=v_definition THEN
  RAISE EXCEPTION 'Read checkpoint replacement failed';
 END IF;

 EXECUTE v_updated;
END;
$migration$;
