import type {PoolClient} from 'pg';
import {cmsFields,validateCmsValue} from '../cms-fields';
export async function listCms(c:PoolClient){
 const {rows}=await c.query(`select d.key,d.value as draft,d.version,d.updated_at,p.value as published,p.published_at from welmity_admin.cms_drafts d left join public.welmity_cms_public p on p.key=d.key`);
 const {rows:history}=await c.query(`select key,value,version,published_at from (select key,value,version,published_at,row_number() over(partition by key order by version desc) as rn from welmity_admin.cms_revisions) h where rn<=10 order by version desc`);
 const byKey=new Map(rows.map(r=>[r.key,r]));
 return {rows:cmsFields.map(f=>({key:f.key,group:f.group,label:f.label,default_value:f.value,max:f.max,draft:byKey.get(f.key)?.draft??f.value,version:byKey.get(f.key)?.version??0,published:byKey.get(f.key)?.published??null,published_at:byKey.get(f.key)?.published_at??null,updated_at:byKey.get(f.key)?.updated_at??null,history:history.filter(h=>h.key===f.key)}))};
}
export async function changeCms(c:PoolClient,a:{id:string;is_owner:boolean;permissions:string[]},b:Record<string,unknown>){
 const key=typeof b.key==='string'?b.key:'';if(!cmsFields.some(f=>f.key===key))return {status:400,error:'Unknown content slot.'};
 if(typeof b.version!=='number'||!Number.isSafeInteger(b.version)||b.version<0)return {status:400,error:'Refresh and select a current version.'};
 const {rows}=await c.query('select value,version from welmity_admin.cms_drafts where key=$1 for update',[key]);const current=rows[0];
 if((current?.version??0)!==b.version)return {status:409,error:'Another editor changed this content. Refresh before editing.'};
 if(b.operation==='draft'){
  const value=validateCmsValue(key,b.value);if(value===null)return {status:400,error:'Check the required text and character limit.'};
  await c.query(`insert into welmity_admin.cms_drafts(key,value,version,updated_by) values($1,$2,1,$3) on conflict(key) do update set value=excluded.value,version=welmity_admin.cms_drafts.version+1,updated_at=now(),updated_by=excluded.updated_by`,[key,value,a.id]);
  return {status:200,action:'cms_draft_saved',key};
 }
 if(b.operation==='publish'){
  if(!a.is_owner&&!a.permissions.includes('cms.publish'))return {status:403,error:'Publishing permission required.'};
  if(b.reviewed!==true||!current)return {status:400,error:'Save a draft and confirm editorial review first.'};
  const value=validateCmsValue(key,current.value);if(value===null)return {status:400,error:'Invalid draft.'};
  // Increment the version even on publish, making stale draft requests fail.
  const version=current.version+1;
  await c.query('update welmity_admin.cms_drafts set version=$2,updated_at=now(),updated_by=$3 where key=$1',[key,version,a.id]);
  await c.query(`insert into public.welmity_cms_public(key,value,published_at) values($1,$2,now()) on conflict(key) do update set value=excluded.value,published_at=excluded.published_at`,[key,value]);
  await c.query('insert into welmity_admin.cms_revisions(key,value,version,published_by) values($1,$2,$3,$4)',[key,value,version,a.id]);
  return {status:200,action:'cms_published',key};
 }
 return {status:400,error:'Unknown editorial action.'};
}
