import {register,registers,type Register,type OrgRow} from '../../lib/admin/organization';
export type View=Register|'overview'|'chart';
import {organizationPages} from '../../lib/admin/organization-pages';
export const sections=organizationPages.map(page=>({id:page.id,name:page.label,icon:page.id==='org-history'?'audit':'affiliations',views:[...page.sections.map(s=>s.replace(/^org_/,'')).filter((v):v is View=>v==='chart'||register(v)),...(page.id==='org-profile'?['overview' as const]:[])]}));
export const txt=(v:unknown)=>v==null?'':String(v);
export const human=(v:string)=>v.replace(/^org_/,'').replace(/_id$/,'').replaceAll('_',' ').replace(/^./,s=>s.toUpperCase());
export const title=(v:View)=>v==='overview'?'Overview':v==='chart'?'Organization chart':registers[v][0];
export const singular:Record<Register,string>={profiles:'organization profile',identifiers:'identifier',branches:'branch or office',departments:'department',teams:'team',designations:'designation',positions:'position',memberships:'membership',leadership_terms:'leadership term',reporting_edges:'reporting line',manager_terms:'manager override',change_events:'history entry'};
export type Catalog=Partial<Record<Register,OrgRow[]>>;
export const ref=(k:string,t:Register):Register|undefined=>({parent_id:'departments',department_id:'departments',branch_id:'branches',team_id:'teams',designation_id:'designations',position_id:'positions',membership_id:'memberships',predecessor_id:'memberships',manager_id:t==='reporting_edges'?'positions':'memberships'} as Record<string,Register>)[k];
export function name(t:Register,r:OrgRow,c:Catalog):string{
 if(typeof r.label==='string')return r.label;
 const linked=(k:string)=>{const target=ref(k,t);const row=target&&c[target]?.find(x=>x.id===r[k]);return row&&target?name(target,row,c):'Not available'};
 if(t==='positions')return `${linked('designation_id')} · ${r.code}`;
 if(t==='memberships')return `${r.person_name||'Staff member'} · ${r.position_id?linked('position_id'):r.department_id?linked('department_id'):linked('branch_id')} · ${period(r)[0]}`;
 if(t==='leadership_terms')return linked('membership_id');
 if(t==='reporting_edges'||t==='manager_terms')return `${linked(t==='reporting_edges'?'position_id':'membership_id')} → ${linked('manager_id')}`;
 if(t==='change_events'){const target=txt(r.entity).replace(/^org_/,'');if(register(target)&&target!=='change_events'){const record=c[target]?.find(x=>x.id===r.entity_id);if(record)return name(target,record,c)}return `${human(txt(r.entity))} · record unavailable`}
 return txt(r.name||r.title||r.legal_name||r.identifier||r.code)||human(t);
}
export const period=(r:OrgRow)=>txt(r.period).replace(/^\[|\)$/g,'').split(',');
export function status(r:OrgRow,d:string){const [a,b]=period(r);return r.operation?human(txt(r.operation)):b&&b<=d?'Closed':a>d?'Scheduled':r.operational_status==='inactive'?'Inactive':'Active'}
export type Snapshot={projectionRevision?:string;installed?:boolean;org:string|null;rows?:OrgRow[];metrics?:Record<string,number>;distribution?:{branch:string;department:string;staff:number}[];recent?:{id:string;entity:string;operation:string;recorded_at:string}[];observed?:string;day?:string;next?:string|null};
export async function request(payload:object,signal?:AbortSignal):Promise<Snapshot>{const res=await fetch('/api/welmity-admin',{method:'POST',credentials:'same-origin',cache:'no-store',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'organization',...payload})});if(res.status===401)window.location.replace('/admin?sessionExpired=1');if(!res.ok){const b=await res.json().catch(()=>({}));throw Error(res.status===503?'Organization services are unavailable. Verify the migration and connection before trying again.':b.error||'The request could not be completed.')}return res.json()}
export async function legacyOwnerCatalog(view:Register,signal:AbortSignal){const wanted=new Set<Register>();function add(t:Register){if(wanted.has(t))return;wanted.add(t);for(const k of registers[t][1].split(' ')){const target=ref(k,t);if(target)add(target)}}add(view);const c:Catalog={};for(const t of wanted){const rows:OrgRow[]=[];let after:string|null=null;do{const page:Snapshot=await request({op:'list',register:t,after},signal);rows.push(...page.rows??[]);after=page.next??null}while(after);c[t]=rows;if(t==='change_events')for(const event of rows){const target=txt(event.entity).replace(/^org_/,'');if(register(target))add(target)}}return c}
export async function scopedCatalog(view:Register,signal:AbortSignal,canRead:(t:Register)=>boolean){
 const c:Catalog={};let data:Snapshot={org:null};let after:string|null=null;const rows:OrgRow[]=[];
 do{data=await request({op:'list',register:view,after},signal);rows.push(...data.rows??[]);after=data.next??null}while(after);c[view]=rows;
 const targets=new Set(registers[view][1].split(' ').map(k=>ref(k,view)));
 if(view==='change_events')for(const e of rows){const t=txt(e.entity).replace(/^org_/,'');if(register(t))targets.add(t)}
 for(const t of targets){if(!t||t===view||!canRead(t))continue;const labels:OrgRow[]=[];do{const p:Snapshot=await request({op:'labels',source:view,register:t,after},signal);labels.push(...p.rows??[]);after=p.next??null}while(after);c[t]=labels;}
 return {data,c};
}
