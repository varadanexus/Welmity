import 'server-only';
import type {PoolClient} from 'pg';
import type {Words,Tile} from '../translation';
import {localeOf} from '../locales';
import {editionData} from '../server/edition-data';
import {englishEntities,editionNavigation} from '../server/search-entities';
import {readPublishedCms} from '../cms-server';
import {missingFields} from '../translation';
import {translationSource,validWords,fingerprint,draftFor} from '../server/translation-source';
import {allowedPage} from './page-policy';
import {effectiveGrants} from './staff-access-db';

type Actor={id:string;permissions:string[];is_owner:boolean};
type Data={source:string;clinical:string;translator:string;reviewer:string;copy:Words;status:string;digest:string;ownerPublication?:string;submitted?:string;review?:string;approval?:string;medicine?:string;doctor?:string};
type Row={path:string;version:number;data:Data};
type Fail=(status:number,message:string)=>never;
const rights=['write','assign','review','approve','publish','withdraw','languages'];
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
export async function translationAction(c:PoolClient,a:Actor,b:Record<string,unknown>,fail:Fail,log:(op:string,path:string)=>Promise<void>){
 const lang=localeOf(String(b.lang)),op=String(b.op);
 if(lang==='en'||typeof b.op!=='string')return fail(400,'Select a translation language.');
 const has=(key:string,u=a)=>u.is_owner||u.permissions.includes('translations.'+key);
 const reading=op==='list'||op==='open';
 const action=op==='terms'?'write':op==='medical'||op==='ownerReview'?'approve':op;
 if(op==='ownerReview'&&!a.is_owner)return fail(403,'Owner review only.');
 if(!reading&&(!rights.includes(action)||!has(action)))return fail(403,'Permission required.');
 const settings=(await c.query(`select lang,enabled,version,terms from welmity_admin.translation_languages order by lang ${reading?'':'for update'}`)).rows;
 const current=settings.find(r=>r.lang===lang);
 if(!current)return fail(409,'Language configuration unavailable.');
 if(op==='languages'||op==='terms'){
  if(current.version!==b.settings)return fail(409,'Refresh language settings.');
  const terms=op==='terms'?b.terms:current.terms,enabled=op==='languages'?b.enabled:current.enabled;
  if(typeof enabled!=='boolean'||!object(terms)||Object.keys(terms).length>100||Object.entries(terms).some(([k,v])=>!k.trim()||k.length>80||['__proto__','constructor','prototype'].includes(k)||typeof v!=='string'||!v.trim()||v.length>160||/[<>\0]/.test(k+v)))return fail(400,'Use up to 100 plain text terms.');
  await c.query('update welmity_admin.translation_languages set version=version+1,terms=$2,enabled=$3 where lang=$1',[lang,terms,enabled]);
  await log('translation_'+op,lang);return {ok:true};
 }
 const staff=(await c.query<Actor&{name:string}>(`select u.id,u.display_name as name,r.is_owner,${effectiveGrants} as permissions from welmity_admin.users u join welmity_admin.roles r on r.id=u.role_id where u.active and not u.qa_account and not u.must_change_password order by u.display_name`)).rows
  .filter(u=>u.is_owner||allowedPage(u,'website/translations')&&has('read',u));
 const eligible=(id:unknown,key:string)=>staff.some(u=>u.id===id&&has(key,u));
 const items=Array.isArray(b.items)&&['assign','publish'].includes(op)?b.items:[b];
 if(!items.length||items.length>25||items.some(x=>!object(x)||typeof x.path!=='string'&&op!=='list')||new Set(items.map(x=>x.path)).size!==items.length)return fail(400,'Select 1–25 distinct pages.');
 const paths:string[]=op==='list'?[]:items.map(x=>x.path).sort();
 const doctors=(await c.query(`select path,data->>'signedBy' doctor,data->>'revision' revision from welmity_admin.clinical_register where path=any($1::text[]) and data->>'status'='Published' and (data->>'expires')::date>(now() at time zone 'UTC')::date order by path ${reading?'':'for share'}`,[paths])).rows;
 const cms=await readPublishedCms();if(!cms)return fail(503,'Published source unavailable.');
 const entities=await englishEntities(cms);
 const sources=entities.flatMap(e=>{const s=translationSource(e,cms);return s?[s]:[]});
 const saved=(await c.query<Row>(`select path,version,data from welmity_admin.translations where lang=$1 and ($2 or path=any($3::text[])) order by path ${reading?'':'for update'}`,[lang,op==='list',paths])).rows;
 const cards:Tile[]=[];
 for(const path of op==='list'?[...new Set([...sources.map(s=>s.path),...saved.map(r=>r.path)])]:paths){
  const s=sources.find(x=>x.path===path),row=saved.find(r=>r.path===path),old=row?.data,version=row?.version??0;
  const source=s?.source??'',medical=s?.medical??!!old?.clinical;
  // Never seed a new source revision with stale saved text. History remains available for comparison.
  const currentCopy=s&&old&&old.source===source&&old.clinical===s.clinical&&validWords(s,old.copy,false)&&old.digest===fingerprint(s,lang,old.copy);
  const copy=s?draftFor(s,lang,currentCopy?old?.copy:undefined):old?.copy??{};
  const status=!s||old&&!currentCopy?'Outdated':old?.status??(copy.body?'Draft':'Missing');
  const card={path,version,source,medical,status,category:s?.category??'Unavailable',title:s?.original.title??path,translator:old?.translator??'',reviewer:old?.reviewer??'',total:Object.keys(s?.original??{}).length,missing:missingFields(s?.original??{},copy),gaps:s?.gaps??['Source unavailable']};
  if(op==='list'){cards.push(card);continue}
  if(op==='open'){
   if(b.before!==undefined&&(b.version!==version||b.source!==source))return fail(409,'Refresh the changed revision.');
   const entity=entities.find(e=>e.path===path);
   const previewData=entity&&s&&b.before===undefined?{
    ...await editionData(path),clinical:entity.clinical,routes:(await editionNavigation(lang)).routes,
    related:(entity.related??[]).flatMap(p=>{const e=entities.find(x=>x.path===p);return e?[{path:p,title:e.name}]:[]})
   }:undefined;
   return {...card,previewData,original:s?.original??{},copy,history:(await c.query(`select version,operation,occurred,snapshot->'copy' copy from welmity_admin.translation_history where lang=$1 and path=$2 and version<$3 order by version desc limit 10`,[lang,path,Number.isSafeInteger(b.before)?b.before:2147483647])).rows};
  }
  const item=items.find(x=>x.path===path);
  if(item.version!==version||item.source!==source||!s&&op!=='withdraw')return fail(409,'Source or translation changed. Refresh.');
  let d:Data=old??{source,clinical:s?.clinical??'',translator:'',reviewer:'',copy,status:'Draft',digest:''};
  if(op==='withdraw'){
   if(!old)return fail(409,'No saved translation.');
   d={...d,status:'Withdrawn',ownerPublication:undefined,approval:undefined,review:undefined,medicine:undefined};
  }else if(s){
   if(['write','assign'].includes(op)){
    if(d.status==='Published'&&status!=='Outdated')return fail(409,'Withdraw before editing or reassigning.');
    if(op==='assign'&&(!eligible(b.translator,'write')||!eligible(b.reviewer,'review')||b.translator===b.reviewer||status==='Outdated'))return fail(409,'Choose distinct qualified staff on a current source.');
    if(op==='write'&&d.translator&&d.translator!==a.id&&!a.is_owner)return fail(403,'Assigned translator required.');
    const next=op==='write'?b.copy:copy;
    if(!validWords(s,next,false))return fail(400,'Invalid fields or text length.');
    d={source,clinical:s.clinical,translator:op==='assign'?String(b.translator):d.translator||(a.is_owner?'':a.id),reviewer:op==='assign'?String(b.reviewer):d.reviewer,copy:next,status:'Draft',digest:fingerprint(s,lang,next)};
    if(op==='write'&&d.translator===a.id)d.submitted=d.digest;
   }else if(op==='publish'&&a.is_owner){
    if(!current.enabled||!currentCopy||!['Draft','Reviewed','Clinically reviewed','Approved'].includes(status)||b.attest!==true||!validWords(s,copy,true))return fail(409,'Save a complete current edition in an enabled language first.');
    d={...d,status:'Published',ownerPublication:d.digest};
   }else{
    if(status==='Outdated'||d.submitted!==d.digest||!validWords(s,copy,true)||d.digest!==fingerprint(s,lang,copy)||!eligible(d.translator,'write')||!eligible(d.reviewer,'review')||d.translator===d.reviewer||b.attest!==true)return fail(409,'The assigned translator must save a complete current translation after assignment.');
    const doctor=doctors.find(x=>x.path===path&&x.revision===s.clinical)?.doctor;
    if(op==='ownerReview'&&a.is_owner&&!medical&&status==='Draft'&&a.id===d.reviewer&&b.competent===true){d.review=d.digest;d.approval=d.digest;d.status='Approved'}
    else if(op==='review'&&status==='Draft'&&a.id===d.reviewer){d.review=d.digest;d.status='Reviewed'}
    else if(op==='medical'&&medical&&status==='Reviewed'&&doctor===a.id&&a.id!==d.translator&&(a.is_owner||allowedPage(a,'website/clinical-editorial')&&a.permissions.includes('clinical-editorial.approve'))){d.medicine=d.digest;d.doctor=a.id;d.status='Clinically reviewed'}
    else if(op==='approve'&&status===(medical?'Clinically reviewed':'Reviewed')&&a.id!==d.translator&&d.review===d.digest){d.approval=d.digest;d.status='Approved'}
    else if(op==='publish'&&status==='Approved'&&current.enabled&&d.approval===d.digest&&d.review===d.digest&&(!medical||!!doctor&&doctor===d.doctor&&d.medicine===d.digest)){d.status='Published'}
    else return fail(409,'Ineligible state, language, reviewer or clinical evidence.');
   }
  }
  await c.query(`insert into welmity_admin.translations(lang,path,version,data) values($1,$2,$3,$4) on conflict(lang,path) do update set version=excluded.version,data=excluded.data`,[lang,path,version+1,d]);
  await c.query(`insert into welmity_admin.translation_history(lang,path,version,actor,operation,snapshot) values($1,$2,$3,$4,$5,$6)`,[lang,path,version+1,a.id,op,d]);
  await log('translation_'+op,lang+path);
 }
 return {rows:cards,me:a.id,owner:a.is_owner,people:has('assign')?staff.map(({id,name})=>({id,name})):[],rights:rights.filter(k=>has(k)),settings:current.version,terms:current.terms,enabled:settings.filter(r=>r.enabled).map(r=>r.lang)};
}