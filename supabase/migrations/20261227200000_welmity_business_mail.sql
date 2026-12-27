BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR NOT pg_has_role(session_user,'postgres','SET')
 OR current_database()<>'postgres' OR pg_is_in_recovery() OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>160
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261227190000'
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls)
 THEN RAISE EXCEPTION 'Expected WELMITY migration 160'; END IF;
 PERFORM pg_advisory_xact_lock(784392613);
 PERFORM pg_advisory_xact_lock(784392635);
END $$;

-- Only metadata. No message bodies, recipients, or plaintext OAuth credentials.
CREATE TABLE welmity_admin.mail_link_v1(
 mailbox uuid PRIMARY KEY REFERENCES welmity_admin.email_mailboxes(id),
 checked timestamptz, probe jsonb, binding text, sealed text);
CREATE TABLE welmity_admin.mail_release_v1(
 mailbox uuid REFERENCES welmity_admin.email_mailboxes(id), folder text NOT NULL CHECK(folder IN ('inbox','sent')),
 message text CHECK(message ~ '^[0-9]{1,32}$'), PRIMARY KEY(mailbox,folder,message));
ALTER TABLE welmity_admin.mail_link_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE welmity_admin.mail_release_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON welmity_admin.mail_link_v1,welmity_admin.mail_release_v1 FROM PUBLIC,anon,authenticated,welmity_admin_runtime;

CREATE FUNCTION welmity_admin.mail_control_v1(b jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE who uuid; root boolean; fresh boolean; op text:=b->>'op'; mid uuid:=(b->>'mailbox')::uuid;
 m welmity_admin.email_mailboxes; t welmity_admin.email_business; msg text:=b->>'message'; f text:=b->>'folder';
BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 SELECT u.id,r.is_owner,s.created_at>clock_timestamp()-interval '10 minutes' INTO STRICT who,root,fresh
 FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id JOIN welmity_admin.roles r ON r.id=u.role_id
 WHERE s.token_hash=current_setting('welmity.register_session',true) AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password FOR SHARE OF u,r,s;
 IF op='status' AND root THEN
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'approved',coalesce(x.approved,false),'version',x.version,'probe',l.probe,'checked',l.checked,'binding',l.binding,'linked',l.sealed IS NOT NULL,
  'eligible',NOT EXISTS(SELECT FROM welmity_admin.users p WHERE lower(p.email)=lower(a.address) AND (p.id<>who OR a.address<>'admin@varadanexus.com')))),'[]')
  FROM welmity_admin.email_mailboxes a LEFT JOIN welmity_admin.email_business x ON x.mailbox=a.id LEFT JOIN welmity_admin.mail_link_v1 l ON l.mailbox=a.id);
 END IF;
 SELECT * INTO STRICT m FROM welmity_admin.email_mailboxes WHERE id=mid FOR SHARE;
 SELECT * INTO t FROM welmity_admin.email_business WHERE mailbox=mid FOR SHARE;
 IF op IN ('binding','released') THEN
  IF NOT root AND (NOT m.active OR t.approved IS NOT TRUE OR (welmity_admin.email_selected()->>'mailbox') IS DISTINCT FROM mid::text) THEN RAISE insufficient_privilege; END IF;
  IF op='binding' THEN RETURN (SELECT jsonb_build_object('sealed',sealed,'binding',binding) FROM welmity_admin.mail_link_v1 WHERE mailbox=mid); END IF;
  RETURN (SELECT coalesce(jsonb_agg(message),'[]') FROM welmity_admin.mail_release_v1 WHERE mailbox=mid AND folder=f);
 END IF;
 IF NOT root OR (op<>'probe' AND NOT fresh) OR b->'confirm' IS DISTINCT FROM 'true'::jsonb OR (b->>'revision')::int IS DISTINCT FROM m.revision THEN RAISE insufficient_privilege; END IF;
 IF op IN ('probe','link') THEN
  IF op='link' AND (t.approved IS TRUE OR length(coalesce(b->>'sealed','')) NOT BETWEEN 30 AND 8192) THEN RAISE insufficient_privilege; END IF;
  INSERT INTO welmity_admin.mail_link_v1 AS l(mailbox,checked,probe,binding,sealed) VALUES(mid,clock_timestamp(),b->'probe',b->>'binding',b->>'sealed')
   ON CONFLICT(mailbox) DO UPDATE SET checked=excluded.checked,probe=excluded.probe,binding=excluded.binding,sealed=CASE WHEN op='link' THEN excluded.sealed ELSE l.sealed END;
  IF b->'probe'->>'identity' IN ('primary','alias') AND NOT m.active THEN UPDATE welmity_admin.email_mailboxes SET active=true,revision=revision+1,updated_at=now() WHERE id=mid; END IF;
 ELSIF op IN ('approve','revoke','disconnect') THEN
  IF (b->>'version')::uuid IS DISTINCT FROM t.version THEN RAISE serialization_failure; END IF;
  IF op='approve' AND (NOT m.active OR EXISTS(SELECT FROM welmity_admin.users p WHERE lower(p.email)=lower(m.address) AND (p.id<>who OR m.address<>'admin@varadanexus.com'))
   OR NOT EXISTS(SELECT FROM welmity_admin.mail_link_v1 l WHERE l.mailbox=mid AND l.checked>now()-interval '10 minutes' AND l.probe->>'identity'='primary' AND l.binding=b->>'binding' AND (l.probe->>'read'='verified' OR l.probe->>'send'='connected'))) THEN RAISE insufficient_privilege; END IF;
  INSERT INTO welmity_admin.email_business(mailbox,approved,version) VALUES(mid,op='approve',gen_random_uuid()) ON CONFLICT(mailbox) DO UPDATE SET approved=excluded.approved,version=excluded.version;
  IF op<>'approve' THEN
   DELETE FROM welmity_admin.mail_release_v1 WHERE mailbox=mid;
   DELETE FROM welmity_admin.email_shared_scope WHERE mailbox=mid;
   UPDATE welmity_admin.email_workspace SET selected=NULL,version=gen_random_uuid() WHERE selected=mid;
   UPDATE welmity_admin.email_employee_access SET revision=revision+1,mailbox=NULL,can_read=false,can_send=false,expires_at=NULL,changed_by=who,changed_at=now() WHERE mailbox=mid;
  END IF;
  IF op='disconnect' THEN
   DELETE FROM welmity_admin.mail_link_v1 WHERE mailbox=mid;
   UPDATE welmity_admin.email_mailboxes SET active=false,revision=revision+1,updated_at=now() WHERE id=mid;
  END IF;
 ELSIF op IN ('release','withdraw') AND t.approved IS TRUE AND m.active AND m.address='admin@varadanexus.com' THEN
  IF op='release' THEN INSERT INTO welmity_admin.mail_release_v1 VALUES(mid,f,msg) ON CONFLICT DO NOTHING;
  ELSE DELETE FROM welmity_admin.mail_release_v1 WHERE mailbox=mid AND folder=f AND message=msg; END IF;
  UPDATE welmity_admin.email_business SET version=gen_random_uuid() WHERE mailbox=mid;
 ELSE RAISE insufficient_privilege; END IF;
 INSERT INTO welmity_admin.audit(actor_id,module,action,target) VALUES(who,'email','mail_'||op,mid::text);
 RETURN '{"ok":true}';
