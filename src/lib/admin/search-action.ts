import 'server-only';
import {randomUUID} from 'node:crypto';
import {deliveryOutcome,stamp} from './search-model';
import {dashboardPart,executive,publicRegister} from './search-pulse';
import type {PoolClient} from 'pg';
import {modules,searchActions} from './modules';
import {allowedPage} from './page-policy';
import {locales,localizedPath} from '../locales';
import {origin,publicPaths,releasedLocales,privateRoots} from '../server/search-config.mjs';
import {aliasSource} from '../server/search-overrides';
import {englishEntities} from '../server/search-entities';
import {resolveSearch} from '../server/search-policy';
import {inspectSearch,graphDetail} from './search-inspection';
import {research} from './search-research';
import {keywordFields,pageFields,regionalFields,redirectFields,settingsFields,parseKeywords,type SearchBoard,type Fields,type Saved,type Ledger} from './search-model';

import type {Actor} from './intelligence';
type Body=Record<string,unknown>;
const object=(v:unknown):v is Body=>!!v&&typeof v==='object'&&!Array.isArray(v);
const columns=new Map([['keywords',keywordFields],['pages',pageFields],['international',regionalFields],['redirects',redirectFields],['settings',settingsFields]]);
export async function searchAction(c:PoolClient,a:Actor,b:Body,fail:(n:number,s:string)=>never,log:(op:string,key:string)=>Promise<void>,deliveryAuthorized:boolean){
 const enabled=()=>deliveryAuthorized;
 const page=String(b.page),section=page.slice(7),op=String(b.op),lang=String(b.lang??'ar');
 const has=(p:string)=>a.is_owner||a.permissions.includes(p);
 const access=(workspace:string,id:string)=>allowedPage(a,workspace+'/'+id)&&has(id+'.read');
 if(typeof b.page!=='string'||typeof b.op!=='string'||!page.startsWith('search-')||!modules.some(m=>m[0]===page)||!access('search',page))return fail(403,'Search page unavailable.');
 if(!Object.hasOwn(locales,lang)||lang==='en')return fail(400,'Select a translation language.');
 if(section==='performance')return fail(400,'Use the performance handler.');
 const rights=searchActions.filter(k=>k.startsWith(page+'.')&&has(k)).map(k=>k.split('.')[1]).filter(k=>!['bulk','import'].includes(k)||has(page+'.write'));
 if(!['list','history'].includes(op)&&!rights.includes(op))return fail(403,'Action unavailable.');
 const installation=(await c.query("select to_regclass('welmity_admin.search_records') is not null installed,to_regclass('welmity_admin.search_connections') connections")).rows[0];
 if(!installation.installed)return fail(503,'Search workspace requires migration 175. No changes made.');
 if(['backlinks','competitors'].includes(section)){
  if(!installation.connections)return fail(503,'Migration 176 required.');
  return research(c,a,b,fail,log,rights);
 }
 const fields=columns.get(section);
 if(op==='history'&&fields&&typeof b.id==='string')return {rows:(await c.query('select id,version,data,changed from welmity_admin.search_versions where section=$1 and id=$2 order by version desc limit 30',[section,b.id])).rows};
 if(op==='list'||op==='inspect'){
  const links:Fields={};
  for(const [id,title] of modules)if((id.startsWith('search-')||['translations','clinical-editorial'].includes(id))&&access(id.startsWith('search-')?'search':'website',id))links[id]=title;
  const policy:Fields={'Search build':process.env.WELMITY_SEARCH_BUILD??'Not activated',Origin:origin,'Released languages':releasedLocales.join(', ')||'English only','IndexNow runtime':enabled()?'Configured':'Disabled / prerequisites absent'};
  if(['settings','indexing'].includes(section))Object.assign(policy,{'Protected roots':privateRoots.join(', '),'Google HTML token':process.env.WELMITY_GOOGLE_VERIFICATION?'Present':'Not set','Bing HTML token':process.env.WELMITY_BING_VERIFICATION?'Present':'Not set','Provider accounts':'Owner confirmed in release guide · not live checked','Canonical policy':'Self only · HTTPS www','Remote CMS':process.env.WELMITY_USE_REMOTE_CMS==='true'?'Enabled':'Local'});
  const board:SearchBoard={rights,links,policy,rows:[],issues:[],records:[],metrics:{},editions:[],languages:{},paths:publicPaths.slice(),inspected:op==='inspect',opportunities:[]};
  if(section==='schema'&&b.slice==='graph'){
   if(typeof b.path!=='string'||b.path.length>243||!/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/.test(b.path))return fail(400,'Choose a valid source path.');
   return await graphDetail(b.path)??fail(404,'No current public graph. Refresh the register.');
  }
  if(fields)board.records=(await c.query<Saved>(`select id,version,data,changed from welmity_admin.search_records where section=$1 and ($1<>'international' or id=$2 or starts_with(id,$2||'/')) order by changed desc`,[section,'/'+lang])).rows;
  if(['overview','settings','indexing'].includes(section)){
   const ledger:Ledger=(await c.query('select welmity_admin.search_snapshot() as ledger')).rows[0].ledger;
   board.metrics.IndexNow=!ledger.enabled?'Suspended':!enabled()?'Runtime blocked':'Active';
   Object.assign(board.metrics,{Queue:ledger.failures>=5?'Retry paused':ledger.busy?'Processing':ledger.failures?(Date.parse(ledger.due)>Date.now()?'Cooling down':'Retry due'):ledger.pending?'Awaiting comparison':'Idle',Failures:String(ledger.failures),'Registered paths':String(ledger.registered),Acknowledged:String(ledger.acknowledged)});
   const last=ledger.history.find(h=>h.outcome>=100&&h.outcome!==204);
   const recovery=new Date();recovery.setUTCHours(Math.floor(recovery.getUTCHours()/6)*6,17,0,0);if(+recovery<=Date.now())recovery.setUTCHours(recovery.getUTCHours()+6);
   Object.assign(policy,{'Database delivery':ledger.enabled?'Enabled':'Disabled','Dispatch':'Direct · canonical release checked on wake','Recovery schedule':'Every six hours · :17 UTC','Next scheduled recovery':stamp(recovery.toISOString()),'Last successful delivery':stamp(ledger.lastSuccess),'Last delivery result':deliveryOutcome(ledger.outcome),'Last provider response (50 batches)':last?`${deliveryOutcome(last.outcome)} · ${stamp(last.occurred)} · ${last.paths?.length??'Unknown'} URLs`:'None recorded','Acknowledged fingerprints':String(ledger.acknowledged)});
   board.metrics.Pending=String(ledger.pending);
   if(section==='indexing')board.ledger=ledger;
  }
  if(section==='overview'&&(b.slice==='home'||b.slice==='summary')){
   await dashboardPart(c,board,'Publication register',()=>publicRegister(c,board));
   await dashboardPart(c,board,'Reporting and research',()=>executive(c,board));
   if(board.issues.length===2)return fail(503,'Dashboard sources unavailable.');
   return board;
  }
  if(section==='keywords')board.paths=(await englishEntities()).map(e=>e.path);
  else if(section!=='settings'&&(section!=='technical'||op==='inspect'))await inspectSearch(c,board,section,lang,!!links.translations,b);
  if(['content','international'].includes(section)&&links['search-keywords'])board.opportunities=(await c.query("select data from welmity_admin.search_records where section='keywords' and data->>'status'='Active' and ($1::text='' or data->>'language'=$1)",[section==='international'?lang:''])).rows.map(r=>r.data);
  if(['keywords','content'].includes(section)&&links['search-competitors']){
   const suggestions=await c.query(`select data->>'name' competitor,coalesce(data->>'landing','') landing,data->>'keyword' keyword,data->>'source' attribution,data->>'observed' observed,coalesce(nullif(data->>'action',''),data->>'differentiation') opportunity from welmity_admin.search_records where section='competitors' and data->>'status' in ('Open','In progress') order by changed desc limit 50`);
   board.opportunities.push(...suggestions.rows.map(r=>({...r,keyword:r.keyword||r.competitor})));
  }
  if(op==='inspect')await log('search_inspect','source');
  return board;
 }
 if(section==='indexing'&&['retry','suspend'].includes(op)){
  if(b.confirm!==true||op==='retry'&&!enabled())return fail(409,'Confirm the action. Retry requires active production delivery.');
  if(!(await c.query('select welmity_admin.search_control($1) ok',[op])).rows[0].ok)return fail(409,'Delivery disabled, leased, not due or no failed batch.');
  await log('search_'+op,'IndexNow');return {ok:true};
 }
 if(!fields||!['write','bulk','import'].includes(op))return fail(400,'Unknown operation.');
 const items:Body[]=[];
 if(op==='import'){
  if(typeof b.csv!=='string')return fail(400,'CSV required.');
  try{for(const data of parseKeywords(b.csv))items.push({id:'',version:0,data})}catch{return fail(400,'Invalid CSV header, quoting or row count.');}
 }else if(op==='bulk'){
  if(!Array.isArray(b.items)||!b.items.length||b.items.length>15||!b.items.every(object))return fail(400,'Select 1–15 eligible pages.');
  items.push(...b.items);
 }else items.push(b);
 const entities=section==='settings'?[]:await englishEntities();
 const keywordKey=(d:Fields)=>JSON.stringify(['language','market','keyword','intent','landing'].map(k=>(d[k]??'').normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase()));
 const registered=new Map<string,string>();
 if(section==='keywords'){
  await c.query('select pg_advisory_xact_lock(784392636)');
  const rows=await c.query<Saved>("select id,data from welmity_admin.search_records where section='keywords'");
  for(const r of rows.rows)registered.set(keywordKey(r.data),r.id);
 }
 const ids=items.map(item=>item.id).filter((id):id is string=>typeof id==='string'&&!!id);
 const existing=(await c.query<Saved>('select id,version,data from welmity_admin.search_records where section=$1 and id=any($2::text[]) order by id for update',[section,ids])).rows;
 const seen=new Set<string>();
 for(const item of items){
  if(!object(item.data)||typeof item.id!=='string'||item.id.length>300)return fail(400,'Invalid record.');
  const id=section==='keywords'&&!item.id?randomUUID():item.id;
  const old=existing.find(r=>r.id===id);
  if(item.version!==(old?.version??0)||seen.has(id))return fail(409,'Duplicate or changed record. Refresh first.');
  seen.add(id);
  const data:Fields={};
  for(const key of fields){
   const value=item.data[key]??'';
   if(typeof value!=='string'||value.length>300||/[<>\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(value))return fail(400,`Use plain text for ${key}, up to 300 characters.`);
   data[key]=value.trim();
  }
  const entity=entities.find(e=>e.path===id);
  if(section==='pages'){
   if(!entity?.revision||entity.clinical||entity.translation||!publicPaths.includes(id)||item.source!==entity.revision||!(await resolveSearch(entity,new Map()))?.primary)return fail(409,'Only current eligible English fixed pages can be edited.');
   if(op==='bulk'){
    if(!data.intent&&!data.secondary)return fail(400,'Enter an intent or secondary keywords.');
    const {intent,secondary}=data;
    Object.assign(data,Object.fromEntries(pageFields.map(k=>[k,''])),{mode:'Automatic',source:entity.revision},old?.data,intent?{intent}:{},secondary?{secondary}:{});
   }else{
    if(!['Automatic','Manual'].includes(data.mode)||data.canonical&&data.canonical!==origin+id)return fail(400,'Use automatic or the canonical self URL.');
    if(data.mode==='Manual'&&(!data.title||!data.description||data.title.length>120||data.description.length>180||b.confirm!==true))return fail(400,'Confirm public copy, title (120 max) and description (180 max).');
    data.source=entity.revision;
   }
  }
  if(section==='keywords'){
   if(item.id&&!old||!data.keyword||!data.intent||!data.attribution||!Object.hasOwn(locales,data.language)||!['Low','Normal','High'].includes(data.priority)||!['Active','Archived'].includes(data.status))return fail(400,'Provide keyword, intent, language, attribution, priority and status.');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(data.observed)||!Number.isFinite(Date.parse(data.observed))||!new Date(data.observed).toISOString().startsWith(data.observed)||Date.parse(data.observed)>Date.now())return fail(400,'Use a valid observation date, not a future date.');
   if(data.status==='Active'&&data.landing&&!entities.some(e=>e.path===data.landing))return fail(400,'Choose an existing English landing page or leave unassigned.');
   const key=keywordKey(data);
   if(registered.has(key)&&registered.get(key)!==id)return fail(409,'Keyword already registered for this language, market, intent and page. Edit the existing record.');
   registered.set(key,id);
  }
  if(section==='redirects'){
   const target=entities.find(e=>e.path===data.destination);
   const resolved=target?await resolveSearch(target,new Map()):null;
   if(!data.reason||!['Active','Suspended'].includes(data.status)||!['307','308'].includes(data.code))return fail(400,'Provide a reason, redirect type and status.');
   if((!old||data.status==='Active')&&(!aliasSource(id)||entity||!publicPaths.includes(data.destination)||!resolved?.primary||!resolved.sitemap||resolved.url!==origin+data.destination))return fail(400,'Use a reserved /legacy-slug or registered retired path and an eligible canonical destination.');
   if(data.status==='Active'&&b.confirm!==true)return fail(400,'Confirm activation.');
  }
  if(section==='international'){
   const base=entities.find(e=>localizedPath(e.path,lang)===id);
   if(!base?.revision||base.revision!==item.source)return fail(409,'Refresh the English source.');
   data.source=base.revision;
  }
  if(section==='settings'&&(id!=='inspection'||settingsFields.some(k=>!/^\d{1,4}$/.test(data[k])||Number(data[k])<1||Number(data[k])>(k==='freshnessDays'?3650:300))))return fail(400,'Use 1–3650 days and 1–300 characters.');
  const result=await c.query(`insert into welmity_admin.search_records as r(section,id,version,data,actor) values($1,$2,1,$3,$4)
   on conflict(section,id) do update set data=excluded.data,actor=excluded.actor,version=r.version+1,changed=clock_timestamp() where r.version=$5`,[section,id,data,a.id,item.version]);
  if(result.rowCount!==1)return fail(409,'Concurrent revision. Refresh and try again.');
  await log('search_'+op,id);
 }
 return {ok:true};
}