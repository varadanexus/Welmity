import {decision,effectiveSessionDecision,type Identity} from './authorization-engine';
import {allowedPage,summaryPages} from './page-policy';
// Presentation can consult these mappings, but only the current server session authorizes requests.
const entries = [
 ['Contact Directory','directory-query','business_labels','directory_projection.business_labels'],
 ['Security Governance','security-governance','overview','security_governance.overview'],
 ['Security Governance','security-governance','directory','security_governance.review'],
 ['Security Governance','security-governance','inspect','security_governance.review'],
 ['Security Governance','security-governance','register','security_governance.review'],
 ['Security Governance','security-governance','review','security_governance.review'],
 ['Security Governance','security-governance','events','security_governance.monitor'],
 ['Email','email-preparation-save','draft','email_preparation.draft'],
 ['Email','email-preparation-save','template','email_preparation.template'],
 ['AMITY AI','pause-ai-routing','','amity_enterprise.pause'],
 ['AMITY AI','workspace-summary','ai_config','workspace_summary.ai_config'],
 ['Email','workspace-summary','mail_counts','workspace_summary.mail_counts'],
] as const;
export const operationContracts=entries.map(([workspace,action,operation,permission])=>({workspace,action,operation,permission}));
export function operationDecision(actor:Identity,action:string,operation:string){
 const contract=operationContracts.find(e=>e.action===action&&e.operation===operation);
 if(contract&&action==='security-governance'&&!allowedPage(actor,'security'))return decision(false,'page-restriction','none',['security']);
 if(contract&&(action==='workspace-summary'||action==='pause-ai-routing')){
  const page=contract.workspace==='Email'?summaryPages.email:summaryPages['amity-ai'];
  if(!allowedPage(actor,page))return decision(false,'page-restriction','none',[page]);
 }
 return contract?effectiveSessionDecision(actor,contract.permission):decision(false,'unregistered-operation');
}
export function allowsOperation(actor:Identity,action:string,operation:string){
 return operationDecision(actor,action,operation).allowed;
}