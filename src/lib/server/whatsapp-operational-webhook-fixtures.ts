import {createHash} from 'node:crypto';
import {WEBHOOK_PATHS,WEBHOOK_BODY_LIMIT,fixtureSignature,inspectFixtureRequest,fixtureReceipt,validFixtureSignature,webhookStatusDisposition,type WebhookFixtureConfig} from './whatsapp-operational-webhook-security';
import type {WebhookCheck,WebhookKind,WebhookReceipt,WebhookValidation,WebhookRejection} from '../admin/whatsapp-webhook-security-types';
if(typeof window!=='undefined')throw Error('Server-only module');
// Fictional identities ONLY. This key and AuthToken are public test constants, never real credentials.
const config:WebhookFixtureConfig={origin:'https://webhook-rehearsal.invalid',authToken:'WELMITY-FICTIONAL-WEBHOOK-FIXTURE',eventKey:Buffer.alloc(32,0x5a),accountSid:'AC'+'a'.repeat(32),sender:'whatsapp:+12025550100'};
const external='whatsapp:+12025550101';
type Fields=Record<string,string>;
const form=(fields:Fields)=>new URLSearchParams(fields).toString();
const sign=(kind:WebhookKind,fields:Fields)=>fixtureSignature(config.origin+WEBHOOK_PATHS[kind],fields,config.authToken);
const raw=(value:string)=>Buffer.from(value,'utf8');
const direct=(kind:WebhookKind,fields:Fields)=>fixtureReceipt(kind,raw(form(fields)),sign(kind,fields),config);
const reject=(v:WebhookValidation,reason:WebhookRejection)=>!v.ok&&v.reason===reason;
const sid=(run:string,kind:string)=>'SM'+createHash('sha256').update(run+'|'+kind).digest('hex').slice(0,32);
export async function runWebhookFixtureSuite(runId:string):Promise<{checks:WebhookCheck[];receipts:WebhookReceipt[];conflicts:WebhookReceipt[]}>{
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(runId))throw Error('Invalid internal rehearsal reference.');
 const inbound:Fields={AccountSid:config.accountSid,MessageSid:sid(runId,'inbound'),From:external,To:config.sender,NumMedia:'0',Body:'Fictional coordination acknowledgement',MessageType:'text',ProfileName:'Fictional contact'};
 const status:Fields={AccountSid:config.accountSid,MessageSid:sid(runId,'status'),From:config.sender,To:external,MessageStatus:'delivered',SmsStatus:'delivered'};
 const request=(kind:WebhookKind,body:string,signature:string,contentType='application/x-www-form-urlencoded',path:string=WEBHOOK_PATHS[kind])=>new Request(config.origin+path,{method:'POST',headers:{'Content-Type':contentType,'X-Twilio-Signature':signature,'X-Forwarded-Host':'untrusted.invalid'},body});
 const validInbound=await inspectFixtureRequest(request('inbound',form(inbound),sign('inbound',inbound)),'inbound',config);
 const validStatus=await inspectFixtureRequest(request('status',form(status),sign('status',status)),'status',config);
 const reSigned=direct('inbound',{...inbound,Body:'Changed fictional acknowledgement'}),statusConflict=direct('status',{...status,FixtureExtra:'Changed fixture metadata'});
 const readEvent=direct('status',{...status,EventType:'READ'});
 const same=direct('inbound',Object.fromEntries(Object.entries(inbound).reverse()));
 const checks:WebhookCheck[]=[
  {label:'Published signature reference vector',passed:validFixtureSignature('https://example.com/myapp.php?foo=1&bar=2',{CallSid:'CA1234567890ABCDE',Caller:'+14158675310',Digits:'1234',From:'+14158675310',To:'+18005551212'},'L/OH5YylLD5NRKLltdqwSvS0BnU=','12345')},
  {label:'Signed inbound text metadata',passed:validInbound.ok&&validInbound.receipt.state==='text'},
  {label:'Signed delivery status metadata',passed:validStatus.ok&&validStatus.receipt.state==='delivered'},
  {label:'Form ordering and stable event digest',passed:validInbound.ok&&same.ok&&validInbound.receipt.payloadDigest===same.receipt.payloadDigest},
  {label:'Tampered signed body rejected',passed:reject(fixtureReceipt('inbound',raw(form({...inbound,Body:'Changed'})),sign('inbound',inbound),config),'signature')},
  {label:'Wrong callback URL rejected',passed:reject(fixtureReceipt('inbound',raw(form(inbound)),fixtureSignature('https://other.invalid'+WEBHOOK_PATHS.inbound,inbound,config.authToken),config),'signature')},
  {label:'Wrong account rejected',passed:reject(direct('inbound',{...inbound,AccountSid:'AC'+'b'.repeat(32)}),'account')},
  {label:'Wrong configured channel rejected',passed:reject(direct('inbound',{...inbound,To:'whatsapp:+12025550102'}),'channel')},
  {label:'Duplicate form parameter rejected',passed:reject(fixtureReceipt('inbound',raw(form(inbound)+'&Body=duplicate'),sign('inbound',inbound),config),'malformed_form')},
  {label:'Conflicting message SID aliases rejected',passed:reject(direct('inbound',{...inbound,SmsSid:'SM'+'f'.repeat(32)}),'message_sid')},
  {label:'Malformed URL encoding rejected',passed:reject(fixtureReceipt('inbound',raw(form(inbound)+'&Bad=%FF'),sign('inbound',inbound),config),'malformed_form')},
  {label:'Oversized request rejected',passed:reject(await inspectFixtureRequest(request('inbound','x'.repeat(WEBHOOK_BODY_LIMIT+1),sign('inbound',inbound)),'inbound',config),'body_size')},
  {label:'Unsupported content type rejected',passed:reject(await inspectFixtureRequest(request('inbound',form(inbound),sign('inbound',inbound),'application/json'),'inbound',config),'content_type')},
  {label:'Unexpected callback query rejected',passed:reject(await inspectFixtureRequest(request('inbound',form(inbound),sign('inbound',inbound),'application/x-www-form-urlencoded',WEBHOOK_PATHS.inbound+'?unexpected=true'),'inbound',config),'path')},
  {label:'Unsigned request rejected',passed:reject(fixtureReceipt('inbound',raw(form(inbound)),null,config),'signature')},
  {label:'Media and attachment referrals excluded',passed:reject(direct('inbound',{...inbound,NumMedia:'1',MediaUrl0:'https://media.invalid/never-download'}),'unsupported_payload')},
  {label:'Interactive content excluded',passed:reject(direct('inbound',{...inbound,ButtonPayload:'fictional'}),'unsupported_payload')},
  {label:'Unsupported delivery status rejected',passed:reject(direct('status',{...status,MessageStatus:'received',SmsStatus:'received'}),'unsupported_status')},
  {label:'Read receipt normalization',passed:readEvent.ok&&readEvent.receipt.state==='read'},
  {label:'Unlinked, stale and terminal status denial',passed:webhookStatusDisposition(null,'delivered')==='unlinked'&&webhookStatusDisposition('delivered','sent')==='stale'&&webhookStatusDisposition('failed','delivered')==='conflict'&&webhookStatusDisposition('delivered','read')==='advance'},
  {label:'Changed payload retains event identity',passed:validInbound.ok&&reSigned.ok&&validInbound.receipt.eventKey===reSigned.receipt.eventKey&&validInbound.receipt.payloadDigest!==reSigned.receipt.payloadDigest&&validStatus.ok&&statusConflict.ok&&validStatus.receipt.eventKey===statusConflict.receipt.eventKey&&validStatus.receipt.payloadDigest!==statusConflict.receipt.payloadDigest}
 ];
 return {checks,receipts:[validInbound,validStatus].flatMap(x=>x.ok?[x.receipt]:[]),conflicts:[reSigned,statusConflict].flatMap(x=>x.ok?[x.receipt]:[])};
}
