import {communicationActions,permitsCommunication,type CommunicationAction} from './communication-access';

export const whatsappPages=[
 {id:'whatsapp-inbox',label:'Inbox',title:'WhatsApp Inbox',icon:'whatsapp',group:'WhatsApp operations',description:'Manage live customer conversations, verified service windows and operational messaging.'},
 {id:'whatsapp-live-contacts',label:'Contacts',title:'Contacts',icon:'contact-directory',group:'WhatsApp operations',description:'Contact directory, profiles and communication consent.'},
 {id:'whatsapp-live-templates',label:'Templates',title:'WhatsApp Templates',icon:'cms',group:'WhatsApp operations',description:'Review Twilio content and WhatsApp approval history.'},
 {id:'whatsapp-campaigns',label:'Campaigns',title:'Campaigns',icon:'whatsapp-campaigns',group:'WhatsApp operations',description:'Prepare campaign drafts and reusable audience groups.'},
 {id:'whatsapp-contacts',label:'Test Contacts',title:'Test Contacts',icon:'contact-directory',group:'Test Workspace',description:'Create and search generated test contact references.'},
 {id:'whatsapp-history',label:'Test History',title:'Test Message History',icon:'audit',group:'Test Workspace',description:'Review synthetic incoming and outbound records, delivery states and audit activity.'},
 {id:'whatsapp-templates',label:'Test Templates',title:'Test Message Templates',icon:'cms',group:'Test Workspace',description:'Enable reusable test templates and preview synthetic message drafts.'},
 {id:'whatsapp-settings',label:'Twilio Settings',title:'Twilio Settings',icon:'settings',group:'Configuration',description:'Inspect local configuration and optional read-only provider verification.'},
 {id:'whatsapp-consent',label:'Test Consent',title:'Test Consent & Privacy',icon:'security',group:'Test Workspace',description:'Manage test coordination permission, withdrawal and consent history.'},
 {id:'whatsapp-operations',label:'Operations Control',title:'Operations Control',icon:'settings',group:'Configuration',description:'Manage operational messaging controls, approved templates and dispatch limits.'},
 {id:'whatsapp-recipients',label:'Operational Recipients',title:'Operational Recipients',icon:'contact-directory',group:'Configuration',description:'Manage encrypted operational recipients, consent and archiving.'}
,
 {id:'whatsapp-test-inbox',label:'Test Inbox',title:'WhatsApp Test Inbox',icon:'whatsapp',group:'Test Workspace',description:'Simulate conversations and messaging without contacting the provider.'}
] as const;
export const whatsappPage=(id:string)=>whatsappPages.find(p=>p.id===id);
export const whatsappPageHref=(id:string)=>'/admin/workspaces/whatsapp'+(whatsappPage(id)?'?page='+encodeURIComponent(id):'');
export const canAccessWhatsApp=(actor:{is_owner:boolean;must_change_password:boolean})=>actor.is_owner&&!actor.must_change_password;
export function canAccessWhatsAppPage(actor:{is_owner:boolean;must_change_password:boolean;qa_account?:boolean;permissions:readonly string[]},page:string){
 if(actor.must_change_password||actor.qa_account)return false;
 if(actor.is_owner)return true;
 return (Object.keys(communicationActions) as CommunicationAction[]).some(k=>communicationActions[k][0]===page&&permitsCommunication(actor,k));
}
