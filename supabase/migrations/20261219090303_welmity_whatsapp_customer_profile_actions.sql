CREATE FUNCTION welmity_admin.whatsapp_live_save_customer_profile(
 p_recipient uuid,
 p_revision integer,
 p_ciphertext text,
 p_fingerprint text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
 v_actor uuid;
 v_revision integer;
 v_archived boolean;
BEGIN
 IF NOT coalesce(welmity_admin.whatsapp_live_owner(),false) THEN
  RAISE EXCEPTION 'Owner access required'
   USING ERRCODE='42501';
 END IF;

 v_actor := current_setting('welmity.whatsapp_actor',true)::uuid;

 IF p_recipient IS NULL
  OR p_ciphertext IS NULL
  OR length(p_ciphertext) NOT BETWEEN 63 AND 16445
  OR p_ciphertext !~
   '^v1[.][0-9a-f]{24}[.]([0-9a-f]{2})+[.][0-9a-f]{32}$'
  OR p_fingerprint IS NULL
  OR p_fingerprint !~ '^[0-9a-f]{64}$'
 THEN
  RAISE EXCEPTION 'Invalid encrypted profile'
   USING ERRCODE='22023';
 END IF;

 IF p_revision IS NOT NULL AND (
  p_revision<0 OR p_revision>=2147483647
 ) THEN
  RAISE EXCEPTION 'Invalid profile revision'
   USING ERRCODE='22023';
 END IF;

 SELECT archived INTO v_archived
 FROM welmity_admin.whatsapp_live_recipients
 WHERE id=p_recipient
 FOR UPDATE;

 IF NOT FOUND THEN
  RAISE EXCEPTION 'Recipient not found'
   USING ERRCODE='P0002';
 END IF;

 IF v_archived THEN
  RAISE EXCEPTION 'Archived recipient'
   USING ERRCODE='22023';
 END IF;

 SELECT revision INTO v_revision
 FROM welmity_admin.whatsapp_live_customer_profiles
 WHERE recipient_id=p_recipient
 FOR UPDATE;

 IF NOT FOUND THEN

  IF p_revision IS NOT NULL THEN
   RAISE EXCEPTION 'Profile changed; refresh first'
    USING ERRCODE='40001';
  END IF;

  INSERT INTO welmity_admin.whatsapp_live_customer_profiles(
   recipient_id,
   profile_ciphertext,
   key_fingerprint,
   revision,
   created_by,
   updated_by
  )
  VALUES(
   p_recipient,
   p_ciphertext,
   p_fingerprint,
   0,
   v_actor,
   v_actor
  );

  RETURN 0;

 END IF;

 IF p_revision IS DISTINCT FROM v_revision THEN
  RAISE EXCEPTION 'Profile changed; refresh first'
   USING ERRCODE='40001';
 END IF;

 UPDATE welmity_admin.whatsapp_live_customer_profiles
 SET profile_ciphertext=p_ciphertext,
     key_fingerprint=p_fingerprint,
     revision=v_revision+1,
     updated_by=v_actor,
     updated_at=clock_timestamp()
 WHERE recipient_id=p_recipient;

 RETURN v_revision+1;
END;
$$;

REVOKE ALL ON FUNCTION
 welmity_admin.whatsapp_live_save_customer_profile(
  uuid,integer,text,text
 )
 FROM PUBLIC,anon,authenticated,welmity_admin_runtime;

GRANT EXECUTE ON FUNCTION
 welmity_admin.whatsapp_live_save_customer_profile(
  uuid,integer,text,text
 )
 TO welmity_admin_runtime;
