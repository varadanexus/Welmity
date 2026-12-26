import {decision,evaluatePermission,type Actor,type Catalog,type Scope} from './authorization-engine';
import {fieldMode,type FieldPolicy} from './authorization-fields';

// Envelope of one positive entitlement, in one partition. Own/assigned/unit
// policies are subject-relative: matching scope *names* is not a subset proof.
// Therefore delegated non-org scopes need an explicit bounded set of row IDs.
export type Envelope={permission:string;org:string;scope:Scope;rows:readonly string[]|null;fields:FieldPolicy;until:number};
type Target={id:string;owner:boolean;qa:boolean;roles:readonly string[]};
export type DelegationChange={kind:'assign'|'edit'|'duplicate'|'exception';role:string;sourceRole?:string;
 affected:readonly Target[];actorRoles:readonly string[];protectedRoles:readonly string[];
 // All inherited rights, individual grants and scheduled grants in the resulting closure.
 before:readonly Envelope[];result:readonly Envelope[];complete:boolean;restrictionsUnchanged:boolean;onward:boolean};
export type Ceiling={manager:string;org:string;roles:readonly string[];operations:readonly DelegationChange['kind'][];
 until:number;rights:readonly Envelope[]};
const scopes:readonly Scope[]=['none','own','assigned','team','department','branch','organization'];
const level=['hidden','masked','readable','editable'];
function valid(e:Envelope){return !!e.org&&scopes.includes(e.scope)&&Number.isSafeInteger(e.until)&&
 (e.rows===null||Array.isArray(e.rows)&&e.rows.every(id=>typeof id==='string'&&id.length>0))&&
 Object.entries(e.fields).every(([k,v])=>level.includes(v)&&fieldMode(k,e.fields,e.fields)===v);}
function contains(limit:Envelope,e:Envelope){
 if(!valid(limit)||limit.permission!==e.permission||limit.org!==e.org||limit.until<e.until)return false;
 if(e.scope!=='none'){
  if(limit.scope!=='organization'&&limit.scope!==e.scope)return false;
  // An unrestricted organization envelope covers any narrower scope; otherwise
  // require the adapter to supply actual row bounds for both sides.
  if(limit.rows!==null||limit.scope!=='organization'){
   if(!limit.rows||!e.rows||!e.rows.every(id=>limit.rows!.includes(id)))return false;
  }
 }
 return Object.keys(e.fields).every(k=>level.indexOf(fieldMode(k,e.fields,e.fields))<=level.indexOf(fieldMode(k,limit.fields,limit.fields)));
}
// operationPermission and delegable are trusted, versioned integration metadata.
// Role administration / policy markers are never ordinary rights to delegate.
export function evaluateDelegation(a:Actor,change:DelegationChange,limit:Ceiling,held:readonly Envelope[],catalog:Catalog,
 operationPermission:Readonly<Record<DelegationChange['kind'],string>>,delegable:ReadonlySet<string>,now=Date.now()){
 const deny=(reason:string)=>decision(false,reason);
 if(!Object.hasOwn(operationPermission,change.kind)||change.complete!==true||change.restrictionsUnchanged!==true||change.onward!==false)return deny('incomplete-or-redelegating-change');
 const op=evaluatePermission(a,operationPermission[change.kind],catalog,now);if(!op.allowed)return op;
 if(a.is_owner||!a.org||a.org!==limit.org||limit.manager!==a.id||!Number.isSafeInteger(limit.until)||limit.until<=now||!limit.operations.includes(change.kind))return deny('delegation-ceiling-unavailable');
 const safeRole=(id:string)=>!!id&&limit.roles.includes(id)&&!change.protectedRoles.includes(id)&&!change.actorRoles.includes(id);
 if(!safeRole(change.role)||change.kind==='duplicate'&&!safeRole(change.sourceRole??'')||!change.actorRoles.length)return deny('role-outside-ceiling');
 if((change.kind==='assign'||change.kind==='exception')&&!change.affected.length)return deny('missing-target');
 if(change.affected.some(t=>!t.id||t.id===a.id||t.owner!==false||t.qa!==false||!t.roles.length||!t.roles.every(safeRole)))return deny('protected-or-indirect-target');
 let expiry=Math.min(limit.until,op.expiresAt??a.sessionEnd);
 // Checking both sides prevents editing or emptying an over-ceiling role.
 for(const profile of [change.before,change.result])for(const right of profile){
  if(!valid(right)||right.org!==a.org||right.until<=now||right.until>limit.until||catalog.protected(right.permission)||!delegable.has(right.permission)||Object.values(operationPermission).includes(right.permission))return deny('nondelegable-result');
  const d=evaluatePermission(a,right.permission,catalog,now);if(!d.allowed)return d;
  if(right.until>(d.expiresAt??now)||!held.some(e=>contains(e,right))||!limit.rights.some(e=>contains(e,right)))return deny('result-exceeds-authority');
  // Prerequisites themselves must be present in the resulting profile; they
  // are separately checked against the manager and ceiling by this same loop.
  if(catalog.requires(right.permission).some(p=>!profile.some(e=>e.permission===p&&contains(e,{...right,permission:p}))))return deny('missing-delegated-prerequisite');
  expiry=Math.min(expiry,right.until);
 }
 return decision(true,'bounded-delegation','ceiling',[change.role,change.kind],expiry);
}