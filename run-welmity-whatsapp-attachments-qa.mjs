import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8').replace(/\r\n/g,'\n');
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|pathext|systemroot|windir|comspec|temp|tmp|home|userprofile)$/i.test(k)));
const host=process.platform==='win32'?'npipe:////./pipe/docker_engine':'unix:///var/run/docker.sock';
const container='supabase_db_welmity-g11-local';
const docker=(args,options={})=>spawnSync('docker',['--host',host,...args],{encoding:'utf8',env,timeout:15000,...options});
const port=docker(['port',container,'5432/tcp']);
if(port.status!==0||!port.stdout?.split(/\r?\n/).some(line=>line.endsWith(':55322')))throw Error('Expected local Docker QA container at port 55322');
const psql=(input,args=[])=>docker(['exec','-i',container,'psql','-X','-U','supabase_admin','-d','welmity_whatsapp_qa','-v','ON_ERROR_STOP=1',...args],{input,timeout:180000,maxBuffer:4*1024*1024});

const inbound=read('scripts/test-whatsapp-attachments-qa.sql');
const outbound=read('scripts/test-whatsapp-outbound-media-qa.sql');
const boundary=/^rollback;[ \t]*\n\\echo [^\n]*\s*$/m;
const migration='20261220140000_welmity_whatsapp_outbound_media.sql';
if(!boundary.test(inbound))throw Error('Missing inbound transaction boundary');
const included=new Set();
function expand(source){
 const sql=source.replace(/^\\ir \.\.\/supabase\/migrations\/([0-9]{14}_welmity_whatsapp_[a-z_]+\.sql)[ \t]*$/gm,(_,name)=>{
  if(included.has(name))throw Error('Duplicate QA migration: '+name);
  included.add(name);
  return read('supabase/migrations/'+name);
 });
 if(/^\\ir\b/m.test(sql))throw Error('Unresolved QA include');
 return sql;
}
const inboundSql=expand(inbound.replace(boundary,''));
const outboundSql=expand(outbound);
const controlsSql=process.argv.includes('--operations')?expand(read('scripts/test-whatsapp-operations-control-qa.sql')):'';
if(!included.has(migration))throw Error('Missing L11A migration in QA');

// Compare durable schema metadata and WhatsApp/fixture data across fresh psql
// sessions. A reported ROLLBACK alone does not prove nothing persisted.
const snapshotSql=`
do $$ begin
 if current_database()<>'welmity_whatsapp_qa' or inet_server_addr() is not null
 then raise exception 'Local QA database over Docker socket required'; end if;
end $$;
select jsonb_build_object(
 'relations',(select jsonb_agg(to_jsonb(c) order by c.oid) from pg_class c where relnamespace='welmity_admin'::regnamespace),
 'columns',(select jsonb_agg(to_jsonb(a) order by a.attrelid,a.attnum) from pg_attribute a join pg_class c on c.oid=a.attrelid where c.relnamespace='welmity_admin'::regnamespace and a.attnum>0),
 'functions',(select jsonb_agg(to_jsonb(p) order by p.oid) from pg_proc p where pronamespace='welmity_admin'::regnamespace),
 'constraints',(select jsonb_agg(to_jsonb(c) order by c.oid) from pg_constraint c where connamespace='welmity_admin'::regnamespace),
 'policies',(select jsonb_agg(to_jsonb(p) order by p.oid) from pg_policy p join pg_class c on c.oid=p.polrelid where c.relnamespace='welmity_admin'::regnamespace),
 'triggers',(select jsonb_agg(to_jsonb(t) order by t.oid) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='welmity_admin'::regnamespace)
 )::text;
select format('select %L, md5(coalesce(string_agg(row::text, %L order by row::text), %L)) from %I.%I row;', tablename, ',', '', schemaname, tablename)
 from pg_tables where schemaname='welmity_admin' and (tablename like 'whatsapp_%' or tablename in ('users','roles')) order by tablename
\u005cgexec
`;
function snapshot(){
 const result=psql(snapshotSql,['-qAt']);
 if(result.status!==0||result.error||!result.stdout?.trim())throw Error('Could not verify local QA database state');
 return result.stdout;
}
const before=snapshot();
const result=psql(`${inboundSql}\ndo $$ begin raise notice 'ATTACHMENT_QA: inbound complete'; end $$;\n${outboundSql}
do $$ begin
 if to_regprocedure('welmity_admin.whatsapp_outbound_pull(uuid,text,text)') is null
 then raise exception 'L11A migration not installed inside QA transaction'; end if;
 raise notice 'ATTACHMENT_QA: outbound complete';
end $$;
${controlsSql}
rollback;
`);
const after=snapshot();
const log=(result.stderr??'').replace(/\r\n/g,'\n').trim();
if(log)console.log(log);
if(before!==after)throw Error('Local attachment QA rollback verification failed');
if(result.status!==0||result.error||!/\bROLLBACK\s*$/.test(result.stdout??''))throw Error('Local attachment SQL QA failed or did not reach rollback');

const events=log.split('\n').filter(line=>/^NOTICE:  (?:PASS: |ATTACHMENT_QA: )/.test(line));
const inboundEnd=events.indexOf('NOTICE:  ATTACHMENT_QA: inbound complete');
const outboundEnd=events.indexOf('NOTICE:  ATTACHMENT_QA: outbound complete');
const inboundPasses=events.slice(0,inboundEnd);
const outboundPasses=events.slice(inboundEnd+1,outboundEnd);
const passes=(lines,count)=>lines.length===count&&new Set(lines).size===count&&lines.every(line=>line.startsWith('NOTICE:  PASS: '));
if(inboundEnd<0||outboundEnd!==events.length-1||!passes(inboundPasses,25)||!passes(outboundPasses,35)){
 throw Error(`Incomplete attachment QA: inbound ${inboundPasses.length}/25, outbound ${outboundPasses.length}/35 (suite markers and unique assertions required)`);
}
console.log(`Inbound attachment QA: ${inboundPasses.length}/25 passed.`);
console.log(`Outbound attachment QA: ${outboundPasses.length}/35 passed (L11A migration included).`);
console.log(`Combined attachment QA: ${inboundPasses.length+outboundPasses.length}/60 passed.`);
console.log('Rollback verified against pre-run schema and fixture data in a fresh local Docker session.');
if(controlsSql){
 const checks=log.split('\n').filter(line=>line.startsWith('NOTICE:  OPERATIONS_QA: '));
 if(checks.length!==12||new Set(checks).size!==12)throw Error('Incomplete Operations Control SQL QA');
 console.log('Operations Control SQL QA: 12/12 passed.');
}
