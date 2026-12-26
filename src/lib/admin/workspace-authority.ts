// Server adapter contract. Never hydrate evidence or registry entries from request JSON.
import {decision,type Decision} from './authorization-engine';
import {fieldMode,type Field,type FieldPolicy} from './authorization-fields';

type Realm='staff'|'hospital'|'partner'|'patient';
type Binding={realm:Realm;subject:string;org:string};
type Lease={starts:number;ends:number;revoked:boolean};
type Principal=Binding&{session:Lease;membership:Lease};
type Evidence=Binding&{record:string;resource:string;operation:string;purpose:string;assignment:Lease|null;consent:Lease|null;fields:FieldPolicy;domain:Decision};
type Operation={realm:Realm;resource:string;operation:string;purpose:string;use:'project'|'query'|'mutate';assigned:boolean;consent:boolean;fields:FieldPolicy};
type Request={resource:string;operation:string;purpose:string;record:string;fields:readonly Field[];use:'project'|'query'|'mutate'};
const key=(o:Pick<Operation,'realm'|'resource'|'operation'|'purpose'>)=>JSON.stringify([o.realm,o.resource,o.operation,o.purpose]);
const valid=(v:Lease|null,now:number):v is Lease=>!!v&&v.revoked===false&&Number.isSafeInteger(v.starts)&&Number.isSafeInteger(v.ends)&&v.starts<=now&&now<v.ends;

// One registry per authenticated identity realm. No fallback from a portal into staff.
// The domain decision must come from this realm's own adapter; a staff role is not a portal grant.
export function workspaceAuthority(realm:Realm,operations:readonly Operation[]){
 const registry=new Map<string,Operation>();
 for(const o of operations){if(o.realm!==realm||!o.resource||!o.operation||!o.purpose||typeof o.assigned!=='boolean'||typeof o.consent!=='boolean'||registry.has(key(o)))throw Error('Invalid workspace operation');registry.set(key(o),{...o,fields:{...o.fields}});}
 return (p:Principal,r:Request,e:Evidence,now=Date.now())=>{
  const deny=(why:string)=>({decision:decision(false,why),fields:{},audit:null});
  const op=registry.get(key({...r,realm}));
  if(!op||!Number.isSafeInteger(now)||p.realm!==realm||e.realm!==realm||!p.subject||e.subject!==p.subject||!p.org||e.org!==p.org||!r.record||r.record!==e.record||r.resource!==e.resource||r.operation!==e.operation||r.purpose!==e.purpose)return deny('unregistered-or-unbound');
  if(!valid(p.session,now)||!valid(p.membership,now)||e.domain.allowed!==true||!Number.isSafeInteger(e.domain.expiresAt)||e.domain.expiresAt!<=now)return deny('expired-or-unauthorized');
  if(op.assigned&&!valid(e.assignment,now)||op.consent&&!valid(e.consent,now))return deny('missing-assignment-or-consent');
  if(r.use!==op.use||!['project','query','mutate'].includes(r.use))return deny('unknown-field-use');
  const fields:Partial<Record<Field,ReturnType<typeof fieldMode>>>={};
  for(const f of r.fields){const mode=fieldMode(f,op.fields,e.fields);if(mode==='hidden'||r.use==='query'&&mode==='masked'||r.use==='mutate'&&mode!=='editable')return deny('field-restricted');fields[f]=mode;}
  const until=Math.min(p.session.ends,p.membership.ends,e.domain.expiresAt!,op.assigned?e.assignment!.ends:Infinity,op.consent?e.consent!.ends:Infinity);
  return {decision:decision(true,'bounded-workspace-access',e.domain.source,e.domain.restrictions,until),fields,audit:{realm,subject:p.subject,org:p.org,record:r.record,resource:r.resource,operation:r.operation,purpose:r.purpose}};
 };
}