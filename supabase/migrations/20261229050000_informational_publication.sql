-- M02.14E.2 / 178. Apply only after the compatible production reader is live.
BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN
 PERFORM pg_advisory_xact_lock(784392635);
 IF current_user<>'postgres' OR session_user NOT IN ('postgres','cli_login_postgres') OR current_database()<>'postgres'
 OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>177
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261229040000'
 OR (SELECT count(*) FROM pg_class WHERE oid IN ('welmity_admin.clinical_register'::regclass,'welmity_admin.clinical_history'::regclass,'welmity_admin.search_paths'::regclass) AND relrowsecurity AND relowner='postgres'::regrole)<>3
 OR NOT EXISTS(SELECT FROM pg_roles WHERE rolname='welmity_admin_runtime' AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole)
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='welmity_admin.clinical_register'::regclass AND tgname='clinical_event' AND tgenabled='O')
 THEN RAISE EXCEPTION 'Expected WELMITY production at 177'; END IF;
END $$;
LOCK TABLE public.welmity_care_guides IN SHARE MODE;
LOCK TABLE welmity_admin.clinical_register IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
 IF (SELECT count(*) FROM welmity_admin.clinical_register)<>113
 OR (SELECT count(*) FROM welmity_admin.clinical_register WHERE version=4 AND data->>'status'='Under Review'
    AND data->>'source' ~ '^[a-f0-9]{64}$' AND NOT data ?| ARRAY['managed','document','approved','information'])<>113
 OR (SELECT count(*) FROM welmity_admin.clinical_history)<>452
 OR EXISTS(SELECT FROM welmity_admin.clinical_history WHERE operation NOT IN ('bulk-assign','bulk-prepare','bulk-submit','bulk-start'))
 OR (SELECT count(*) FROM public.welmity_care_guides g JOIN welmity_admin.clinical_register r ON r.path='/treatments/'||g.slug WHERE g.published)<>12
 THEN RAISE EXCEPTION 'Publication inventory changed; inspect before release'; END IF;
END $$;

-- Return only a source pointer for originals. No access to private review fields.
CREATE OR REPLACE VIEW public.welmity_clinical WITH(security_barrier=true) AS
 SELECT path, CASE WHEN data->>'status'='Published' AND data->>'source' ~ '^[a-f0-9]{64}$' THEN
  CASE WHEN data->>'information'='original' THEN jsonb_build_object('information','original','source',data->>'source')
  WHEN data->>'information'='edited' AND path NOT IN ('/specialities/emergency-medicine','/specialities/critical-care-medicine')
  THEN jsonb_build_object('information','edited','source',data->>'source','title',data#>>'{copy,title}','summary',data#>>'{copy,summary}','body',data#>>'{copy,body}')
  WHEN NOT data ? 'information' AND data->>'approved'=data->>'revision' AND data->>'revision' ~ '^[a-f0-9]{64}$'
   AND data->>'reviewer'=data->>'signedBy' AND data->>'verifiedFor'=data->>'revision'
   AND (data->>'expires')::date>(statement_timestamp() AT TIME ZONE 'UTC')::date
  THEN jsonb_build_object('title',data#>>'{copy,title}','summary',data#>>'{copy,summary}','body',data#>>'{copy,body}',
   'sources',data#>>'{copy,sources}','scope',data#>>'{copy,scope}','disclosure',data#>>'{copy,disclosure}',
   'author',data#>>'{credit,author}','reviewer',data#>>'{credit,reviewer}','qualification',data#>>'{credit,qualification}',
   'speciality',data#>>'{credit,speciality}','reviewedOn',data->>'reviewedOn','expires',data->>'expires',
   'publishedOn',data->>'publishedOn','revision',data->>'revision','source',data->>'source') END END AS edition
 FROM welmity_admin.clinical_register WHERE data->>'managed'='true';

-- Preserve all pending review work and snapshots; no new grants, staff attribution or medical claims.
UPDATE welmity_admin.clinical_register SET version=version+1,
 data=data||jsonb_build_object('managed',true,'status','Published','information','original');
INSERT INTO welmity_admin.clinical_register(path,version,data)
 SELECT '/specialities/'||slug,1,jsonb_build_object('status','Published','managed',true,'information','original',
 'source',src,'revision',rev,'category',category,'author','','reviewer','',
 'credit',jsonb_build_object('author','','reviewer','','speciality','','qualification',''),
 'copy',jsonb_build_object('title',title,'summary',areas,'body',areas,'scope','','disclosure','','sources',''))
 FROM (VALUES
 ('critical-care-medicine','Critical Care Medicine','intensive care, ICU','Transplant & advanced care',
 '9a03e997a1b79832cf8ea4c606bee5cb4e30c00dae2f972d64d89b201c2c1c0e','768abbe28778a1ca0afd3d36bbdab3abfe9396d7b39c36c85d1f244aa00bed06'),
 ('emergency-medicine','Emergency Medicine','urgent care, emergency department','Diagnostics & support',
 'd41feed30bf8e89f7a4b8a780fe84795d3ff26e44fd39b1e7b257f10418165fb','d054638834c155a15a9314ed4953623a209c8a4f162af9b912b220de96f11347')
 ) AS guides(slug,title,areas,category,src,rev);
WITH history AS (
 INSERT INTO welmity_admin.clinical_history(path,version,operation,note,snapshot)
 SELECT path,version,'inform','Owner-authorized M02.14E.2 release of existing public information; no clinical endorsement',data
 FROM welmity_admin.clinical_register RETURNING path
) INSERT INTO welmity_admin.audit(actor_id,action,module,target)
 SELECT NULL,'clinical_inform','clinical-editorial',path FROM history;
COMMIT;