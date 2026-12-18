export const whatsappPages=[
 {id:'whatsapp-inbox',label:'Inbox',title:'WhatsApp Inbox',icon:'whatsapp',group:'WhatsApp operations',description:'Browse test threads, simulate incoming events, manage unread state and conversation status.'},
 {id:'whatsapp-contacts',label:'Contacts',title:'WhatsApp Contacts',icon:'contact-directory',group:'WhatsApp operations',description:'Create and search generated test contact references.'},
 {id:'whatsapp-history',label:'Message History',title:'Message History',icon:'audit',group:'WhatsApp operations',description:'Review synthetic incoming and outbound records, delivery states and audit activity.'},
 {id:'whatsapp-templates',label:'Templates',title:'Message Templates',icon:'cms',group:'WhatsApp operations',description:'Enable reusable test templates and preview synthetic message drafts.'},
 {id:'whatsapp-settings',label:'Twilio Settings',title:'Twilio Settings',icon:'settings',group:'Configuration',description:'Inspect local configuration and optional read-only provider verification.'},
 {id:'whatsapp-consent',label:'Consent & Privacy',title:'Consent & Privacy',icon:'security',group:'Configuration',description:'Manage test coordination permission, withdrawal and consent history.'},
 {id:'whatsapp-operations',label:'Operations Control',title:'Operations Control',icon:'settings',group:'Configuration',description:'Prepare operational templates and planned dispatch limits while live messaging stays locked OFF.'},
 {id:'whatsapp-recipients',label:'Operational Recipients',title:'Operational Recipients',icon:'contact-directory',group:'Configuration',description:'Rehearse encrypted recipient enrollment, permission lifecycle and archiving without real contact data.'}
] as const;
export const whatsappPage=(id:string)=>whatsappPages.find(p=>p.id===id);
export const whatsappPageHref=(id:string)=>'/admin/workspaces/whatsapp'+(whatsappPage(id)?'?page='+encodeURIComponent(id):'');
export const canAccessWhatsApp=(actor:{is_owner:boolean;must_change_password:boolean})=>actor.is_owner&&!actor.must_change_password;
