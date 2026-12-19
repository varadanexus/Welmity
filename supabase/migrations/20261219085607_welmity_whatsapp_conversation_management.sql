ALTER TABLE welmity_admin.whatsapp_live_conversations
 ADD COLUMN status text NOT NULL DEFAULT 'open',
 ADD COLUMN revision integer NOT NULL DEFAULT 0,
 ADD COLUMN last_read_at timestamptz,
 ADD COLUMN assigned_to uuid REFERENCES welmity_admin.users(id),
 ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE welmity_admin.whatsapp_live_conversations
 ADD CONSTRAINT whatsapp_live_conversation_status_check
 CHECK (status IN ('open','awaiting_response','resolved','archived')),
 ADD CONSTRAINT whatsapp_live_conversation_revision_check
 CHECK (revision >= 0);

CREATE INDEX whatsapp_live_conversation_status_idx
 ON welmity_admin.whatsapp_live_conversations(status,last_inbound_at DESC);

CREATE TABLE welmity_admin.whatsapp_live_conversation_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 conversation_id uuid NOT NULL
  REFERENCES welmity_admin.whatsapp_live_conversations(id),
 event_type text NOT NULL
  CHECK (event_type IN ('status_changed','assignment_changed','marked_read')),
 previous_status text,
 new_status text,
 previous_assignee uuid REFERENCES welmity_admin.users(id),
 new_assignee uuid REFERENCES welmity_admin.users(id),
 revision integer NOT NULL CHECK (revision > 0),
 recorded_by uuid NOT NULL REFERENCES welmity_admin.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(conversation_id,revision)
);

ALTER TABLE welmity_admin.whatsapp_live_conversation_events
 ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON welmity_admin.whatsapp_live_conversation_events
 FROM PUBLIC,anon,authenticated,welmity_admin_runtime;

GRANT SELECT ON welmity_admin.whatsapp_live_conversation_events
 TO welmity_admin_runtime;

CREATE POLICY whatsapp_live_conversation_events_owner_read
 ON welmity_admin.whatsapp_live_conversation_events
 FOR SELECT TO welmity_admin_runtime
 USING (welmity_admin.whatsapp_live_owner());

CREATE INDEX whatsapp_live_conversation_events_lookup
 ON welmity_admin.whatsapp_live_conversation_events
 (conversation_id,created_at DESC);
