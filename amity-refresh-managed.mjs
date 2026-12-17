import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const digest=b=>createHash('sha256').update(b).digest('hex');
const MAX=35_000_000;
export function readIndex(file){
 const stat=fs.statSync(file);if(!stat.isFile()||stat.size>MAX)throw Error('Index exceeds size limit or is not a file');
 const bytes=fs.readFileSync(file);const x=JSON.parse(bytes);if(x.schema!==1||!x.terms||typeof x.terms!=='object'||Array.isArray(x.terms)||!x.sources||!x.counts)throw Error('Invalid index schema');
 const counts={disease:0,medication:0,ambiguous:0};for(const v of Object.values(x.terms)){if(!Array.isArray(v)||!Object.hasOwn(counts,v[0])||typeof v[1]!=='string'||typeof v[2]!=='string')throw Error('Invalid terminology entry');counts[v[0]]++;}
 for(const k of Object.keys(counts))if(counts[k]!== (x.counts[k]??0))throw Error('Index count mismatch: '+k);
 if(counts.disease<5000)throw Error('Insufficient disease coverage');return {x,bytes,hash:digest(bytes)};
}
export function assess(previous,next){
 for(const k of ['doid','mondo']){const s=next.sources[k];if(!s||!Number.isInteger(s.concepts)||s.concepts<(k==='doid'?5000:10000)||!/^[a-f0-9]{64}$/.test(s.sha256??''))throw Error('Invalid '+k+' release');}
 if(next.sources.wikidata?.status!=='completed bounded import'||next.sources.wikidata?.limit!==1000||!(next.sources.wikidata?.entities>0))throw Error('Wikidata refresh incomplete');
 if(next.sources.rxnorm?.status!=='imported')throw Error('RxNorm refresh incomplete');
 if((next.sources.wikidata.entities??0)<(previous.sources.wikidata?.entities??0))throw Error('Wikidata entity coverage decreased; review manually');
 for(const k of ['disease','medication'])if((next.counts[k]??0)<0.95*(previous.counts[k]??0))throw Error(k+' term coverage decreased by more than 5%');
 const sorted=o=>Object.keys(o).sort().map(k=>[k,o[k]]);
 const content=x=>digest(JSON.stringify([sorted(x.terms),sorted(x.sources)]));
 return content(previous)===content(next)?'unchanged':'updated';
}
function atomic(file,bytes){const tmp=file+'.'+randomUUID()+'.tmp';try{fs.writeFileSync(tmp,bytes,{flag:'wx'});fs.renameSync(tmp,file);}finally{fs.rmSync(tmp,{force:true});}}
function history(root,status,detail){const f=path.join(root,'.amity-medical-history.json');let rows=[];try{if(fs.statSync(f).size<100000){const v=JSON.parse(fs.readFileSync(f,'utf8'));if(Array.isArray(v))rows=v;}}catch{}rows.push({at:new Date().toISOString(),status,detail:String(detail).slice(0,300)});atomic(f,JSON.stringify(rows.slice(-50)));}
export function run(root,{mode='refresh',runner=spawnSync}={}){
 root=path.resolve(root);if(JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).name!=='welmity')throw Error('Not the WELMITY project');
 const file=path.join(root,'public/amity-medical/index.json'),privateDir=path.join(root,'.amity-maintenance'),lock=path.join(privateDir,'refresh.lock'),backups=path.join(privateDir,'backups');
 fs.mkdirSync(privateDir,{recursive:true});try{fs.mkdirSync(lock);}catch(e){if(e.code==='EEXIST')throw Error('Refresh lock exists; check for running refresh before clearing it manually');throw e;}
 let stage;try{
 const old=readIndex(file);fs.mkdirSync(backups,{recursive:true});
 if(mode==='rollback'){
  const names=fs.readdirSync(backups).filter(n=>/^\d{13}-[a-f0-9-]+\.json$/.test(n)).sort().reverse();if(!names.length)throw Error('No managed backup available');
  const restore=readIndex(path.join(backups,names[0]));if(readIndex(file).hash!==old.hash)throw Error('Index changed concurrently');
  fs.writeFileSync(path.join(backups,Date.now()+'-'+randomUUID()+'.json'),old.bytes,{flag:'wx'});atomic(file,restore.bytes);history(root,'rollback','Restored latest managed backup');return 'rollback';
 }
 stage=fs.mkdtempSync(path.join(privateDir,'stage-'));for(const name of ['refresh-amity-medical.mjs','amity-medical-index.mjs','amity-medical-refresh-safety.mjs','amity-wiki-labels.mjs'])fs.copyFileSync(path.join(root,name),path.join(stage,name));
 fs.mkdirSync(path.join(stage,'src/lib'),{recursive:true});fs.writeFileSync(path.join(stage,'src/lib/amity-knowledge.ts'),'// Staged importer marker only.\n');fs.mkdirSync(path.join(stage,'public/amity-medical'),{recursive:true});fs.writeFileSync(path.join(stage,'public/amity-medical/index.json'),old.bytes);
 // Do not inherit application/API credentials. Keep OS runtime, proxy and certificate settings only.
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(PATH|SystemRoot|WINDIR|TEMP|TMP|HOME|USERPROFILE|APPDATA|LOCALAPPDATA|HTTPS?_PROXY|NO_PROXY|NODE_EXTRA_CA_CERTS|SSL_CERT_FILE|SSL_CERT_DIR)$/i.test(k)));
 const result=runner(process.execPath,[path.join(stage,'refresh-amity-medical.mjs'),'--wiki-limit=1000'],{cwd:stage,env,stdio:'inherit',timeout:90*60*1000,windowsHide:true});if(result.error||result.status!==0)throw Error('Staged importer failed or timed out');
 const next=readIndex(path.join(stage,'public/amity-medical/index.json'));const status=assess(old.x,next.x);if(readIndex(file).hash!==old.hash)throw Error('Active index changed during refresh; refusing to overwrite');
 if(status==='updated'){fs.writeFileSync(path.join(backups,Date.now()+'-'+randomUUID()+'.json'),old.bytes,{flag:'wx'});atomic(file,next.bytes);}
 history(root,status,status==='updated'?'Validated index published: '+JSON.stringify(next.x.counts):'No terminology or source metadata changes; active index retained');
 const names=fs.readdirSync(backups).filter(n=>/^\d{13}-[a-f0-9-]+\.json$/.test(n)).sort().reverse();for(const name of names.slice(5))fs.rmSync(path.join(backups,name),{force:true});return status;
 }catch(e){try{history(root,'failed',e.message);}catch{}throw e;}finally{if(stage)fs.rmSync(stage,{recursive:true,force:true});fs.rmdirSync(lock);}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))try{const args=process.argv.slice(2);if(args.some(a=>a!=='--rollback')||args.length>1)throw Error('Use no arguments for refresh or --rollback');console.log('PASS: managed medical refresh '+run(path.dirname(fileURLToPath(import.meta.url)),{mode:args.includes('--rollback')?'rollback':'refresh'}));}catch(e){console.error('STOP: '+e.message);process.exitCode=1;}
