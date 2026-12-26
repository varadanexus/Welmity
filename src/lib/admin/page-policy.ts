// This role overlay can only narrow the pre-existing domain policy. Legacy roles have no marker.
export const explicitPages='pages.explicit';
export const summaryPages={email:'email/summary','amity-ai':'amity-ai/summary'} as const;
export const personalPages=["account","email-verification","mobile-verification","security","security/activity","security/alerts","security/alert-policy","security/auto-alerts","security/authenticator","security/devices","security/mfa","security/mfa/recovery-codes","security/sessions","whatsapp-assigned"] as readonly string[];
export const staticPages=[...personalPages,'security/role-policies','security/session-policies'];
export const pageGrant=(key:string)=>'page:'+key+'.open';
export function allowedPage(actor:{is_owner:boolean;qa_account?:boolean;permissions:readonly string[]},key:string){return actor.is_owner||actor.qa_account===true||!actor.permissions.includes(explicitPages)||actor.permissions.includes(pageGrant(key));}
