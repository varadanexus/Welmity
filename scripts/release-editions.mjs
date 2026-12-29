// Offline preparation for the one-time Owner release, using only public production reads.
// Node 24: load the server TS data modules without invoking Next or writing generated code.
import {registerHooks} from 'node:module';
import {existsSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {sources} from './search-sources.mjs';
import {templates} from './clinical-templates.mjs';
import {publicDatabase,releasedLocales} from '../src/lib/server/search-config.mjs';
if(process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'')!==publicDatabase)throw Error('Wrong public source');
Object.assign(process.env,{WELMITY_USE_REMOTE_CMS:'true',WELMITY_USE_REMOTE_CATALOG:'true',WELMITY_SEARCH_SOURCES:JSON.stringify(sources),WELMITY_CLINICAL_TEMPLATES:JSON.stringify(templates)});
registerHooks({resolve(spec,ctx,next){
 if(spec==='server-only')return {shortCircuit:true,url:'data:text/javascript,export {}'};
 if(spec.startsWith('.')&&ctx.parentURL?.startsWith(new URL('../src/',import.meta.url).href)){
  if(spec.endsWith('.json'))return {...next(spec,ctx),importAttributes:{type:'json'}};
  if(existsSync(fileURLToPath(new URL(spec+'.ts',ctx.parentURL))))spec+='.ts';
 }
 return next(spec,ctx);
}});
const {englishEntities}=await import('../src/lib/server/search-entities.ts');
const {readPublishedCms}=await import('../src/lib/cms-server.ts');
const {translationSource,draftFor,fingerprint,validWords}=await import('../src/lib/server/translation-source.ts');
const {missingFields}=await import('../src/lib/translation.ts');
const cms=await readPublishedCms();if(!cms)throw Error('No public CMS');
const bases=await englishEntities(cms);if(bases.length!==130)throw Error('English release changed');
const inventory=bases.map(e=>translationSource(e,cms));
const missing=new Map();
const records=[];
for(const lang of releasedLocales){
 let ready=0;
 for(const s of inventory){
  if(!s)throw Error('Unknown source');
  const copy=draftFor(s,lang),complete=validWords(s,copy,true);
  if(!complete){
   for(const k of missingFields(s.original,copy))missing.set(s.original[k].slice(0,100),k);
  }else ready++;
  const digest=fingerprint(s,lang,copy);
  records.push({lang,path:s.path,complete,source:s.source,clinical:s.clinical,digest,copy});
 }
 console.log(lang,ready,'complete sources');
}
console.log('Missing source fields:',missing.size,[...missing].slice(0,36));
if(process.argv[2]){
 if(records.length!==1170||records.some(r=>!r.complete))throw Error('Incomplete edition inventory');
 // Factor exact shared fields per language to keep the SQL request bounded.
 const chunks=releasedLocales.flatMap(lang=>['','specialities','knowledge','treatments'].map(guide=>{
  const items=records.filter(r=>r.lang===lang&&(r.clinical?r.path.split('/')[1]:'')===guide);
  const shared=Object.fromEntries(Object.entries(items[0].copy).filter(([k,v])=>items.every(r=>r.copy[k]===v)));
  return {lang,shared,items:items.map(({path,source,clinical,digest,copy})=>({path,source,clinical,digest,copy:Object.fromEntries(Object.entries(copy).filter(([k])=>!Object.hasOwn(shared,k)))}))};
 }));
 const payload=JSON.stringify(chunks);if(payload.includes('$editions$'))throw Error('Reserved SQL delimiter');
 writeFileSync(process.argv[2],`BEGIN;
SET LOCAL search_path=pg_catalog,pg_temp;
SET LOCAL lock_timeout='5s';
LOCK TABLE welmity_admin.translation_languages,welmity_admin.clinical_register IN SHARE MODE;
LOCK TABLE welmity_admin.translations IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres' OR session_user<>'postgres' OR inet_server_port() IS DISTINCT FROM 5432 OR pg_is_in_recovery()
 OR inet_server_addr() IS DISTINCT FROM '2a05:d01c:1b7:9300:35d0:2822:dfad:4b3a'::inet
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7709920285411005668'
 OR (SELECT max(version) FROM supabase_migrations.schema_migrations) IS DISTINCT FROM '20261229060000'
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>179
 OR (SELECT count(*) FROM welmity_admin.translation_languages WHERE enabled AND version=2)<>9
 OR (SELECT count(*) FROM welmity_admin.translations)<>135
 OR (SELECT count(*) FROM welmity_admin.translations WHERE version=1 AND data->>'status'='Draft')<>135
 OR (SELECT count(*) FROM public.welmity_clinical WHERE edition->>'information'='original')<>115
 THEN RAISE EXCEPTION 'Unexpected release state'; END IF;
END $$;
CREATE TEMP TABLE editions ON COMMIT DROP AS
 SELECT l.lang,i.path,i.source,i.clinical,i.digest,l.shared||i.copy AS copy
 FROM jsonb_to_recordset($editions$${payload}$editions$::jsonb) AS l(lang text,shared jsonb,items jsonb)
 CROSS JOIN LATERAL jsonb_to_recordset(l.items) AS i(path text,source text,clinical text,digest text,copy jsonb);
DO $$ BEGIN
 IF (SELECT count(*) FROM editions)<>1170 OR EXISTS(SELECT FROM welmity_admin.translations t LEFT JOIN editions e USING(lang,path) WHERE e.path IS NULL OR EXISTS(
 SELECT FROM jsonb_each_text(t.data->'copy') f WHERE e.copy ? f.key AND f.value<>'' AND f.value<>e.copy->>f.key AND f.key NOT IN ('urgent','disclaimer')))
 THEN RAISE EXCEPTION 'Conflicting saved fields; reconcile before release'; END IF;
END $$;
WITH ready AS (
 SELECT e.lang,e.path,coalesce(t.version,0)+1 AS version,coalesce(t.data,'{}'::jsonb)||jsonb_build_object(
 'translator',coalesce(t.data->>'translator',''),'reviewer',coalesce(t.data->>'reviewer',''),'status','Published','source',e.source,'clinical',e.clinical,
 'digest',e.digest,'ownerPublication',e.digest,'dictionary',e.digest,'copy',(SELECT jsonb_object_agg(f.key,CASE WHEN t.data->'copy'->>f.key=f.value THEN t.data->'copy'->>f.key ELSE f.value END) FROM jsonb_each_text(e.copy) f)) AS data
 FROM editions e LEFT JOIN welmity_admin.translations t USING(lang,path)
), saved AS (
 INSERT INTO welmity_admin.translations(lang,path,version,data) SELECT lang,path,version,data FROM ready ORDER BY lang,path
 ON CONFLICT(lang,path) DO UPDATE SET version=excluded.version,data=excluded.data RETURNING lang,path,version,data
), logged AS (
 INSERT INTO welmity_admin.translation_history(lang,path,version,operation,snapshot) SELECT lang,path,version,'owner_release',data FROM saved RETURNING lang,path
) INSERT INTO welmity_admin.audit(actor_id,action,module,target) SELECT NULL,'translation_owner_release','translations',lang||path FROM logged;
DO $$ BEGIN IF (SELECT count(*) FROM public.welmity_translations)<>1170 THEN RAISE EXCEPTION 'Incomplete publication'; END IF; END $$;
COMMIT;`,{flag:'wx',mode:0o600});
}