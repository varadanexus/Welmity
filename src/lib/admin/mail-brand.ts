import {cleanRich,escaped} from './mail-rich';

const logo='https://www.welmity.com/welmity-mail.png';
const navy='#0B2D4A',teal='#008C8A',gold='#C6A86B';
const table='role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"';
export type MailBrand={name:string;designation:string;quote:string};
export const validDesignation=(v:unknown):v is string=>typeof v==='string'&&v.length<=100&&!/[\u0000-\u001f\u007f]/.test(v);
export function messageContent(content:string,quote:string,plain:boolean){
 return content+(plain?quote:escaped(quote));
}

// The editor allowlist never needs to accept branded tables, styles or remote images.
export function brandedMail(subject:string,content:string,rich:boolean,address:string,brand:MailBrand,unsubscribe?:string){
 const body=rich?cleanRich(content).replace(/<img src=/gi,'<img style="max-width:100%;height:auto" src='):escaped(content);
 const email=escaped(address).replaceAll('"','&quot;');
 const role=brand.designation.trim()||(unsubscribe?'':'Team Member');
 const duplicate=unsubscribe&&role.toLowerCase()===brand.name.trim().toLowerCase();
 const quoted=brand.quote?`<tr><td style="padding:0 6% 28px"><blockquote style="margin:0;padding:0 0 0 14px;border-left:2px solid #DCE6E9;color:#526777;font:14px/22px Arial,sans-serif">${escaped(brand.quote.trimStart())}</blockquote></td></tr>`:'';
 return `<table ${table} bgcolor="#F0F5F6" style="background:#F0F5F6;font-family:Arial,Helvetica,sans-serif;border-collapse:collapse"><tr><td align="center" style="padding:20px 2%">
<!--[if mso]><table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table ${table} bgcolor="#FFFFFF" style="max-width:640px;table-layout:fixed;background:#FFFFFF;text-align:left;border-collapse:collapse;overflow-wrap:anywhere;word-break:break-word">
<tr><td align="center" style="border-top:5px solid ${teal};padding:24px 6%"><img width="224" src="${logo}" alt="WELMITY" style="display:block;width:224px;max-width:100%;height:auto;border:0;color:${navy};${unsubscribe?'background-color:#fff;background-image:linear-gradient(#fff,#fff);padding:10px;border-radius:10px;box-sizing:border-box':''}"></td></tr>
<tr><td data-wm="subject" bgcolor="${navy}" style="padding:22px 6%;background:${navy};border-bottom:3px solid ${gold};font:bold 22px/30px Arial,sans-serif;color:#FFFFFF">${escaped(subject.trim())}</td></tr>
<tr><td style="padding:32px 6% 26px;color:#213B50;font:16px/26px Arial,Helvetica,sans-serif">${body}</td></tr>
<tr><td style="padding:0 6% 30px"><div style="border-left:3px solid ${teal};padding-left:15px;font:14px/22px Arial,sans-serif;color:#526777"><strong style="font-size:16px;color:${navy}">${escaped(brand.name)}</strong><br>${role&&!duplicate?escaped(role)+'<br>':''}<a href="mailto:${email}" style="color:#006F70;text-decoration:none">${email}</a></div></td></tr>
${quoted}
<tr><td data-wm="footer" bgcolor="${navy}" style="background:${navy};padding:22px 6%;border-top:4px solid ${teal};font:13px/20px Arial,sans-serif;color:#FFFFFF"><a href="https://www.welmity.com" style="color:#FFFFFF;text-decoration:none;font-size:15px;font-weight:bold">www.welmity.com</a><br><span style="color:#E5D3AE">A brand of Varada Nexus Private Limited</span><div style="margin-top:14px;font-size:12px;line-height:18px;color:#DCE6E9">${unsubscribe?`Sent by ${email} · <a style="color:white" href="${escaped(unsubscribe).replaceAll('"','&quot;')}">Unsubscribe from marketing emails</a>`:'This email and its attachments are confidential and intended only for the recipient. If received in error, please notify the sender and delete them.'}</div></td></tr>
</table><!--[if mso]></td></tr></table><![endif]--></td></tr></table>`;
}

// Strip only our generated chrome for quoting, never for reading the original.
export function quoteSource(html:string){
 const attribution='A brand of Varada Nexus Private Limited';
 if(!html.includes(logo)&&!html.includes(attribution))return html;
 return html.replace(/<td\b[^<>]*>(?:(?!<\/?td\b)[\s\S])*?<\/td\s*>/gi,cell=>{
  if(/^<td\b[^<>]*\bdata-wm=["'](?:subject|footer)["']/i.test(cell))return '';
  if(cell.includes(attribution)&&cell.includes('www.welmity.com')&&cell.includes('notify the sender and delete them.'))return '';
  return cell;
 });
}