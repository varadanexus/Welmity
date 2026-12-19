CREATE TABLE welmity_admin.whatsapp_live_customer_profiles (
 recipient_id uuid PRIMARY KEY
  REFERENCES welmity_admin.whatsapp_live_recipients(id)
  ON DELETE CASCADE,

 profile_ciphertext text NOT NULL
  CHECK (
   length(profile_ciphertext) BETWEEN 63 AND 16445
   AND profile_ciphertext ~
    '^v1[.][0-9a-f]{24}[.]([0-9a-f]{2})+[.][0-9a-f]{32}$'
  ),

 key_fingerprint text NOT NULL
  CHECK (key_fingerprint ~ '^[0-9a-f]{64}$'),

 revision integer NOT NULL DEFAULT 0
  CHECK (revision >= 0),

 created_by uuid NOT NULL
  REFERENCES welmity_admin.users(id),

 updated_by uuid NOT NULL
  REFERENCES welmity_admin.users(id),

 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE welmity_admin.whatsapp_live_customer_profiles
 ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON welmity_admin.whatsapp_live_customer_profiles
 FROM PUBLIC,anon,authenticated,welmity_admin_runtime;

GRANT SELECT ON welmity_admin.whatsapp_live_customer_profiles
 TO welmity_admin_runtime;

CREATE POLICY whatsapp_customer_profiles_owner_read
 ON welmity_admin.whatsapp_live_customer_profiles
 FOR SELECT TO welmity_admin_runtime
 USING (welmity_admin.whatsapp_live_owner());
