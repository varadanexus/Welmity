export const templateCatalog=[
 {key:'welcome',title:'Welcome acknowledgement',category:'Enquiry',version:1,body:'Thank you for contacting WELMITY. Your test reference is {{reference}}. Our coordination team is here to help.'},
 {key:'callback',title:'Callback coordination',category:'Enquiry',version:1,body:'We have noted your callback request. Your test reference is {{reference}}. Please use the WELMITY contact page for coordination.'},
 {key:'follow_up',title:'General follow-up',category:'Coordination',version:1,body:'Hello from WELMITY. We are following up on your test reference {{reference}}. Let us know if you need help with the next coordination step.'},
 {key:'partner_intro',title:'Partner introduction',category:'Partnership',version:1,body:'Greetings from WELMITY. Thank you for your interest in working with us. Our partnership team can assist with the next steps. Test reference: {{reference}}.'},
 {key:'closure',title:'Enquiry closure',category:'Coordination',version:1,body:'Thank you for connecting with WELMITY. This test coordination thread can be closed. Reference: {{reference}}. You are welcome to contact us again.'},
] as const;
export type TemplateKey=typeof templateCatalog[number]['key'];
export function templateDefinition(key:unknown){return templateCatalog.find(t=>t.key===key);}
export function renderTestTemplate(key:unknown,reference:unknown,version=1):string|null{
 const item=templateDefinition(key);
 if(!item||version!==item.version||typeof reference!=='string'||!/^WA-CT-[A-F0-9]{12}$/.test(reference))return null;
 return item.body.replace('{{reference}}',reference);
}
export type TestTemplate={template_key:TemplateKey;enabled:boolean;revision:number;updated_at:string};
export type TestDraft={id:string;conversation_id:string;template_key:TemplateKey;template_revision:number;template_version:number;created_at:string;contact_reference:string};
export type ComposerSnapshot={available:boolean;templates:TestTemplate[];drafts:TestDraft[];deliveryEnabled:false};
