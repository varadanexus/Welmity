import 'server-only';
import {createHash} from 'node:crypto';
import {transaction} from '../admin/db';
import {hospital,type Workspace} from '../external-portals';

export const cookie='__Host-wlm-partner';
export const hash=(s:string|Buffer)=>createHash('sha256').update(s).digest('hex');
export const binding=(token:string)=>hash('partner-tab:'+token);
type Scope={id:string;name:string|null;branch_name:string|null;organization_name:string|null};
// Only an authenticated, realm-checked result may supply destinations. No caller URLs.
export async function externalAccount(token:string){
 if(!/^[a-f0-9]{64}$/.test(token))return null;
 return transaction(async c=>{
  // Reuse the live permission gate without extending idle time on public page views.
  await c.query('savepoint external_lookup');
  const {rows}=await c.query("select welmity_admin.partner_portal('read',$1,$2::jsonb) result",[hash(token),JSON.stringify({page:'account'})]);
  await c.query('rollback to savepoint external_lookup');
  return rows[0].result;
 });
}
export async function doctorAccount(token:string,page:string|null,workspace?:string){
 if(!/^[a-f0-9]{64}$/.test(token))return null;
 return transaction(async c=>{
  // Keep the authorization decision and the optional practice projection on one snapshot.
  if(page==='affiliations')await c.query('set transaction isolation level repeatable read');
  const data=(await c.query('select welmity_admin.doctor_portal($1,$2,$3) result',[hash(token),page,workspace??null])).rows[0].result;
  if(page!=='affiliations'||data?.page!=='affiliations'||!data.scopes?.length)return data;
  // Only IDs from the live function. Never accept a doctor, site or schedule ID from the caller.
  const {rows}=await c.query(`with links as (
   select a.id,a.doctor_slug,a.status,a.designation,a.appointment->>'department' department,
    a.starts_on::text as "from",a.expires_on::text as until,h.name hospital,h.branch_name branch,
    concat_ws(', ',h.city,h.state) location,
    case when h.logo_ref ~ '^/(images|media|uploads)/[a-zA-Z0-9_/-]+[.](png|jpg|jpeg|webp|avif)$' then h.logo_ref end logo
   from welmity_admin.doctor_affiliations a join welmity_admin.hospital_master h on h.slug=a.hospital_slug
   where a.id=any($1::uuid[]) and ($2::uuid is null or a.id=$2)
  ), slots as (
   select l.id, row_number() over(partition by l.id order by s.day,s.start_time,s.id) as pos,
    jsonb_build_object('day',s.day,'start',left(s.start_time::text,5),'end',left(s.end_time::text,5),
     'zone',s.calendar->>'zone','mode',s.mode,'minutes',s.duration_minutes,'status',s.status,
     'from',s.calendar->>'starts_on','until',s.calendar->>'expires_on') as slot
   from links l join welmity_admin.doctor_schedules s on s.doctor_slug=l.doctor_slug and s.calendar->>'affiliation'=l.id::text
   where ($3='test' and s.status='draft' and s.calendar->>'state'='TEST')
      or ($3='professional' and l.status='confirmed' and s.status='active' and (s.calendar->>'state') is distinct from 'TEST')
  ) select l.id,l.hospital,l.branch,l.location,l.logo,l.designation,l.department,l."from",l.until,
   coalesce(w.hours,'[]'::jsonb) hours,coalesce(w.more,false) more from links l left join (
    select id,jsonb_agg(slot order by pos) filter(where pos<=24) hours,bool_or(pos>24) more from slots where pos<=25 group by id
   ) w using(id)`,[data.scopes.map((s:Scope)=>s.id),data.workspace??null,data.mode]);
  const details=new Map(rows.map(row=>[row.id,row] as const));
  return {...data,scopes:data.scopes.map((s:Scope)=>({...s,...details.get(s.id)}))};
 });
}
export async function resolveExternal(token:string,includeDoctor=false){
 const data=await externalAccount(token);
 const workspaces:Workspace[]=[];
 if((includeDoctor||!data)&&await doctorAccount(token,null))workspaces.push({name:'WELMITY Doctor Connect',href:'/portals/doctor'});
 if(data?.mode==='applicant')workspaces.push({name:'Hospital application',href:hospital.path});
 else if(data?.mode==='representative')for(const s of (data.scopes??[]) as Scope[]){
  if(!/^[a-f0-9-]{36}$/.test(s.id))continue;
  const name=s.organization_name?`Organization · ${s.organization_name}`:[s.name,s.branch_name].filter(Boolean).join(' · ');
  workspaces.push({name,href:hospital.path+'#workspace='+s.id});
 }
 return workspaces.length?{workspaces,binding:binding(token)}:null;
}