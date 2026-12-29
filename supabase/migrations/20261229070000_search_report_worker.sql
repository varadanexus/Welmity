-- 180 / M02.14H.4. Production proposal only. No login, password, cron or grant on install.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
SET LOCAL createrole_self_grant='';
DO $$ BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>179
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261229060000'
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('welmity_admin.search_connections'::regclass,'welmity_admin.search_samples'::regclass) AND relrowsecurity AND relowner='postgres'::regrole)<>2
 OR (SELECT count(*) FROM welmity_admin.search_connections WHERE NOT enabled AND lease IS NULL)<>2
 OR EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_search_worker')
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole)
 THEN RAISE EXCEPTION 'Expected inactive WELMITY 179'; END IF;
END $$;
CREATE ROLE welmity_search_worker NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 3;
ALTER ROLE welmity_search_worker SET search_path=pg_catalog;
ALTER ROLE welmity_search_worker SET statement_timeout='5s';
CREATE SCHEMA welmity_reporting;
REVOKE ALL ON SCHEMA welmity_reporting FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime,welmity_search_worker;
GRANT USAGE ON SCHEMA welmity_reporting TO welmity_admin_runtime,welmity_search_worker;
ALTER TABLE welmity_admin.search_connections ADD COLUMN report_daily boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT report_daily_enabled CHECK(NOT report_daily OR enabled);
-- One pending request per provider. No Worker or EMS table access, including session hashes.
CREATE TABLE welmity_reporting.control(
 provider text PRIMARY KEY REFERENCES welmity_admin.search_connections, generation uuid, seen timestamptz,
 daily_day date, outcome text);
INSERT INTO welmity_reporting.control(provider) VALUES ('Google'),('Bing');
CREATE TABLE welmity_reporting.jobs(
 provider text PRIMARY KEY REFERENCES welmity_reporting.control, actor uuid, session_digest text,
 kind text NOT NULL, first_day date NOT NULL,last_day date NOT NULL,path text NOT NULL DEFAULT '',part int NOT NULL DEFAULT 0,
 paths jsonb NOT NULL DEFAULT '[]', revision int NOT NULL, deadline timestamptz NOT NULL,
 attempts int NOT NULL DEFAULT 0, lease uuid, until_at timestamptz, fingerprint text,
 CHECK((actor IS NULL)=(session_digest IS NULL)), CHECK(first_day<=last_day AND last_day-first_day<31),
 CHECK(part BETWEEN 0 AND 19 AND length(path)<=280 AND jsonb_typeof(paths)='array' AND octet_length(paths::text)<=524288));
ALTER TABLE welmity_reporting.control ENABLE ROW LEVEL SECURITY;
ALTER TABLE welmity_reporting.jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA welmity_reporting FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime,welmity_search_worker;

-- Private helpers: no caller-controlled SQL, session or user identifiers exposed to the Worker.
CREATE FUNCTION welmity_reporting.authority(digest text,cap text,owner_only boolean) RETURNS uuid
LANGUAGE sql SET search_path='' AS $$
 SELECT u.id FROM welmity_admin.sessions s JOIN welmity_admin.users u ON u.id=s.user_id
 JOIN welmity_admin.roles r ON r.id=u.role_id
 CROSS JOIN LATERAL (SELECT welmity_admin.delegated_rights_v1(u.id,welmity_admin.employee_rights_v1(u.id,r.permissions)) AS g) rights
 WHERE s.token_hash=digest AND s.expires_at>clock_timestamp() AND u.active AND NOT u.qa_account AND NOT u.must_change_password
 AND (r.is_owner OR (NOT owner_only AND rights.g @> ARRAY['search-performance.read','search-performance.'||cap]
 AND ('pages.explicit'<>ALL(rights.g) OR 'page:search/search-performance.open'=ANY(rights.g))))
$$;
CREATE FUNCTION welmity_reporting.event(person uuid,action_name text,p text,detail text) RETURNS void
LANGUAGE sql SET search_path='' AS $$
 INSERT INTO welmity_admin.audit(actor_id,action,module,target) VALUES(person,action_name,'search-performance',p||':'||detail)
