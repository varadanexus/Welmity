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
 return transaction(async c=>(await c.query('select welmity_admin.doctor_portal($1,$2,$3) result',[hash(token),page,workspace??null])).rows[0].result);
}
export async function resolveExternal(token:string,includeDoctor=false){
 const data=await externalAccount(token);
 const workspaces:Workspace[]=[];
 if(includeDoctor&&await doctorAccount(token,null))workspaces.push({name:'WELMITY Doctor Connect',href:'/portals/doctor'});
 if(data?.mode==='applicant')workspaces.push({name:'Hospital application',href:hospital.path});
 else if(data?.mode==='representative')for(const s of (data.scopes??[]) as Scope[]){
  if(!/^[a-f0-9-]{36}$/.test(s.id))continue;
  const name=s.organization_name?`Organization · ${s.organization_name}`:[s.name,s.branch_name].filter(Boolean).join(' · ');
  workspaces.push({name,href:hospital.path+'#workspace='+s.id});
 }
 return workspaces.length?{workspaces,binding:binding(token)}:null;
}