import {communicationActions,type CommunicationAction} from './communication-access';
import {modules} from './modules';
import {operationDescriptions} from './delegated-operations';
import {assignableIds as assignable, prerequisites as dependencies,pageDefault,roleDependencies} from './access-registry';
export {assignable,dependencies};
export {evaluateDelegation} from './authorization-delegation';
export {exceptionIds as exceptionKeys} from './access-registry';
const human=(s:string)=>s.replace(/[-_]/g,' ').replace(/^./,c=>c.toUpperCase());
export function permissionName(p:string){
 if(p==='translations.languages')return 'Translations · Manage languages';
 if(p==='clinical-editorial.write')return 'Clinical Editorial · Edit and submit';
 if(p==='clinical-editorial.withdraw')return 'Clinical Editorial · Withdraw or suspend';
 const [id,act]=p.split('.');if(id.startsWith('page:'))return 'Open '+id.slice(5).split('/').map(human).join(' / ');
 if(p==='pages.explicit')return 'Restrict access to selected pages';if(p==='account.view_own_access')return 'View own effective access';
 if(!act)return 'Existing permission';
 if(p==='cases.update')return 'Patient coordination · Legacy updates (stage, closure and review)';
 if(act==='selected')return `${human(id)} · Limit to selected operations`;
 if(act==='financial')return `${human(id)} · View financial details`;
 if(id==='hospitals'&&act?.startsWith('file-'))return `Hospital files · ${human(act.slice(5))}`;
 const labels:Record<string,string>={document_ops:'Documents',campaign_ops:'Campaigns',staff_admin:'Staff administration',staff_duty:'Staff duties',workspace_summary:'Workspace overview','whatsapp-live-contacts':'WhatsApp Contacts','whatsapp-live-templates':'WhatsApp Templates','whatsapp-inbox':'WhatsApp Inbox'};
 return `${labels[id]??modules.find(m=>m[0]===id)?.[1]??human(id)} · ${act==='explicit'?'Limit operations to selected actions':human(act)}`;
}
export function grantDescription(k:string){
 if(Object.hasOwn(communicationActions,k))return communicationActions[k as CommunicationAction][1];
 if(Object.hasOwn(operationDescriptions,k))return operationDescriptions[k];
 const [id,act]=k.split('.'),name=modules.find(m=>m[0]===id)?.[1]??human(id);
 if(act==='selected')return 'Apply the individual operation choices within existing record restrictions. Clearing this restores the legacy role policy.';
 if(id.startsWith('org_')){if(id==='org_chart')return 'View the full dated reporting chart, including position, unit, occupant and manager labels. Does not open the underlying registers.';if(id==='org_overview')return 'View organization-wide staffing counts and unit distribution. Requires the underlying register reads; recent changes also require history access.';if(id==='org_change_events')return 'Read audited changes only for registers this role may read.';const subject=human(id.slice(4));return `${({read:'Read records in',create:'Create records in',revise:'Change editable fields in',close:'Close an effective term in'} as Record<string,string>)[act]} ${subject}. ${act==='create'&&id==='org_memberships'?'Includes active staff name lookup. ':''}Does not grant role administration.`;}
 if(k==='workspace_summary.mail_counts')return 'Read organization-wide email preparation and mailbox counts only. No addresses, message contents, delivery or provider access.';
 if(k==='workspace_summary.ai_config')return 'Read the current AI configuration revision, routing mode and pause state. No edit, rollback or provider operation.';
 if(k==='staff_profile.rename')return 'Change only the display name of a strictly subordinate non-QA employee with no individual permission terms; requires directory access and recent sign-in.';
 if(k==='campaign_ops.draft_metadata')return 'Revise the name and description of a resource-authorized draft before launch, against its reviewed revision. No content, audience or delivery authority.';
 if(k==='staff_sessions.revoke')return 'End sessions of a different non-QA employee with a strictly subordinate role and no individual privilege exception. Requires recent sign-in and directory access.';
 if(id==='campaign_ops')return ({view:'See names, status and authorization holds of the latest 100 resource-authorized campaign runs. No recipients or message content.',pause:'Pause a reviewed resource-authorized campaign. Requires recent sign-in. Does not recall submitted messages.',cancel:'Cancel remaining eligible jobs in a reviewed resource-authorized campaign. Requires recent sign-in; cannot recall accepted messages.',reports:'See aggregate job outcomes for an authorized campaign with separate report scope, without access to recipient identifiers or export.'} as Record<string,string>)[act];
 if(k==='document_ops.explicit')return 'Restrict delegated document requests to the selected operations. Removing this restriction restores the existing folder and mailbox policy.';
 if(k.startsWith('document_ops.'))return `Allow the ${act.replaceAll('-',' ')} operation only within existing delegated folder and mailbox authority. Does not establish provider access.`;
 if(k==='pages.explicit')return 'Narrow ordinary domain access to individually selected pages. Removing this restriction restores legacy page access.';
 if(id.startsWith('page:'))return 'Include this page in an explicit allowlist. Existing domain access is still required; this does not grant API or record access.';
 if(k==='account.view_own_access')return 'Inspect the signed-in account’s effective grants, not another staff member’s profile.';
 if(!assignable.includes(k))return 'Reserved to the owner. Selecting other grants cannot delegate this operation.';
 if(k==='amity-analytics.read')return 'Read seven-day aggregate conversation and test-enquiry counts; no transcripts, identities or controls.';
 if(k==='amity-conversion.read')return 'Read seven-day conversion counts by cohort; no individual lead records or provider calls.';
 if(k==='users.read')return 'Read the staff register. Mobile numbers and session indicators remain owner-only.';
 if(k==='roles.read')return 'Read the roles register without creating, changing or assigning roles.';
 if(act==='view_all')return `Read ${name.toLowerCase()} across assignments rather than only assigned records.`;
 if(act==='view_assigned')return `Read assigned ${name.toLowerCase()} without granting access to all assignments.`;
 const actions:Record<string,string>={read:'Read records',write:'Save records',verify:'Verify records',publish:'Publish',assign:'Assign records',reassign:'Change existing assignments',update:'Update records',followups:'Manage follow-ups',notes:'Manage notes',convert:'Convert leads',export:'Export data',reports:'View reports',audit:'View activity and audit records',settings:'Access settings'};
 return `${actions[act]??human(act)}: ${name}. Other operation and record checks still apply.`;
}
export function selection(value:string[],keys:string[],on:boolean){
 const s=new Set(value),seen=new Set<string>();
 const caseActions=['cases.stage','cases.review','cases.close'];
 // Only migrate a legacy role when its coordination actions are edited.
 if(keys.includes('cases.update'))keys=[...new Set(keys.flatMap(k=>k==='cases.update'?caseActions:[k]))];
 if(keys.some(k=>caseActions.includes(k))&&s.delete('cases.update'))for(const k of caseActions)s.add(k);
 if(on)for(const k of keys)if(assignable.includes(k))s.add(k);
 function visit(k:string){
  if(seen.has(k)||!assignable.includes(k))return;
  seen.add(k);
  if(on){
   s.add(k);
   if(k.startsWith('page:')){const read=pageDefault(k,s);if(read)visit(read)}
   roleDependencies(k,s).forEach(visit);
  }
  else {
   const before=new Set(s);s.delete(k);
   for(const x of s)if(roleDependencies(x,s).some(d=>!s.has(d)&&(d===k||!roleDependencies(x,before).includes(d))))visit(x);
  }
 }
 if(on)for(const k of keys)if(k.startsWith('page:')&&assignable.includes(k)){
  const read=pageDefault(k,s);if(read)visit(read);
 }
 keys.forEach(visit);
 if(on&&keys.includes('pages.explicit'))for(const k of s)visit(k);
 return [...s];
}