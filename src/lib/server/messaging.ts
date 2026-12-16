import { Buffer } from 'node:buffer';

// Server-side provider primitives. Do not import into client components or expose
// through an unauthenticated endpoint. The synthetic portal never calls these.
// A future production auth flow must bind challenges to accounts and sessions,
// enforce rate limits and consent, and verify eligibility before calling these.
if (typeof window !== 'undefined') throw new Error('Server-only module');

function env(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing configuration: ${name}`);
  return value;
}
function enabled(name: string) {
  if (process.env[name] !== 'true') throw new Error('Live delivery is disabled.');
}
function sid(name: string, prefix: string) {
  const value = env(name);
  if (!new RegExp(`^${prefix}[a-fA-F0-9]{32}$`).test(value)) throw new Error(`Invalid configuration: ${name}`);
  return value;
}
function phone(value: string) {
  if (!/^\+[1-9]\d{7,14}$/.test(value)) throw new Error('Invalid international mobile number.');
  // Twilio Verify documents SMS fallback for India; do not request it here.
  if (value.startsWith('+91')) throw new Error('WhatsApp Verify is unavailable for Indian numbers in this integration.');
  if (/^\+120255501\d{2}$/.test(value)) throw new Error('Fictional numbers cannot receive live OTPs.');
  return value;
}
async function verifyPost(path: 'Verifications' | 'VerificationCheck', data: Record<string,string>) {
  enabled('WELMITY_WHATSAPP_ENABLED');
  const service = sid('WELMITY_TWILIO_VERIFY_SERVICE_SID', 'VA');
  const account = sid('WELMITY_TWILIO_ACCOUNT_SID', 'AC');
  const key = sid('WELMITY_TWILIO_API_KEY_SID', 'SK');
  const auth = Buffer.from(`${key}:${env('WELMITY_TWILIO_API_KEY_SECRET')}`).toString('base64');
  const r = await fetch(`https://verify.twilio.com/v2/Services/${service}/${path}`, {
    method: 'POST', headers: {Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams(data), redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000)
  });
  if (!r.ok) throw new Error(`Twilio Verify request failed (HTTP ${r.status}).`);
  const v = await r.json() as {sid?:unknown;status?:unknown;channel?:unknown;account_sid?:unknown;service_sid?:unknown;to?:unknown;valid?:unknown};
  if (v.account_sid !== account || v.service_sid !== service) throw new Error('Unexpected verification account or service.');
  return v;
}
export async function requestWhatsAppOtp(to: string): Promise<{verificationSid: string}> {
  const target = phone(to);
  const v = await verifyPost('Verifications', {To: target, Channel:'whatsapp'});
  if (v.to !== target || v.channel !== 'whatsapp' || v.status !== 'pending' || typeof v.sid !== 'string' || !/^VE[a-fA-F0-9]{32}$/.test(v.sid)) throw new Error('Unexpected verification response.');
  return {verificationSid:v.sid};
}
export async function checkWhatsAppOtp(verificationSid: string, code: string): Promise<boolean> {
  if (!/^VE[a-fA-F0-9]{32}$/.test(verificationSid) || !/^\d{6}$/.test(code)) return false;
  // The caller must retrieve the SID from its own account-bound challenge store.
  const v = await verifyPost('VerificationCheck', {VerificationSid:verificationSid, Code:code});
  return v.sid === verificationSid && v.status === 'approved' && v.valid === true && v.channel === 'whatsapp';
}
// Fixed public brand image only: no tracking pixel, recipient-specific URL or private patient data.
export const EMAIL_LOGO_URL = 'https://www.welmity.com/brand/welmity-email-logo.png';
export function buildEmailOtp(code:string): {subject:string;textbody:string;htmlbody:string} {
  if (!/^\d{6}$/.test(code)) throw new Error('Invalid verification code.');
  const subject='Your WELMITY verification code';
  const textbody=`WELMITY — Secure access\n\nYour WELMITY verification code is ${code}. It expires in 5 minutes. Do not share this code. If you did not request it, disregard this message.\n\nBeyond Borders. Closer to Care.\nWelmity, a brand of Varada Nexus Private Limited.\nhttps://www.welmity.com`;
  const htmlbody=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${subject}</title></head><body style="margin:0;background:#F6FAFA;color:#0B2D4A;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6FAFA"><tr><td align="center" style="padding:28px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #DCE7E8;border-radius:12px;overflow:hidden"><tr><td style="background:#FFFFFF;padding:26px 30px 23px;border-top:5px solid #0B2D4A;border-bottom:4px solid #008C8A"><img src="${EMAIL_LOGO_URL}" width="260" alt="WELMITY" style="display:block;width:260px;max-width:100%;height:auto;border:0;color:#0B2D4A;font-size:24px;font-weight:bold"><table role="presentation" width="260" cellpadding="0" cellspacing="0" style="width:260px;max-width:100%;table-layout:fixed"><tr><td align="center" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:20px;letter-spacing:1.6px;color:#0B2D4A;padding-top:5px;text-align:center">Beyond Borders. Closer to Care.</td></tr></table></td></tr><tr><td style="padding:30px"><div style="font-size:11px;letter-spacing:2px;color:#007A78;font-weight:bold">SECURE ACCESS</div><h1 style="font-size:24px;line-height:32px;margin:12px 0 14px">Your verification code</h1><p style="font-size:15px;line-height:24px;color:#475569;margin:0 0 20px">Use the one-time code below to complete your verification.</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="background:#EAF7F5;border:1px solid #CFEDE9;border-radius:10px;padding:24px 8px"><div style="font-size:11px;color:#007A78;letter-spacing:1px;font-weight:bold">ONE-TIME CODE</div><div style="font-size:32px;font-family:monospace;letter-spacing:5px;color:#0B2D4A;font-weight:bold;margin:10px 0">${code}</div><div style="font-size:13px;color:#475569">Valid for 5 minutes</div></td></tr></table><p style="font-size:14px;line-height:22px;color:#475569;margin:20px 0 0">Do not share this code with anyone. If you did not request this verification, you can disregard this email.</p></td></tr><tr><td style="padding:22px 30px;background:#F6FAFA;border-top:1px solid #DCE7E8;font-size:12px;line-height:19px;color:#475569"><strong style="color:#0B2D4A">Welmity</strong><br>A brand of Varada Nexus Private Limited.<br><a href="https://www.welmity.com" style="color:#007A78">www.welmity.com</a><br>This is an automated transactional email.</td></tr></table></td></tr></table></body></html>`;
  return {subject,textbody,htmlbody};
}
export async function sendEmailOtp(to:string, code:string): Promise<void> {
  enabled('WELMITY_EMAIL_ENABLED');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || to.length>254 || /@(?:example\.(?:com|net|org)|[^@]*\.invalid)$/i.test(to)) throw new Error('Invalid or fictional email recipient.');
  if (!/^\d{6}$/.test(code)) throw new Error('Invalid verification code.');
  const url = env('WELMITY_ZEPTO_API_URL');
  if (!['https://cpaas.zoho.in/v1.1/email','https://api.zeptomail.in/v1.1/email'].includes(url)) throw new Error('Unexpected ZeptoMail endpoint.');
  const from = env('WELMITY_ZEPTO_FROM_EMAIL');
  if (!/^[a-z0-9._+-]+@welmity\.com$/i.test(from)) throw new Error('Invalid WELMITY sender.');
  const key = env('WELMITY_ZEPTO_API_KEY').replace(/^Zoho-enczapikey\s+/i,'');
  if (!key || /[\r\n]/.test(key)) throw new Error('Invalid email API key.');
  const message = buildEmailOtp(code);
  const r = await fetch(url, {method:'POST',headers:{Authorization:`Zoho-enczapikey ${key}`,'Content-Type':'application/json'},body:JSON.stringify({from:{address:from,name:env('WELMITY_ZEPTO_FROM_NAME')},to:[{email_address:{address:to}}],...message}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  if (!r.ok) throw new Error(`Email request failed (HTTP ${r.status}).`);
  // HTTP acceptance is not proof of inbox delivery or recipient ownership.
}