$$;
CREATE FUNCTION welmity_reporting.cancel_job(p text,reason text) RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
DECLARE j welmity_reporting.jobs;
BEGIN
 DELETE FROM welmity_reporting.jobs WHERE provider=p RETURNING * INTO j;
 IF FOUND THEN
  PERFORM welmity_reporting.event(j.actor,'report_failed',p,j.kind||':'||reason);
  UPDATE welmity_reporting.control SET outcome=reason WHERE provider=p;
  UPDATE welmity_admin.search_connections SET lease=NULL,problem=reason WHERE provider=p;
 END IF;
END $$;
CREATE FUNCTION welmity_reporting.status(p text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('ready',c.generation IS NOT NULL AND c.seen>now()-interval '12 minutes',
 'seen',c.seen,'granted',c.generation IS NOT NULL,'outcome',c.outcome,'queue',CASE WHEN j.provider IS NULL THEN 'Idle'
 WHEN j.deadline<=now() OR j.until_at<=now() THEN 'Expired · awaiting recovery' WHEN j.lease IS NOT NULL THEN 'Running'
 WHEN j.attempts>0 THEN 'Retry pending' ELSE 'Queued' END)
 FROM welmity_reporting.control c LEFT JOIN welmity_reporting.jobs j USING(provider) WHERE c.provider=p
$$;
CREATE FUNCTION welmity_reporting.settings(p text,on_off boolean,daily boolean,days int,expected int) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c welmity_admin.search_connections; person uuid;
BEGIN
 SELECT * INTO STRICT c FROM welmity_admin.search_connections WHERE provider=p FOR UPDATE;
 person:=welmity_reporting.authority(current_setting('welmity.register_session',true),'connections',on_off AND (NOT c.enabled OR daily<>c.report_daily));
 IF person IS NULL OR c.revision IS DISTINCT FROM expected OR days NOT BETWEEN 7 AND 180 OR
 (on_off AND (welmity_reporting.status(p)->>'ready')::boolean IS NOT TRUE) THEN RAISE EXCEPTION 'Settings unavailable'; END IF;
 PERFORM welmity_reporting.cancel_job(p,'Cancelled by settings change');
 UPDATE welmity_admin.search_connections SET enabled=on_off,report_daily=daily,retention=days,revision=revision+1,lease=NULL WHERE provider=p;
 IF c.report_daily<>daily THEN PERFORM welmity_reporting.event(person,'report_automation',p,daily::text); END IF;
END $$;
CREATE FUNCTION welmity_reporting.enqueue(p text,k text,f date,t date,url_path text,page_num int,registered jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c welmity_admin.search_connections; sid text:=current_setting('welmity.register_session',true); person uuid;
BEGIN
 SELECT * INTO STRICT c FROM welmity_admin.search_connections WHERE provider=p FOR UPDATE;
 person:=welmity_reporting.authority(sid,'sync',false);
 IF person IS NULL OR NOT c.enabled OR (welmity_reporting.status(p)->>'ready')::boolean IS NOT TRUE
 OR c.next_at>now() OR (c.usage_day=(now() AT TIME ZONE 'UTC')::date AND c.calls>=24)
 OR k NOT IN ('date','query','page','sitemap') AND NOT (p='Google' AND k IN ('country','device','inspection') OR p='Bing' AND k IN ('inbound','crawl'))
 OR k<>'inbound' AND page_num<>0 OR k IN ('inspection','inbound') AND (url_path NOT LIKE '/%' OR NOT registered ? url_path)
 OR k NOT IN ('inspection','inbound') AND url_path<>'' OR t>(now() AT TIME ZONE 'America/Los_Angeles')::date
 OR f<(now() AT TIME ZONE 'America/Los_Angeles')::date+1-c.retention THEN RAISE EXCEPTION 'Report request unavailable'; END IF;
 INSERT INTO welmity_reporting.jobs(provider,actor,session_digest,kind,first_day,last_day,path,part,paths,revision,deadline)
 VALUES(p,person,sid,k,f,t,url_path,page_num,registered,c.revision,now()+interval '25 minutes');
END $$;

-- Only the reporting login may register a grant generation. A change always disarms EMS.
CREATE FUNCTION welmity_reporting.registration(p text,g uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM welmity_admin.search_connections WHERE provider=p FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown provider'; END IF;
 PERFORM welmity_reporting.cancel_job(p,'Authorization changed');
 UPDATE welmity_reporting.control SET generation=g,seen=NULL,outcome=NULL WHERE provider=p;
 UPDATE welmity_admin.search_connections SET enabled=false,report_daily=false,lease=NULL,problem=NULL,revision=revision+1 WHERE provider=p;
 PERFORM welmity_reporting.event(NULL,CASE WHEN g IS NULL THEN 'report_disconnected' ELSE 'report_registered' END,p,'Worker');
 RETURN true;
END $$;

CREATE FUNCTION welmity_reporting.claim(p text,g uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c welmity_admin.search_connections; j welmity_reporting.jobs; ctl welmity_reporting.control;
 utc_day date:=(now() AT TIME ZONE 'UTC')::date; today date:=(now() AT TIME ZONE 'America/Los_Angeles')::date;
 used int; end_day date; ticket uuid; fp text;
BEGIN
 SELECT * INTO STRICT c FROM welmity_admin.search_connections WHERE provider=p FOR UPDATE;
 SELECT * INTO ctl FROM welmity_reporting.control WHERE provider=p AND generation=g;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE welmity_reporting.control SET seen=now() WHERE provider=p;
 IF NOT c.enabled THEN RETURN NULL; END IF;
 used:=CASE WHEN c.usage_day=utc_day THEN c.calls ELSE 0 END;
 SELECT * INTO j FROM welmity_reporting.jobs WHERE provider=p;
 IF FOUND AND j.lease IS NOT NULL THEN
  IF j.until_at>clock_timestamp() THEN RETURN NULL; END IF;
  -- An ambiguous network/commit failure must never lead to immediate re-execution.
  PERFORM welmity_reporting.cancel_job(p,'Worker lease expired; check Worker and retry');
  UPDATE welmity_admin.search_connections SET next_at=greatest(next_at,now()+interval '5 minutes') WHERE provider=p;
  RETURN NULL;
 END IF;
 IF j.provider IS NOT NULL AND (j.deadline<=now() OR j.revision<>c.revision OR j.first_day<today+1-c.retention
 OR (j.actor IS NULL AND NOT c.report_daily) OR (j.actor IS NOT NULL AND welmity_reporting.authority(j.session_digest,'sync',false) IS DISTINCT FROM j.actor)) THEN
  PERFORM welmity_reporting.cancel_job(p,'Request expired or permissions changed; sign in and retry');RETURN NULL;
 END IF;
 IF c.next_at>now() OR used>=24 THEN RETURN NULL; END IF;
 IF j.provider IS NULL THEN
  IF NOT c.report_daily OR ctl.daily_day=utc_day OR (now() AT TIME ZONE 'UTC')::time<time '10:20' THEN RETURN NULL; END IF;
  end_day:=CASE WHEN p='Google' THEN today ELSE utc_day END-1;
  UPDATE welmity_reporting.control SET daily_day=utc_day WHERE provider=p;
  INSERT INTO welmity_reporting.jobs(provider,kind,first_day,last_day,revision,deadline)
  VALUES(p,'date',greatest(end_day-6,today+1-c.retention),end_day,c.revision,now()+interval '25 minutes') RETURNING * INTO j;
 END IF;
 fp:='['||to_json(j.kind)::text||','||CASE WHEN p='Google' AND j.kind IN ('date','query','page','country','device')
  THEN to_json(j.first_day)::text||','||to_json(j.last_day)::text ELSE to_json(j.path)::text||','||j.part::text END||']';
 IF (c.recent->>fp)::numeric>extract(epoch FROM now()-interval '15 minutes')*1000 THEN
  IF j.actor IS NULL AND j.attempts=0 THEN
   DELETE FROM welmity_reporting.jobs WHERE provider=p;
   UPDATE welmity_reporting.control SET daily_day=NULL WHERE provider=p;
  ELSE PERFORM welmity_reporting.cancel_job(p,'Duplicate suppressed; use cached results'); END IF;
  RETURN NULL;
 END IF;
 ticket:=gen_random_uuid();
 UPDATE welmity_reporting.jobs SET lease=ticket,until_at=clock_timestamp()+interval '60 seconds',attempts=attempts+1,fingerprint=fp WHERE provider=p;
 UPDATE welmity_admin.search_connections SET lease=ticket,usage_day=utc_day,calls=used+1,next_at=clock_timestamp()+interval '60 seconds' WHERE provider=p;
 PERFORM welmity_reporting.event(j.actor,'report_start',p,j.kind||CASE WHEN j.actor IS NULL THEN ':daily' ELSE ':manual' END);
 RETURN jsonb_build_object('provider',p,'kind',j.kind,'from',j.first_day,'to',j.last_day,'path',j.path,'part',j.part,'paths',j.paths,'lease',ticket);
END $$;

CREATE FUNCTION welmity_reporting.save_samples(j welmity_reporting.jobs,data jsonb,today date,days int) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE item jsonb; rows_json jsonb; d date; dates date[]:='{}'; pt jsonb;
 bucket text:=CASE WHEN j.path='' THEN '0' ELSE j.path||':'||j.part END;
BEGIN
 IF jsonb_typeof(data) IS DISTINCT FROM 'array' OR jsonb_array_length(data) NOT BETWEEN 1 AND 31 OR octet_length(data::text)>2300000 THEN RAISE EXCEPTION 'Invalid batch'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(data) LOOP
  rows_json:=item->'payload';d:=(item->>'day')::date;
  IF item->>'kind' IS DISTINCT FROM j.kind OR item->>'part' IS DISTINCT FROM bucket OR d IS NULL OR d=ANY(dates)
   OR d NOT BETWEEN today+1-days AND today OR jsonb_typeof(rows_json) IS DISTINCT FROM 'array'
   OR jsonb_array_length(rows_json) NOT BETWEEN 1 AND 500 OR octet_length(rows_json::text)>524288
   OR (CASE WHEN j.kind IN ('sitemap','inspection','inbound') THEN d<>today ELSE d NOT BETWEEN j.first_day AND j.last_day END)
  THEN RAISE EXCEPTION 'Invalid snapshot'; END IF;
  dates:=array_append(dates,d);
  FOR pt IN SELECT value FROM jsonb_array_elements(rows_json) LOOP
   IF jsonb_typeof(pt)<>'object' THEN RAISE EXCEPTION 'Invalid row'; END IF;
   IF j.kind IN ('date','query','page','country','device') THEN
    IF pt->>'kind' IS DISTINCT FROM j.kind OR pt->>'day' IS DISTINCT FROM d::text OR jsonb_typeof(pt->'label') IS DISTINCT FROM 'string'
     OR length(pt->>'label') NOT BETWEEN 1 AND 500 OR (j.kind='page' AND NOT j.paths ? (pt->>'label'))
     OR (j.kind='date' AND (jsonb_array_length(rows_json)<>1 OR pt->>'label'<>d::text))
     OR jsonb_typeof(pt->'clicks') IS DISTINCT FROM 'number' OR jsonb_typeof(pt->'impressions') IS DISTINCT FROM 'number'
     OR pt->>'clicks' !~ '^[0-9]{1,16}$' OR pt->>'impressions' !~ '^[0-9]{1,16}$'
     OR NOT pt ? 'position' OR (pt->'position'<>'null'::jsonb AND (jsonb_typeof(pt->'position')<>'number' OR (pt->>'position')::numeric<=0))
     OR pt-ARRAY['kind','day','label','clicks','impressions','position']<>'{}'::jsonb THEN RAISE EXCEPTION 'Invalid metric'; END IF;
   ELSIF jsonb_array_length(rows_json)>100 OR EXISTS(SELECT FROM jsonb_each(pt) x WHERE jsonb_typeof(x.value)<>'string' OR length(x.value#>>'{}')>300
     OR x.key NOT IN ('path','verdict','coverageState','pageFetchState','robotsTxtState','indexingState','googleCanonical','lastCrawlTime','lastSubmitted','lastDownloaded','errors','warnings','isPending','Url','AnchorText','Status','UrlCount','LastCrawled','Submitted','day','CrawledPages','CrawlErrors','InLinks','InIndex','Code4xx','Code5xx'))
    THEN RAISE EXCEPTION 'Invalid details'; END IF;
  END LOOP;
  INSERT INTO welmity_admin.search_samples(provider,channel,kind,day,part,payload) VALUES(j.provider,'API',j.kind,d,bucket,rows_json)
  ON CONFLICT(provider,channel,kind,day,part) DO UPDATE SET payload=excluded.payload,updated=now();
 END LOOP;
 DELETE FROM welmity_admin.search_samples WHERE provider=j.provider AND day<today+1-days;
 DELETE FROM welmity_admin.search_samples WHERE ctid IN (SELECT tid FROM (SELECT ctid tid,row_number() OVER w n,sum(octet_length(payload::text)) OVER w bytes
 FROM welmity_admin.search_samples WHERE provider=j.provider WINDOW w AS (ORDER BY updated DESC,day DESC,kind,part,channel)) ranked WHERE n>600 OR bytes>8388608);
END $$;

CREATE FUNCTION welmity_reporting.settle(p text,g uuid,ticket uuid,result_code text,delay_seconds int,data jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c welmity_admin.search_connections; j welmity_reporting.jobs; success boolean; retry boolean;
 today date:=(now() AT TIME ZONE 'America/Los_Angeles')::date; msg text; seconds int; hits jsonb;
BEGIN
 SELECT * INTO c FROM welmity_admin.search_connections WHERE provider=p AND enabled AND lease=ticket FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT FROM welmity_reporting.control WHERE provider=p AND generation=g) THEN RETURN false; END IF;
 SELECT * INTO j FROM welmity_reporting.jobs WHERE provider=p AND lease=ticket AND revision=c.revision;
 IF NOT FOUND OR j.until_at<=clock_timestamp() THEN RETURN false; END IF;
 IF j.deadline<=clock_timestamp() OR (j.actor IS NULL AND NOT c.report_daily) OR
 (j.actor IS NOT NULL AND welmity_reporting.authority(j.session_digest,'sync',false) IS DISTINCT FROM j.actor) THEN
  PERFORM welmity_reporting.cancel_job(p,'Request or access expired; sign in and retry');RETURN false;
 END IF;
 IF result_code IN ('ok','partial') THEN
  BEGIN
   PERFORM welmity_reporting.save_samples(j,data,today,c.retention);
  EXCEPTION WHEN data_exception OR check_violation OR raise_exception THEN result_code:='invalid';
  END;
 END IF;
 success:=coalesce(result_code IN ('ok','partial','empty'),false);
 msg:=CASE result_code WHEN 'ok' THEN 'Saved' WHEN 'partial' THEN 'Partial results; narrow the date range'
  WHEN 'empty' THEN 'No matching observations; cache unchanged'
  WHEN 'access' THEN 'Access rejected; check read scope, property and reconnect if revoked'
  WHEN 'configuration' THEN 'Check Worker secrets and reconnect'
  WHEN 'quota' THEN 'Provider throttled; wait until eligible'
  WHEN 'oversize' THEN 'Response too large; narrow the range or import CSV'
  WHEN 'temporary' THEN 'Provider unavailable; check cooldown'
  ELSE 'Invalid response; check report format or use CSV' END;
 seconds:=CASE WHEN success THEN 30 ELSE least(31536000,greatest(delay_seconds,CASE result_code WHEN 'quota' THEN 3600 WHEN 'access' THEN 900 ELSE 300 END)) END;
 retry:=result_code='temporary' AND j.attempts<2 AND c.calls<24 AND now()+make_interval(secs=>seconds)<j.deadline;
 SELECT coalesce(jsonb_object_agg(key,value),'{}'::jsonb) INTO hits FROM jsonb_each(c.recent)
 WHERE value::text::numeric>extract(epoch FROM now()-interval '15 minutes')*1000;
 IF success THEN hits:=hits||jsonb_build_object(j.fingerprint,floor(extract(epoch FROM now())*1000)); END IF;
 UPDATE welmity_admin.search_connections SET lease=NULL,next_at=clock_timestamp()+make_interval(secs=>seconds),
  problem=CASE WHEN NOT success THEN msg END,last_ok=CASE WHEN success THEN now() ELSE last_ok END,recent=hits,
  report_daily=CASE WHEN result_code IN ('access','configuration') THEN false ELSE report_daily END,
  revision=revision+CASE WHEN result_code IN ('access','configuration') THEN 1 ELSE 0 END WHERE provider=p;
 UPDATE welmity_reporting.control SET outcome=j.kind||CASE WHEN j.actor IS NULL THEN ' · daily · ' ELSE ' · manual · ' END||msg WHERE provider=p;
 IF retry THEN UPDATE welmity_reporting.jobs SET lease=NULL,until_at=NULL WHERE provider=p;
 ELSE DELETE FROM welmity_reporting.jobs WHERE provider=p; END IF;
 PERFORM welmity_reporting.event(j.actor,CASE WHEN success THEN 'report_synced' ELSE 'report_failed' END,p,
  j.kind||CASE WHEN j.actor IS NULL THEN ':daily' ELSE ':manual' END||CASE WHEN retry THEN ':retry' ELSE '' END);
 RETURN true;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA welmity_reporting FROM PUBLIC,anon,authenticated,service_role,welmity_admin_runtime,welmity_search_worker;
GRANT EXECUTE ON FUNCTION welmity_reporting.status(text),welmity_reporting.settings(text,boolean,boolean,int,int),
 welmity_reporting.enqueue(text,text,date,date,text,int,jsonb) TO welmity_admin_runtime;
GRANT EXECUTE ON FUNCTION welmity_reporting.registration(text,uuid),welmity_reporting.claim(text,uuid),
 welmity_reporting.settle(text,uuid,uuid,text,int,jsonb) TO welmity_search_worker;
-- EMS settings now flow through the checked routine; SELECT FOR UPDATE requires UPDATE on a column.
REVOKE UPDATE ON welmity_admin.search_connections FROM welmity_admin_runtime;
GRANT UPDATE(retention) ON welmity_admin.search_connections TO welmity_admin_runtime;
DO $$ DECLARE w name:='welmity_search_worker'; BEGIN
 IF has_schema_privilege(w,'welmity_admin','USAGE') OR has_schema_privilege(w,'welmity_reporting','CREATE')
 OR has_schema_privilege(w,'public','CREATE') OR pg_has_role('welmity_admin_runtime',w,'MEMBER')
 OR EXISTS(SELECT FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=w))
 OR EXISTS(SELECT FROM pg_class t JOIN pg_namespace n ON n.oid=t.relnamespace
  WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND t.relkind IN ('r','p','m','v','f')
  AND has_schema_privilege(w,n.oid,'USAGE') AND (has_any_column_privilege(w,t.oid,'SELECT,INSERT,UPDATE,REFERENCES') OR has_table_privilege(w,t.oid,'DELETE,TRUNCATE,TRIGGER')))
 OR EXISTS(SELECT FROM pg_proc f JOIN pg_namespace n ON n.oid=f.pronamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema','welmity_reporting')
  AND f.prosecdef AND has_schema_privilege(w,n.oid,'USAGE') AND has_function_privilege(w,f.oid,'EXECUTE'))
 THEN RAISE EXCEPTION 'Unexpected inherited Worker privileges; stop without enabling login'; END IF;
END $$;
COMMIT;