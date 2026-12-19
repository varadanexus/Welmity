export type RolePlan={assignable:boolean;readAssigned:boolean;manageAssigned:boolean;sendTemplate:boolean;sendFreeform:boolean};
export type RolePermission=RolePlan&{id:string;name:string;revision:number;readReleased?:boolean;releaseVersion?:number};
export type RoleSnapshot={ok:true;delegatedAccess:false;staffReadEnabled?:boolean;roles:RolePermission[];hasMore:boolean};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export const roleId=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function validRolePlan(v:unknown):v is RolePlan{
 if(!record(v))return false;
 const p=v as unknown as RolePlan;
 return [p.assignable,p.readAssigned,p.manageAssigned,p.sendTemplate,p.sendFreeform].every(x=>typeof x==='boolean')
 &&(!p.readAssigned||p.assignable)&&(!(p.manageAssigned||p.sendTemplate||p.sendFreeform)||p.readAssigned);
}
export function validRoleSnapshot(v:unknown):v is RoleSnapshot{
 return record(v)&&v.ok===true&&v.delegatedAccess===false&&(v.staffReadEnabled===undefined||typeof v.staffReadEnabled==='boolean')&&typeof v.hasMore==='boolean'&&Array.isArray(v.roles)&&v.roles.length<=200
 &&v.roles.every(r=>record(r)&&roleId(r.id)&&typeof r.name==='string'&&r.name.length>0&&typeof r.revision==='number'&&Number.isInteger(r.revision)&&r.revision>=0&&r.revision<=2147483647&&(r.readReleased===undefined||typeof r.readReleased==='boolean')&&(r.releaseVersion===undefined||(typeof r.releaseVersion==='number'&&Number.isInteger(r.releaseVersion)&&r.releaseVersion>=0&&r.releaseVersion<=2147483647))&&validRolePlan(r))
 &&new Set(v.roles.map(r=>r.id)).size===v.roles.length;
}
export function changeRolePlan(plan:RolePlan,key:keyof RolePlan,value:boolean):RolePlan{
 const next={...plan,[key]:value};
 if(!next.assignable)next.readAssigned=false;
 if(!next.readAssigned){next.manageAssigned=false;next.sendTemplate=false;next.sendFreeform=false;}
 return next;
}
