import {productionTotp} from './security-environment';
// Fixed labels, never accept arbitrary message content or recipients from a client.
export const extraSecurityEvents={
 device_unrecognized_login:'Sign-in without current browser recognition',
 mfa_activated:'Authenticator protection activated',
 mfa_deactivated:'Authenticator protection deactivated',
 mfa_challenge_exhausted:'Second-factor verification attempt limit reached',
 device_registered:'Browser recognition registered',
 device_removed:'Browser recognition removed and linked sessions ended',
 session_revoked_other:'Another active session ended',
 session_revoked_others:'Other active sessions ended',
 mfa_role_policy_changed:'Owner updated your MFA role policy',
 session_role_policy_changed:'Owner updated your session duration policy'
} as const;
export type ExtraSecurityEvent=keyof typeof extraSecurityEvents;
export const extraSecurityKinds=Object.keys(extraSecurityEvents) as ExtraSecurityEvent[];
export function isExtraSecurityEvent(v:unknown):v is ExtraSecurityEvent{return typeof v==='string'&&Object.hasOwn(extraSecurityEvents,v);}
export const alertPriorities:Record<ExtraSecurityEvent,'Critical'|'High'|'Normal'>={device_unrecognized_login:'High',mfa_activated:'High',mfa_deactivated:'Critical',mfa_challenge_exhausted:'High',device_registered:'Normal',device_removed:'High',session_revoked_other:'Normal',session_revoked_others:'Normal',mfa_role_policy_changed:'High',session_role_policy_changed:'High'};
export const dailyManualAlertLimit=3;
export function alertCentreEnabled(env:Record<string,string|undefined>){return productionTotp(env)&&(env.WELMITY_ADMIN_ALERT_CENTRE_ENABLED??'true')==='true'||env.NODE_ENV==='development'&&env.WELMITY_ADMIN_ORIGIN==='http://localhost:3000'&&env.WELMITY_ADMIN_MFA_ENFORCEMENT_ENABLED==='true'&&env.WELMITY_ADMIN_ALERT_CENTRE_ENABLED==='true';}
export function alertDeliveryRequested(env:Record<string,string|undefined>){return alertCentreEnabled(env)&&env.WELMITY_ADMIN_ALERT_CENTRE_EMAIL_ENABLED==='true';}
export function validAlertId(v:unknown):v is string{return typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);}
export type SecurityNoticeKind = 'password_changed' | 'password_recovered_email' | 'password_recovered_whatsapp' | 'mfa_recovery_codes_generated' | 'mfa_recovery_code_used' | ExtraSecurityEvent;
export type SecurityNotice = {userId:string;email:string;eventId:string;kind:SecurityNoticeKind;at:string};
export function noticeEnabled(env:Record<string,string|undefined>,email:string,verified:boolean,owner:boolean):boolean {
  return (productionTotp(env)||env.NODE_ENV==='development'&&env.WELMITY_ADMIN_ORIGIN==='http://localhost:3000'&&!owner&&email===env.WELMITY_ADMIN_OTP_TEST_EMAIL) && env.WELMITY_ADMIN_SECURITY_NOTICES_ENABLED==='true' && env.WELMITY_EMAIL_ENABLED==='true' && verified && email.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !/@(?:example\.(?:com|net|org)|[^@]*\.(?:invalid|test|localhost)|localhost)$/i.test(email);
}
export function buildSecurityNotice(kind:SecurityNoticeKind,at:string,eventId:string,automatic=false) {
  const labels={...extraSecurityEvents,password_changed:'Password changed from account settings',password_recovered_email:'Password reset via email OTP',password_recovered_whatsapp:'Password reset via WhatsApp OTP',mfa_recovery_codes_generated:'Emergency recovery codes generated or replaced',mfa_recovery_code_used:'Emergency recovery code used to sign in'};
  if(!Object.hasOwn(labels,kind)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(at)||!Number.isFinite(Date.parse(at))||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(eventId))throw Error('Invalid security event');
  const label=labels[kind],when=at.replace('T',' ').slice(0,19)+' UTC';
  const recovery=kind==='mfa_recovery_codes_generated'||kind==='mfa_recovery_code_used';
  const additional=isExtraSecurityEvent(kind);
  const heading=additional?label:recovery?(kind==='mfa_recovery_codes_generated'?'Your recovery codes were generated':'A recovery code was used'):'Your password was updated';
  const summary=additional?(automatic?'This security event was recorded for your WELMITY administrator account. Your automatic security notification policy requested this alert.':'This security event was recorded for your WELMITY administrator account. You requested a copy of this event by email.'):recovery?(kind==='mfa_recovery_codes_generated'?'A new set of emergency recovery codes was created. Any previous codes are invalid.':'A single-use emergency recovery code was used to complete administrator sign-in.'):'A password update was completed for your WELMITY administrator account.';
  const subject=additional?'WELMITY security alert: '+label.toLowerCase():recovery?'WELMITY security alert: '+heading.toLowerCase():'WELMITY security alert: your password was updated';
  const advice='If you did not make this change, contact your authorized WELMITY administrator immediately using your usual trusted contact method. Do not share passwords or verification codes.';
  const textbody=`WELMITY — Account security\n\n${additional||recovery?summary:'Your administrator password was updated.'}\nEvent: ${label}\nTime: ${when}\nReference: ${eventId}\n\n${advice}\n\nBeyond Borders. Closer to Care.\nWelmity, a brand of Varada Nexus Private Limited.\nhttps://www.welmity.com`;
  const htmlbody=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${subject}</title></head><body style="margin:0;background:#F6FAFA;color:#0B2D4A;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6FAFA"><tr><td align="center" style="padding:28px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #DCE7E8;border-radius:12px"><tr><td bgcolor="#FFFFFF" style="padding:26px 30px;border-top:5px solid #0B2D4A;border-bottom:4px solid #008C8A"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:290px;background:#FFFFFF;border:1px solid #DCE7E8;border-radius:12px"><tr><td bgcolor="#FFFFFF" style="padding:12px"><img src="cid:welmity-brand-logo" width="260" alt="WELMITY" height="45" style="display:block;width:260px;max-width:100%;height:auto;min-height:24px;border:0;background-color:#FFFFFF;color:#0B2D4A;font-size:24px;font-weight:bold"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="font-size:14px;line-height:20px;letter-spacing:1.6px;color:#0B2D4A;padding-top:5px">Beyond Borders. Closer to Care.</td></tr></table></td></tr></table></td></tr><tr><td style="padding:30px"><div style="font-size:11px;letter-spacing:2px;color:#007A78;font-weight:bold">WELMITY · ACCOUNT SECURITY</div><h1 style="font-size:24px;line-height:32px;margin:12px 0 14px">${heading}</h1><p style="font-size:15px;line-height:24px;color:#475569">${summary}</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="background:#EAF7F5;border:1px solid #CFEDE9;border-radius:10px;padding:18px;font-size:14px;line-height:23px"><strong>Event</strong><br>${label}<br><strong>Time</strong><br>${when}<br><strong>Reference</strong><br><span style="overflow-wrap:anywhere;font-size:12px">${eventId}</span></td></tr></table><p style="font-size:14px;line-height:22px;color:#475569">${advice}</p></td></tr><tr><td style="padding:22px 30px;background:#F6FAFA;border-top:1px solid #DCE7E8;font-size:12px;line-height:19px;color:#475569"><strong style="color:#0B2D4A">Welmity</strong><br>A brand of Varada Nexus Private Limited.<br><a href="https://www.welmity.com" style="color:#007A78">www.welmity.com</a><br>Automated transactional security notification.</td></tr></table></td></tr></table></body></html>`;
  return {subject,textbody,htmlbody};
}
