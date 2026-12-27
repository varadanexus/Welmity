BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres' OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>167 OR (SELECT max(version) FROM supabase_migrations.schema_migrations)<>'20261228010000'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 THEN RAISE EXCEPTION 'Expected WELMITY 167'; END IF;
 PERFORM pg_advisory_xact_lock(784392635);
END $$;

CREATE OR REPLACE FUNCTION welmity_admin.refresh_addresses() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE login_address text; canonical text; names text[]; kind text:=NEW.probe->>'identity';
BEGIN
 IF kind IS NULL OR kind NOT IN ('primary','alias') THEN RETURN NEW; END IF;
 SELECT lower(address) INTO STRICT login_address FROM welmity_admin.email_mailboxes WHERE id=NEW.mailbox;
 -- Older primary probes stored just the aliases. New probes carry the
 -- complete unambiguous set, even when the connection is via an alias.
 SELECT array_agg(DISTINCT lower(n)) INTO names FROM jsonb_array_elements_text(
   CASE WHEN jsonb_typeof(NEW.probe->'addresses')='array' THEN NEW.probe->'addresses'
        WHEN kind='primary' THEN jsonb_build_array(login_address)||coalesce(NEW.probe->'aliases','[]'::jsonb)
        ELSE jsonb_build_array(login_address) END) AS x(n)
 WHERE length(n)<=254 AND lower(n) ~ '^[^@[:space:]]+@(welmity[.]com|varadanexus[.]com)$';
 IF (login_address=ANY(names)) IS NOT TRUE THEN RAISE EXCEPTION 'Unverified connection address'; END IF;
 IF kind='primary' THEN canonical:=login_address;
 ELSIF NEW.probe ? 'primary' THEN canonical:=nullif(lower(NEW.probe->>'primary'),'');
 ELSE
  -- The previous verifier excluded both the selected alias and the
  -- canonical address from aliases. Only a unique remainder is usable.
  SELECT min(n) INTO canonical FROM unnest(names) n WHERE n<>login_address AND NOT ((NEW.probe->'aliases') ? n) HAVING count(*)=1;
 END IF;
 IF canonical IS NOT NULL AND (NOT canonical=ANY(names) OR (kind='alias' AND canonical=login_address)) THEN RAISE EXCEPTION 'Inconsistent primary'; END IF;
 IF EXISTS(SELECT FROM welmity_admin.mail_address d JOIN welmity_admin.email_mailboxes m ON m.id=d.mailbox WHERE m.active AND d.mailbox<>NEW.mailbox AND lower(d.address)=ANY(names)) THEN RAISE EXCEPTION 'Conflicting verified address'; END IF;
 DELETE FROM welmity_admin.mail_address WHERE mailbox=NEW.mailbox AND NOT address=ANY(names);
 INSERT INTO welmity_admin.mail_address(mailbox,address,alias) SELECT NEW.mailbox,n,n IS DISTINCT FROM canonical FROM unnest(names) n
 ON CONFLICT(mailbox,address) DO UPDATE SET alias=excluded.alias;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION welmity_admin.refresh_addresses() FROM PUBLIC,anon,authenticated,welmity_admin_runtime;

DO $$ DECLARE before_ids uuid[]; BEGIN
 SELECT array_agg(id) INTO before_ids FROM welmity_admin.mail_address;
 UPDATE welmity_admin.mail_link_v1 l SET probe=probe WHERE probe->>'identity' IN ('primary','alias') AND EXISTS(SELECT FROM welmity_admin.email_mailboxes m WHERE m.id=l.mailbox AND m.active);
 IF EXISTS(SELECT unnest(before_ids) EXCEPT SELECT id FROM welmity_admin.mail_address) THEN RAISE EXCEPTION 'Existing address would be lost'; END IF;
END $$;
COMMIT;