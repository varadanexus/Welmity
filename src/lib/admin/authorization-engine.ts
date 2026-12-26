// Pure, request-local policy evaluation. All inputs except the requested operation
// must be constructed by trusted server adapters, not deserialized from the request.
export type Source='none'|'owner'|'primary-role'|'additional-role'|'individual'|'effective-session'|'ceiling';
export type Decision={allowed:boolean;reason:string;source:Source;restrictions:readonly string[];expiresAt:number|null};
export function decision(allowed:boolean,reason:string,source:Source='none',restrictions:readonly string[]=[],expiresAt:number|null=null):Decision{
 return {allowed,reason,source,restrictions,expiresAt};
}
export type Term={permission:string;effect:'grant'|'deny';start:number|null;end:number|null};
export type Identity={is_owner:boolean;qa_account?:boolean;must_change_password:boolean;permissions:readonly string[]};
export type RoleAssignment={id:string;permissions:readonly string[];start:number;end:number|null};
export type Actor=Identity & {id:string;active:boolean;terms:readonly Term[];additional?:readonly RoleAssignment[];sessionEnd:number;org:string|null;teams:readonly string[];departments:readonly string[];branches:readonly string[]};
export type Scope='none'|'own'|'assigned'|'team'|'department'|'branch'|'organization';
export type RowContext={org:string;owner?:string;assigned?:readonly string[];team?:string;department?:string;branch?:string};
export type Contract={resource:string;operation:string;permission:string;ownerOnly?:boolean;record:boolean;page?:string};
export type Catalog={registered:(id:string)=>boolean;protected:(id:string)=>boolean;requires:(id:string)=>readonly string[]};
const time=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n);
export function eligible(a:Identity){return typeof a.is_owner==='boolean'&&a.must_change_password===false&&(a.qa_account===undefined||a.qa_account===false);}
// For the legacy SQL-flattened actor only. It has no reliable source or term expiry metadata.
export function effectiveSessionDecision(a:Identity,permission:string){
 if(!eligible(a))return decision(false,'identity-restricted');
 return a.is_owner===true?decision(true,'protected-owner','owner'):a.permissions.includes(permission)?decision(true,'current-effective-grant','effective-session'):decision(false,'missing-grant');
}
export function evaluatePermission(a:Actor,id:string,catalog:Catalog,now=Date.now()):Decision{
 if(!catalog.registered(id))return decision(false,'unregistered-permission');
 if(!a.id||a.active!==true||!eligible(a)||!time(now)||!time(a.sessionEnd)||now>=a.sessionEnd)return decision(false,'inactive-or-expired-session');
 if(a.is_owner===true)return decision(true,'protected-owner','owner',[],a.sessionEnd);
 let boundary=a.sessionEnd;
 function resolve(key:string,path:readonly string[]):Decision{
  if(!catalog.registered(key)||catalog.protected(key)||path.includes(key))return decision(false,'protected-or-invalid-dependency');
  let individual=false;
  for(const t of a.terms){
   if(t.permission!==key&&!(t.effect==='deny'&&t.permission.endsWith('.read')&&key===t.permission.slice(0,-5)+'.write'))continue;
   if(!['grant','deny'].includes(t.effect)||(t.start!==null&&!time(t.start))||(t.end!==null&&!time(t.end))||(t.start!==null&&t.end!==null&&t.start>=t.end))return decision(false,'invalid-term');
   if(t.end!==null&&t.end<=now)continue;
   if(t.start!==null&&t.start>now){boundary=Math.min(boundary,t.start);continue;}
   if(t.end!==null)boundary=Math.min(boundary,t.end);
   if(t.effect==='deny')return decision(false,'explicit-denial','individual',[key],boundary);
   individual=true;
  }
  const contributing:string[]=[];
  for(const r of a.additional??[]){if(!r.permissions.includes(key)||!time(r.start)||(r.end!==null&&(!time(r.end)||r.end<=r.start||r.end<=now)))continue;
   if(r.start>now){boundary=Math.min(boundary,r.start);continue;}if(r.end!==null)boundary=Math.min(boundary,r.end);contributing.push(r.id);
  }
  if(!individual&&!a.permissions.includes(key)&&!contributing.length)return decision(false,'missing-grant','none',[key],boundary);
  const deps=catalog.requires(key);
  for(const dep of deps){const d=resolve(dep,[...path,key]);if(!d.allowed)return d;}
  return decision(true,'effective-grant',individual?'individual':a.permissions.includes(key)?'primary-role':'additional-role',deps,boundary);
 }
 return resolve(id,[]);
}
export function recordMatches(a:Actor,scope:Scope,row:RowContext){
 if(!a.id||!a.org||!row.org||a.org!==row.org)return false;
 switch(scope){
  case 'own':return row.owner===a.id;
  case 'assigned':return row.assigned?.includes(a.id)===true;
  case 'team':return !!row.team&&a.teams.includes(row.team);
  case 'department':return !!row.department&&a.departments.includes(row.department);
  case 'branch':return !!row.branch&&a.branches.includes(row.branch);
  case 'organization':return true;
  default:return false;
 }
}
export type Context={domainAllowed:boolean;pageAllowed?:boolean;scope?:Scope;row?:RowContext;evidenceUntil?:number};
export function createAuthorizer(contracts:readonly Contract[],catalog:Catalog){
 const index=new Map<string,Readonly<Contract>>();
 for(const c of contracts){const k=JSON.stringify([c.resource,c.operation]);if(!c.resource||typeof c.operation!=='string'||typeof c.record!=='boolean'||!catalog.registered(c.permission)||index.has(k))throw Error('Invalid authorization registration');index.set(k,Object.freeze({...c}));}
 return (a:Actor,resource:string,operation:string,ctx:Context,now=Date.now()):Decision=>{
  const c=index.get(JSON.stringify([resource,operation]));if(!c)return decision(false,'unregistered-operation');
  const d=evaluatePermission(a,c.permission,catalog,now);if(!d.allowed)return d;
  if(c.ownerOnly&&a.is_owner!==true)return decision(false,'owner-only');
  if(ctx.domainAllowed!==true)return decision(false,'domain-restriction');
  if(c.page&&ctx.pageAllowed!==true)return decision(false,'page-restriction','none',[c.page]);
  if(c.record&&(!ctx.scope||!ctx.row||!recordMatches(a,ctx.scope,ctx.row)))return decision(false,'record-outside-scope');
  if(ctx.evidenceUntil!==undefined&&(!time(ctx.evidenceUntil)||ctx.evidenceUntil<=now))return decision(false,'expired-context');
  return {...d,expiresAt:Math.min(d.expiresAt??a.sessionEnd,ctx.evidenceUntil??a.sessionEnd),restrictions:[...d.restrictions,'domain',...(c.page?[c.page]:[]),...(c.record?[String(ctx.scope)]:[])]};
 };
}