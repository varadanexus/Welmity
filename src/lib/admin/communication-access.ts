import {allowedPage,pageGrant} from './page-policy';

export const communicationActions={
 'email-accounts.assignments':['email-accounts','Inspect eligible employee mailbox scopes, not content.'],
 'email-accounts.assign':['email-accounts','Assign or revoke matching primary mailboxes after recent sign-in. No self or administrator changes.'],
 'email-accounts.assign_shared':['email-accounts','Manage approved employee/shared mailbox pairs within their read and send ceilings.'],
 'whatsapp-live-contacts.phone':['whatsapp-live-contacts','Show and search verified full phone numbers in Contacts. Does not reveal Inbox numbers or authorize sending.'],
 'whatsapp-live-contacts.profile':['whatsapp-live-contacts','Read encrypted business profile fields for active contacts.'],
 'whatsapp-live-contacts.edit':['whatsapp-live-contacts','Edit business profile fields, not phone or consent.'],
 'whatsapp-live-contacts.convert':['whatsapp-live-contacts','Convert a reviewed unsaved WhatsApp sender into an enrolled contact without granting consent.'],
 'whatsapp-live-contacts.archive':['whatsapp-live-contacts','Archive active recipients without deleting history.'],
 'whatsapp-live-contacts.restore':['whatsapp-live-contacts','List and restore archived recipients without granting consent.'],
 'whatsapp-live-contacts.grant':['whatsapp-live-contacts','Record first consent with evidence.'],
 'whatsapp-live-contacts.reinstate':['whatsapp-live-contacts','Record fresh opt-in after withdrawal or refusal.'],
 'whatsapp-live-contacts.decline':['whatsapp-live-contacts','Record an initial refusal with evidence.'],
 'whatsapp-inbox.send':['whatsapp-inbox','Permit sending only with Reply or Initiate, eligible records and operational release.'],
 'whatsapp-inbox.attach':['whatsapp-inbox','Upload and send validated local media in an eligible reply window.'],
 'whatsapp-live-templates.author':['whatsapp-live-templates','Create and edit your own Utility text drafts.'],
 'whatsapp-live-templates.submit':['whatsapp-live-templates','Submit your own reviewed Utility text drafts for provider approval.'],
 'whatsapp-live-templates.enable':['whatsapp-live-templates','Enable verified fixed Utility text or re-enable a configured Utility revision.'],
 'whatsapp-live-contacts.start':['whatsapp-live-contacts','Open an unassigned thread for an eligible recipient. Does not send.'],
 'whatsapp-operations.increase_budget':['whatsapp-operations','Raise the enforced monthly cap within the approved monthly ceiling.'],
 'whatsapp-operations.resume':['whatsapp-operations','Resume outbound only with active budget and both limits enforced.'],
 'email-inbox.attachments':['email-inbox','List ordinary attachments in the assigned inbox.'],
 'email-inbox.download':['email-inbox','Download bounded inbox attachments.'],
 'email-sent.attachments':['email-sent','List attachments on assigned sent mail.'],
 'email-sent.download':['email-sent','Download bounded sent attachments.'],
 'email-compose.attach':['email-compose','Attach validated local PDF, JPEG or PNG files to new mail.'],
 'email-compose.forward':['email-compose','Forward text from a verified message in an authorized folder.'],
 'email-drafts.view':['email-drafts','Read active EMS drafts for the assigned mailbox.'],
 'email-drafts.create':['email-drafts','Create an EMS draft in the assigned mailbox. No delivery.'],
 'email-drafts.edit':['email-drafts','Edit an active assigned draft.'],
 'email-drafts.search':['email-drafts','Search subject and recipient in assigned EMS folders.'],
 'email-drafts.archive':['email-drafts','Archive an assigned draft, shortening retention to at most seven days.'],
 'email-drafts.trash':['email-drafts','Move an active draft to EMS trash for up to seven days.'],
 'email-archive.view':['email-archive','Read assigned archived drafts, not archived shared templates.'],
 'email-archive.restore':['email-archive','Return an archived draft to Drafts without extending retention.'],
 'email-trash.view':['email-trash','View trashed EMS drafts for the assigned mailbox.'],
 'email-trash.restore':['email-trash','Restore an unexpired trashed draft without extending retention.'],
 'email-accounts.view':['email-accounts','View the assigned mailbox label and plain text signature.'],
 'email-accounts.label':['email-accounts','Change only the assigned mailbox display label.'],
 'email-accounts.signature':['email-accounts','Update the assigned mailbox signature. No credentials or routing changes.'],
 'email-delivery.reports':['email-delivery','Review your own last 30 days of EMS send outcomes, not recipient data.'],
 'whatsapp-inbox.forward':['whatsapp-inbox','Forward retained text between authorized conversations after review. Requires Reply and Send.'],
 'whatsapp-inbox.search':['whatsapp-inbox','Search technical references and retained message history across authorized pages.'],
 'whatsapp-inbox.unsaved':['whatsapp-inbox','List pending inbound contacts within the retained conversation scope. No conversion or sending.'],
 'whatsapp-inbox.unsaved_history':['whatsapp-inbox','Read retained inbound text for pending contacts in scope. No attachments, conversion or sending.'],
 'whatsapp-inbox.status':['whatsapp-inbox','Change the status of an active conversation.'],
 'whatsapp-inbox.archive':['whatsapp-inbox','Archive an eligible conversation without deleting content.'],
 'whatsapp-inbox.reopen':['whatsapp-inbox','List and reopen archived conversations within your scope.'],
 'whatsapp-inbox.recycle':['whatsapp-inbox','Move a conversation and its retained messages to the Recycle Bin.'],
 'whatsapp-inbox.bin':['whatsapp-inbox','List recoverable conversations within your scope.'],
 'whatsapp-inbox.restore':['whatsapp-inbox','Restore an unexpired conversation without extending message retention.'],
 'whatsapp-inbox.phone':['whatsapp-inbox','Reveal the verified full phone number on an eligible conversation.'],
 'whatsapp-inbox.star':['whatsapp-inbox','Star retained messages for your account.'],
 'whatsapp-inbox.pin':['whatsapp-inbox','Pin conversations for your account.'],
 'whatsapp-inbox.notifications':['whatsapp-inbox','Manage personal sound, browser and conversation mute preferences.'],
 'whatsapp-inbox.read_status':['whatsapp-inbox','Mark retained conversation activity read for your account only.'],
 'whatsapp-inbox.all':['whatsapp-inbox','Read all active consented conversations within the released staff inbox.'],
 'whatsapp-inbox.assign':['whatsapp-inbox','Assign an unassigned conversation to eligible staff. Requires all conversations.'],
 'whatsapp-inbox.reassign':['whatsapp-inbox','Transfer an assigned conversation to eligible staff. Requires all conversations.'],
 'whatsapp-inbox.media':['whatsapp-inbox','List retained media on eligible conversations.'],
 'whatsapp-inbox.download':['whatsapp-inbox','Download retained attachments after a fresh conversation check.'],
  'whatsapp-inbox.reply':['whatsapp-inbox','Send a text reply in a verified open service window. Requires Send and released conversation access.'],
  'whatsapp-inbox.initiate':['whatsapp-inbox','Initiate a message on an eligible conversation with an enabled, verified Utility template. Requires Send and operational release.'],
 'whatsapp-live-contacts.view':['whatsapp-live-contacts','Review masked active recipient references, category and consent state.'],
 'whatsapp-live-contacts.enroll':['whatsapp-live-contacts','Register a real encrypted operational recipient without granting consent.'],
 'whatsapp-live-contacts.withdraw':['whatsapp-live-contacts','Record evidence-backed withdrawal of existing consent. Cannot grant consent.'],
 'whatsapp-live-templates.view':['whatsapp-live-templates','Inspect approved live utility text templates, without provider identifiers.'],
 'whatsapp-live-templates.disable':['whatsapp-live-templates','Disable a currently authorized utility template after recent authentication. No approval or enable authority.'],
 'whatsapp-operations.analytics':['whatsapp-operations','Review aggregate daily dispatch outcomes for the last 31 IST dates.'],
 'whatsapp-operations.budget':['whatsapp-operations','Review the current monthly cap, estimate and reservation counts.'],
 'whatsapp-operations.reduce_budget':['whatsapp-operations','Lower or pause the current cap. Cannot raise spending or alter prices.'],
 'whatsapp-operations.controls':['whatsapp-operations','Review outbound release status and daily limits.'],
 'whatsapp-operations.limits':['whatsapp-operations','Tighten daily and per-recipient limits; cannot disable limits.'],
 'whatsapp-operations.stop':['whatsapp-operations','Emergency outbound stop. Does not enable dispatch or recall submitted messages.'],
 'email-inbox.view':['email-inbox','Read messages in the independently assigned primary inbox.'],
 'email-sent.view':['email-sent','Read sent messages in the independently assigned primary mailbox.'],
 'email-compose.send':['email-compose','Send new mail from the independently assigned sender. No attachment or reply access.'],
 'email-inbox.reply':['email-inbox','Submit a reply from the same assigned sender. Requires inbox and send authority.'],
 'email-templates.view':['email-templates','Read shared active business templates, without mailbox or draft access.'],
 'email-templates.create':['email-templates','Create shared business templates.'],
 'email-templates.edit':['email-templates','Revise active shared business templates.'],
 'email-templates.archive':['email-templates','Archive a shared template with shortened retention.'],
 'email-templates.erase':['email-templates','Permanently erase an active shared template.'],
 'whatsapp-campaigns.view':['whatsapp-campaigns','List assigned campaigns and your own drafts within an approved campaign workspace.'],
 'whatsapp-campaigns.create':['whatsapp-campaigns','Create a campaign draft. No send authority.'],
 'whatsapp-campaigns.edit':['whatsapp-campaigns','Edit draft details and category.'],
 'whatsapp-campaigns.rename':['whatsapp-campaigns','Rename an unpublished campaign.'],
 'whatsapp-campaigns.delete':['whatsapp-campaigns','Delete an unpublished campaign.'],
 'whatsapp-campaigns.duplicate':['whatsapp-campaigns','Copy a campaign as a new draft without copying approval.'],
 'whatsapp-campaigns.audience':['whatsapp-campaigns','Browse scoped contacts and audience groups.'],
 'whatsapp-campaigns.recipients':['whatsapp-campaigns','Change direct selections and exclusions.'],
 'whatsapp-campaigns.sources':['whatsapp-campaigns','Attach, remove or refresh group snapshots.'],
 'whatsapp-campaigns.group_create':['whatsapp-campaigns','Create an audience group.'],
 'whatsapp-campaigns.group_edit':['whatsapp-campaigns','Edit a scoped group and its members.'],
 'whatsapp-campaigns.group_duplicate':['whatsapp-campaigns','Duplicate a scoped group.'],
 'whatsapp-campaigns.group_archive':['whatsapp-campaigns','Archive a group.'],
 'whatsapp-campaigns.group_restore':['whatsapp-campaigns','Restore an archived group.'],
 'whatsapp-campaigns.template':['whatsapp-campaigns','Select or clear a scoped campaign template.'],
 'whatsapp-campaigns.map':['whatsapp-campaigns','Change default personalization rules.'],
 'whatsapp-campaigns.override':['whatsapp-campaigns','Set or clear individual personalization values.'],
 'whatsapp-campaigns.timing':['whatsapp-campaigns','Change a timing preference without launching.'],
 'whatsapp-campaigns.assign':['whatsapp-campaigns','Add an eligible campaign collaborator.'],
 'whatsapp-campaigns.reassign':['whatsapp-campaigns','Replace an existing collaborator. Stops affected execution.'],
 'whatsapp-campaigns.unassign':['whatsapp-campaigns','Revoke collaborator access. Stops affected execution.'],
 'whatsapp-campaigns.review':['whatsapp-campaigns','Inspect personalized previews, eligibility and estimated cost.'],
 'whatsapp-campaigns.approve':['whatsapp-campaigns','Approve the exact reviewed snapshot. No launch.'],
 'whatsapp-campaigns.launch':['whatsapp-campaigns','Queue an approved immediate campaign for paid dispatch.'],
 'whatsapp-campaigns.schedule':['whatsapp-campaigns','Authorize scheduled dispatch of an approved campaign.'],
 'whatsapp-campaigns.resume':['whatsapp-campaigns','Resume paused jobs after fresh authorization checks.'],
 'whatsapp-campaigns.analytics':['whatsapp-campaigns','Inspect scoped campaign estimates and outcome analytics.'],
 'whatsapp-campaigns.delivery':['whatsapp-campaigns','Inspect recipient delivery reports and history.'],
 'whatsapp-campaigns.export':['whatsapp-campaigns','Export filtered delivery references and outcomes to CSV.'],
 'whatsapp-campaigns.preferences':['whatsapp-campaigns','Read scoped consent and suppression evidence.'],
 'whatsapp-campaigns.granted':['whatsapp-campaigns','Record evidenced marketing consent.'],
 'whatsapp-campaigns.withdrawn':['whatsapp-campaigns','Withdraw marketing consent.'],
 'whatsapp-campaigns.declined':['whatsapp-campaigns','Record refusal of marketing consent.'],
 'whatsapp-campaigns.blocked':['whatsapp-campaigns','Suppress marketing or all campaigns.'],
 'whatsapp-campaigns.released':['whatsapp-campaigns','Release suppression without granting consent.'],
 'whatsapp-campaigns.enable':['whatsapp-campaigns','Authorize approved campaign template fields.'],
 'whatsapp-campaigns.disable':['whatsapp-campaigns','Revoke campaign template authorization.'],
 'whatsapp-campaigns.controls':['whatsapp-campaigns','Inspect campaign release settings.'],
 'whatsapp-campaigns.configure':['whatsapp-campaigns','Configure campaign processing within enforced quotas.'],
 'whatsapp-campaigns.emergency':['whatsapp-campaigns','Stop all campaign processing.'],
 'whatsapp-campaigns.release':['whatsapp-campaigns','Clear a campaign emergency stop without enabling delivery.'],
 'whatsapp-campaigns.reports':['whatsapp-campaigns','See aggregate delivery outcomes for assigned runs. No recipient records.'],
 'whatsapp-campaigns.pause':['whatsapp-campaigns','Pause assigned runs after recent sign-in. No resume authority.'],
 'whatsapp-campaigns.cancel':['whatsapp-campaigns','Cancel remaining unsubmitted jobs of assigned runs after recent sign-in.'],
 'whatsapp-inbox.assigned':['whatsapp-inbox','Open assigned conversations within WhatsApp. Requires separate staff release and record assignment.']
} as const;
export type CommunicationAction=keyof typeof communicationActions;
export const communicationKeys=Object.keys(communicationActions) as CommunicationAction[];
export const communicationPage=(id:string)=>id.split('-')[0]+'/'+id;
export const communicationGrants=[...new Set([...communicationKeys,...communicationKeys.map(k=>pageGrant(communicationPage(communicationActions[k][0])))])];
export function communicationDependencies(k:string):CommunicationAction[]{
 if(k==='whatsapp-inbox.unsaved_history')return ['whatsapp-inbox.unsaved'];
 if(k==='whatsapp-inbox.restore')return ['whatsapp-inbox.bin'];
 if(k==='whatsapp-inbox.notifications')return ['whatsapp-inbox.read_status'];
 if(k==='whatsapp-inbox.phone'||k==='whatsapp-inbox.search'||k==='whatsapp-inbox.unsaved')return ['whatsapp-live-contacts.view'];
 if(k==='whatsapp-inbox.forward')return ['whatsapp-inbox.reply','whatsapp-inbox.send'];
 if(k==='email-accounts.assign_shared')return ['email-accounts.assignments','email-accounts.assign'];
 if(k==='email-accounts.assign')return ['email-accounts.assignments'];
 if(k==='whatsapp-inbox.reply'||k==='whatsapp-inbox.initiate')return ['whatsapp-inbox.send'];
 if(k==='whatsapp-inbox.attach')return ['whatsapp-inbox.send','whatsapp-inbox.reply'];
 if(k==='whatsapp-live-contacts.start')return ['whatsapp-live-contacts.view','whatsapp-inbox.all','whatsapp-inbox.initiate'];
 if(k==='whatsapp-live-contacts.convert')return ['whatsapp-live-contacts.view','whatsapp-inbox.unsaved'];
 if(k==='whatsapp-live-contacts.edit')return ['whatsapp-live-contacts.view','whatsapp-live-contacts.profile'];
 if(k.startsWith('whatsapp-live-contacts.')&&k!=='whatsapp-live-contacts.view')return ['whatsapp-live-contacts.view'];
 if(k==='whatsapp-live-templates.submit')return ['whatsapp-live-templates.view','whatsapp-live-templates.author'];
 if(k==='whatsapp-live-templates.enable'||k==='whatsapp-live-templates.author')return ['whatsapp-live-templates.view'];
 if(k==='whatsapp-operations.increase_budget')return ['whatsapp-operations.budget'];
 if(k==='whatsapp-operations.resume')return ['whatsapp-operations.controls','whatsapp-operations.budget'];
 if(k==='whatsapp-inbox.download')return ['whatsapp-inbox.media'];
 if(k==='whatsapp-live-templates.disable')return ['whatsapp-live-templates.view'];
 if(k==='whatsapp-inbox.assign'||k==='whatsapp-inbox.reassign')return ['whatsapp-inbox.all'];
 if(k==='whatsapp-operations.reduce_budget')return ['whatsapp-operations.budget'];
 if(k==='whatsapp-operations.limits'||k==='whatsapp-operations.stop')return ['whatsapp-operations.controls'];
 if(k==='email-compose.attach'||k==='email-compose.forward')return ['email-compose.send'];
 if(k==='email-inbox.download')return ['email-inbox.attachments','email-inbox.view'];
 if(k==='email-sent.download')return ['email-sent.attachments','email-sent.view'];
 if(k==='email-inbox.attachments')return ['email-inbox.view'];
 if(k==='email-sent.attachments')return ['email-sent.view'];
 if(k==='email-accounts.label'||k==='email-accounts.signature')return ['email-accounts.view'];
 if(k==='email-archive.restore')return ['email-archive.view','email-drafts.view'];
 if(k==='email-trash.restore')return ['email-trash.view','email-drafts.view'];
 if(k.startsWith('email-drafts.')&&k!=='email-drafts.view')return ['email-drafts.view'];
 if(k.startsWith('whatsapp-campaigns.')&&k!=='whatsapp-campaigns.view'){
  const a=k.split('.')[1];
  const deps:CommunicationAction[]=['whatsapp-campaigns.view'];
  if(['map','override','approve','launch','schedule'].includes(a))deps.push('whatsapp-campaigns.review');
  if(a.startsWith('group_')||['recipients','sources'].includes(a))deps.push('whatsapp-campaigns.audience');
  if(['granted','withdrawn','declined','blocked','released'].includes(a))deps.push('whatsapp-campaigns.preferences');
  if(['configure','release'].includes(a))deps.push('whatsapp-campaigns.controls');
  if(a==='export')deps.push('whatsapp-campaigns.delivery');
  return deps;
 }
 if(k==='email-inbox.reply')return ['email-inbox.view','email-compose.send'];
 if(k.startsWith('email-templates.')&&k!=='email-templates.view')return ['email-templates.view'];
 return [];
}
type Staff={permissions:readonly string[];is_owner:boolean;must_change_password:boolean;qa_account?:boolean};
export function permitsCommunication(a:Staff,k:CommunicationAction):boolean{
 if(a.must_change_password||a.qa_account)return false;
 return a.is_owner||a.permissions.includes(k)&&allowedPage(a,communicationPage(communicationActions[k][0]))&&communicationDependencies(k).every(key=>permitsCommunication(a,key));
}
export function staffCommunicationPage(a:Staff & {whatsapp_staff_read?:boolean},id:string){
 // A released read plan controls record access, not whether the role has a page.
 if(id==='whatsapp-live-contacts')return permitsCommunication(a,'whatsapp-live-contacts.view');
 if(id==='whatsapp-inbox')return permitsCommunication(a,'whatsapp-inbox.all')||assignedInboxAccess(a);
 return communicationKeys.some(k=>communicationActions[k][0]===id&&permitsCommunication(a,k));
}
export function assignedInboxAccess(a:Staff){
 return !a.is_owner&&allowedPage(a,'whatsapp-assigned')&&permitsCommunication(a,'whatsapp-inbox.assigned');
}
