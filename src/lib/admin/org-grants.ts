import {registers,register} from './organization';
export type OrgActor={is_owner:boolean;permissions:string[];qa_account?:boolean;must_change_password:boolean};
export function orgActions(view:string){
 if(!register(view))return ['overview','chart'].includes(view)?['read']:[];
 if(view==='change_events')return ['read'];
 return ['read','create',...(['memberships','positions','manager_terms','reporting_edges','leadership_terms'].includes(view)?[]:['revise']),...(view==='profiles'?[]:['close'])];
}
export const orgKeys=(view:string)=>orgActions(view).map(a=>'org_'+view+'.'+a);
export const orgGrants=[...Object.keys(registers),'overview','chart'].flatMap(orgKeys);
export const overviewReads=Object.keys(registers).filter(k=>k!=='change_events').map(k=>'org_'+k+'.read');
export function orgAllows(a:OrgActor,v:string,op='read'){return !a.qa_account&&!a.must_change_password&&orgActions(v).includes(op)&&(a.is_owner||a.permissions.includes('org_'+v+'.'+op)&&(op==='read'||a.permissions.includes('org_'+v+'.read'))&&(v!=='overview'||overviewReads.every(k=>a.permissions.includes(k))));}