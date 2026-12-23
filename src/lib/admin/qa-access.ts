// Called with the database session actor and a server-selected operation only.
export const isQaSession=(value:unknown):boolean=>typeof value==='string'&&/^QA\.[\w-]{43}$/.test(value);
export const sessionLookupInput=(value:string)=>isQaSession(value)?'welmity:qa:session:v1:'+value:value;
type SessionActor={qa_account?:boolean;qa_status?:string;qa_mfa_exempt?:boolean;is_owner:boolean;must_change_password:boolean;permissions?:string[]};
const qaGrants=[
 ['leads.view_assigned'],
 ['leads.view_assigned','leads.update','leads.followups','leads.notes','leads.convert','cases.view_assigned','cases.update'],
 ['leads.view_all','leads.assign','leads.reassign','leads.update','leads.followups','leads.notes','leads.convert','leads.export','leads.reports','leads.audit','cases.view_all','cases.assign','cases.update']
];
export function qaPasswordEligible(a:SessionActor){
 const grants=a.permissions;
 return a.qa_account===true&&a.qa_status==='active'&&a.qa_mfa_exempt===false&&a.is_owner===false&&
  typeof a.must_change_password==='boolean'&&Array.isArray(grants)&&
  qaGrants.some(allowed=>allowed.length===grants.length&&allowed.every(p=>grants.includes(p)));
}
export function qaAccessAllowed(a:SessionActor,operation:'identity'|'password'|'leads'|'other'){
 if(a.qa_account===false)return true;
 if(!qaPasswordEligible(a))return false;
 return operation==='identity'||operation==='password'||(operation==='leads'&&!a.must_change_password);
}