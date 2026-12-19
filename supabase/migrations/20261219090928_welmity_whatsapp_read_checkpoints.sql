CREATE INDEX IF NOT EXISTS whatsapp_live_unread_lookup
ON welmity_admin.whatsapp_live_messages(
 conversation_id,occurred_at
)
WHERE direction='inbound';

CREATE FUNCTION welmity_admin.whatsapp_live_mark_read(
 p_conversation uuid,
 p_revision integer,
 p_message uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
 v_checkpoint timestamptz;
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

 SELECT occurred_at INTO v_checkpoint
 FROM welmity_admin.whatsapp_live_messages
 WHERE id=p_message
 AND conversation_id=p_conversation
 AND direction='inbound';

 IF NOT FOUND THEN
  RAISE EXCEPTION 'Invalid inbound message checkpoint'
   USING ERRCODE='22023';
 END IF;

 RETURN welmity_admin.whatsapp_live_manage_conversation(
  p_conversation,
  p_revision,
  'mark_read',
  NULL::text,
  NULL::uuid,
  v_checkpoint
 );
END;
$$;

REVOKE ALL ON FUNCTION
 welmity_admin.whatsapp_live_mark_read(uuid,integer,uuid)
 FROM PUBLIC,anon,authenticated,welmity_admin_runtime;

GRANT EXECUTE ON FUNCTION
 welmity_admin.whatsapp_live_mark_read(uuid,integer,uuid)
 TO welmity_admin_runtime;
