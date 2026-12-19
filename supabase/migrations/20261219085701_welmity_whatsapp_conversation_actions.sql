CREATE FUNCTION welmity_admin.whatsapp_live_manage_conversation(
 p_conversation uuid,
 p_revision integer,
 p_action text,
 p_status text,
 p_assignee uuid,
 p_read_through timestamptz
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
 v_actor uuid;
 v_row welmity_admin.whatsapp_live_conversations%ROWTYPE;
 v_revision integer;
 v_event text;
 v_status text;
 v_assignee uuid;
 v_read_at timestamptz;
BEGIN
 IF NOT coalesce(welmity_admin.whatsapp_live_owner(),false) THEN
  RAISE EXCEPTION 'Owner access required' USING ERRCODE='42501';
 END IF;

 v_actor := current_setting('welmity.whatsapp_actor',true)::uuid;

 IF p_revision IS NULL OR p_revision < 0 THEN
  RAISE EXCEPTION 'Invalid revision' USING ERRCODE='22023';
 END IF;

 SELECT * INTO v_row
 FROM welmity_admin.whatsapp_live_conversations
 WHERE id=p_conversation
 FOR UPDATE;

 IF NOT FOUND THEN
  RAISE EXCEPTION 'Conversation not found' USING ERRCODE='P0002';
 END IF;

 IF v_row.revision <> p_revision THEN
  RAISE EXCEPTION 'Conversation changed; refresh first'
   USING ERRCODE='40001';
 END IF;

 v_status := v_row.status;
 v_assignee := v_row.assigned_to;
 v_read_at := v_row.last_read_at;

 CASE p_action

 WHEN 'status' THEN

  IF p_status IS NULL OR p_status NOT IN (
   'open','awaiting_response','resolved','archived'
  ) THEN
   RAISE EXCEPTION 'Invalid conversation status'
    USING ERRCODE='22023';
  END IF;

  IF v_row.status='archived' AND p_status<>'open' THEN
   RAISE EXCEPTION 'Reopen archived conversation first'
    USING ERRCODE='22023';
  END IF;

  IF v_row.status=p_status THEN
   RETURN v_row.revision;
  END IF;

  v_status := p_status;
  v_event := 'status_changed';

 WHEN 'assign' THEN

  IF v_row.status='archived' THEN
   RAISE EXCEPTION 'Archived conversation'
    USING ERRCODE='22023';
  END IF;

  IF p_assignee IS NOT NULL AND NOT EXISTS (
   SELECT 1
   FROM welmity_admin.users u
   WHERE u.id=p_assignee
   AND u.active
   AND NOT u.must_change_password
  ) THEN
   RAISE EXCEPTION 'Invalid assignee'
    USING ERRCODE='22023';
  END IF;

  IF v_row.assigned_to IS NOT DISTINCT FROM p_assignee THEN
   RETURN v_row.revision;
  END IF;

  v_assignee := p_assignee;
  v_event := 'assignment_changed';

 WHEN 'mark_read' THEN

  IF p_read_through IS NULL
   OR NOT isfinite(p_read_through)
   OR p_read_through > clock_timestamp()
   OR v_row.last_inbound_at IS NULL
   OR p_read_through > v_row.last_inbound_at
  THEN
   RAISE EXCEPTION 'Invalid read checkpoint'
    USING ERRCODE='22023';
  END IF;

  IF NOT EXISTS (
   SELECT 1
   FROM welmity_admin.whatsapp_live_messages m
   WHERE m.conversation_id=p_conversation
   AND m.direction='inbound'
   AND m.occurred_at=p_read_through
  ) THEN
   RAISE EXCEPTION 'Unknown inbound read checkpoint'
    USING ERRCODE='22023';
  END IF;

  IF v_row.last_read_at IS NOT NULL
   AND p_read_through <= v_row.last_read_at THEN
   RETURN v_row.revision;
  END IF;

  v_read_at := p_read_through;
  v_event := 'marked_read';

 ELSE
  RAISE EXCEPTION 'Invalid conversation action'
   USING ERRCODE='22023';

 END CASE;

 v_revision := v_row.revision+1;

 UPDATE welmity_admin.whatsapp_live_conversations
 SET status=v_status,
     assigned_to=v_assignee,
     last_read_at=v_read_at,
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
  p_conversation,v_event,
  v_row.status,v_status,
  v_row.assigned_to,v_assignee,
  v_revision,v_actor
 );

 RETURN v_revision;
END;
$$;

REVOKE ALL ON FUNCTION
 welmity_admin.whatsapp_live_manage_conversation(
 uuid,integer,text,text,uuid,timestamptz
 )
 FROM PUBLIC,anon,authenticated,welmity_admin_runtime;

GRANT EXECUTE ON FUNCTION
 welmity_admin.whatsapp_live_manage_conversation(
 uuid,integer,text,text,uuid,timestamptz
 )
 TO welmity_admin_runtime;