END $$;
REVOKE ALL ON FUNCTION welmity_admin.mail_control_v1(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION welmity_admin.mail_control_v1(jsonb) TO welmity_admin_runtime;

DO $$ DECLARE body text; old text; BEGIN
 body:=pg_get_functiondef('welmity_admin.email_scope(jsonb)'::regprocedure);
 old:='NOT EXISTS(SELECT FROM welmity_admin.users u WHERE lower(u.email)=lower(m.address))';
 IF cardinality(string_to_array(body,old))<>2 THEN RAISE EXCEPTION 'Unexpected mail options'; END IF;
 body:=replace(body,old,$q$(NOT EXISTS(SELECT FROM welmity_admin.users u WHERE lower(u.email)=lower(m.address)) OR (m.address='admin@varadanexus.com' AND t.approved AND EXISTS(SELECT FROM welmity_admin.users u JOIN welmity_admin.roles r ON r.id=u.role_id WHERE r.is_owner AND u.active AND u.email=m.address)))$q$);
 EXECUTE replace(body,'IF NOT root THEN',$q$IF op NOT IN ('choices','choose','workspace','assignBox') OR op IS NULL THEN RAISE insufficient_privilege; END IF; IF NOT root THEN$q$);
 body:=pg_get_functiondef('welmity_admin.email_selected()'::regprocedure);
 old:='NOT EXISTS(SELECT FROM welmity_admin.users p WHERE lower(p.email)=lower(m.address))';
 IF cardinality(string_to_array(body,old))<>2 THEN RAISE EXCEPTION 'Unexpected selector'; END IF;
 body:=replace(body,old,$q$(NOT EXISTS(SELECT FROM welmity_admin.users p WHERE lower(p.email)=lower(m.address)) OR (m.address='admin@varadanexus.com' AND EXISTS(SELECT FROM welmity_admin.users p JOIN welmity_admin.roles pr ON pr.id=p.role_id WHERE pr.is_owner AND p.active AND p.email=m.address)))$q$);
 EXECUTE replace(body,'w.selected,w.version,','w.selected,md5(w.version::text||t.version::text)::uuid AS version,');
 body:=pg_get_functiondef('welmity_admin.business_keys_v1(text[])'::regprocedure);
 old:=$q$'email-inbox.view','email-inbox.reply'$q$;
 IF cardinality(string_to_array(body,old))<>2 THEN RAISE EXCEPTION 'Unexpected grant vocabulary'; END IF;
 EXECUTE replace(body,old,old||$q$,'email-inbox.manage','email-sent.manage','email-starred.view','email-scheduled.view','email-scheduled.send','email-settings.view','page:email/email-starred.open','page:email/email-scheduled.open','page:email/email-settings.open'$q$);
END $$;
COMMIT;