import type {PoolClient} from 'pg';
import {randomUUID} from 'node:crypto';
import {sections,emptyLetter,purposes,hostedDocument,type Section,type Letter,type Channel} from '../admin/outbound';
import {cleanRich} from '../admin/mail-rich';
import {validDesignation} from '../admin/mail-brand';
import {attachmentMime,attachmentMatches} from '../admin/zoho-connectivity';
import {permitsCommunication,type CommunicationAction,communicationDependencies} from '../admin/communication-access';
import {provider,status,digest,embedded,verification,productionWeb} from './outbound-provider';
import {usage} from './outbound-worker';
import {loadCampaign,campaignTopics} from './zoho-campaigns';
import {campaignRows,contactRows,manageContacts,refreshReport} from './campaign-desk';

// One predicate for both the control and the locked mutation. A later webhook
// cannot turn a previously accepted submission into a retry candidate.
const retryable=`j.state='rejected' and j.reference is null and j.attempts between 1 and 2
 and j.attempts=(select count(*) from welmity_admin.om_attempt t where t.job=j.id and t.result='rejected')
 and not exists(select 1 from welmity_admin.om_attempt t where t.job=j.id and t.result<>'rejected')
 and not exists(select 1 from welmity_admin.om_event e where e.job=j.id and e.kind in ('accepted','delivered','unknown','bounce','softbounce','complaint'))`;
// Preserve historical rows; a skipped ambiguous topic response was not an unsubscribe.
const jobState=`case when j.attempts=0 and (
 (j.state='cancelled' and j.note like 'Topic unresolved · %') or
 (j.state='suppressed' and j.note like 'Topic excluded · Zoho listsubscribe: HTTP 200, code 0, success. Existing subscription reported.%'))
 then 'topic_unresolved' else j.state end`;

type Actor={id:string;display_name:string;permissions:string[];must_change_password:boolean;is_owner:boolean;qa_account?:boolean;administratorRevision?:string};
type Input=Record<string,unknown>;
export class MailProblem extends Error{}
function check(ok:unknown,message='Invalid or unavailable operation.'):asserts ok{if(!ok)throw new MailProblem(message)}
function text(v:unknown,max=120){check(typeof v==='string'&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v),'Invalid field or length.');return v.trim()}
function email(v:unknown){const s=text(v,254).toLowerCase();check(/^[a-z0-9][a-z0-9._%+'-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(s)&&!s.includes('..'),'Invalid email address.');return s}
function id(v:unknown){check(typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v));return v}
function letter(input:unknown,campaign:boolean,template:boolean,attach:boolean){
 const v=input as Letter;check(v&&typeof v.html==='string'&&v.html.length<=3000000&&typeof v.branded==='boolean'&&validDesignation(v.designation)&&Array.isArray(v.files)&&v.files.length<=10);
 const out:Letter={...emptyLetter,subject:text(v.subject,200),html:v.plain===true?v.html:cleanRich(v.html),branded:v.branded,designation:v.designation,files:[]};
 if(campaign){
  if(v.campaignName)out.campaignName=text(v.campaignName,120);
  if(v.fromName){out.fromName=text(v.fromName,80);check(!/[<>@]|\$\[/.test(out.fromName),'Use a display name, not an address.');}
 }
 if(v.plain===true)out.plain=true;
 if(v.when){check(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(text(v.when,16)));out.when=v.when}
 if(v.links!==undefined){check(campaign&&!template&&Array.isArray(v.links)&&v.links.length<=10&&v.links.every(x=>typeof x==='string'&&hostedDocument(x)));out.links=v.links}
 const media=out.plain?{html:out.html,inline:[]}:embedded(out.html);
 check(out.subject&&media.html.length<=40000&&media.inline.length<=10,'Set a subject. Use up to 40,000 characters and ten inline images.');
 for(const image of media.inline){const bytes=Buffer.from(image.content,'base64');check(attach&&!template&&bytes.length<=250000&&bytes.toString('base64')===image.content&&attachmentMatches(image.name,bytes),'Use authorized PNG or JPEG inline images up to 250 KB.');}
 if(!campaign){
  out.purpose=text(v.purpose);
  if(!template){for(const k of ['to','cc','bcc'] as const)out[k]=text(v[k],5100).split(/[,;]/).filter(x=>x.trim()).map(email).join(',');
   const all=[out.to,out.cc,out.bcc].join(',').split(',').filter(Boolean);
   check(all.length<=20&&new Set(all).size===all.length,'Use up to 20 unique transactional recipients across To, Cc and Bcc.');
  }
 }else if(!template){out.list=v.list?id(v.list):'';out.segment=v.segment?id(v.segment):''}
 check(!template||!v.files.length);
   let size=0;
   for(const f of v.files){check(attach&&typeof f?.content==='string'&&/^[a-zA-Z0-9+/]+={0,2}$/.test(f.content));const name=text(f.name),bytes=Buffer.from(f.content,'base64'),mime=attachmentMime(name);size+=bytes.length;
    check(mime&&/^[a-z0-9][a-z0-9 ._()-]+$/i.test(name)&&!name.includes('..')&&attachmentMatches(name,bytes)&&size<=2097152,'Use PDF, JPEG or PNG up to 2 MiB combined.');out.files.push({name,mime_type:mime,content:bytes.toString('base64')});
   }
 check(Buffer.byteLength(JSON.stringify(out))<3090000,'Combined draft and encoded media exceed the storage limit.');
 return out;
}
export async function outbound(c:PoolClient,a:Actor,b:Input,drive:boolean,sealedGrant?:string){
 const page=String(b.page) as Section;check(Object.hasOwn(sections,page));
 const op=String(b.op),campaign=page.startsWith('email-campaign-'),channel:Channel=campaign?'campaign':'zepto',area=page.split('-')[2];
 const has=(key:string)=>permitsCommunication(a,key as CommunicationAction)&&communicationDependencies(key).every(k=>permitsCommunication(a,k));
 const can=(action:string)=>sections[page][1].split(' ').includes(action)&&has(page+'.'+action);
 const admin=a.is_owner||!!a.administratorRevision;
 check(can('view')&&!a.qa_account&&!a.must_change_password,'Page access required.');
 const rows=async(sql:string,args:unknown[]=[])=>(await c.query<Record<string,any>>(sql,args)).rows;
 const first=async(sql:string,args:unknown[]=[])=>(await rows(sql,args))[0];
 const settings=area==='settings',template=area==='templates',compose=['compose','create'].includes(area),report=['all','outbox','analytics'].includes(area);
 const attach=compose&&(campaign||can('attach'));
 const control=await first(`select * from welmity_admin.om_control where channel=$1 ${op==='load'?'':'for update'}`,[channel]);
 const cfg=campaign&&op!=='suspend'?await loadCampaign(c):undefined;
 const p=provider(channel,cfg),health=status(control,p);
 const audit=async(item?:string)=>{await c.query(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,'email',$2,$3)`,[a.id,'om_'+op,item||channel]);if(item)await c.query('insert into welmity_admin.om_event(item,actor,kind) values($1,$2,$3)',[item,a.id,op])};
 if(settings&&op!=='load'){
  const connection=campaign&&['connect','link','disconnect','topic'].includes(op);
  check(b.confirm===true&&(connection?a.is_owner&&can('verify')&&productionWeb()&&a.id===b.actor:can(op)&&['limits','suspend','activate','verify'].includes(op)));
  if(op!=='suspend'){
   check(admin&&await first(`select 1 from welmity_admin.sessions where token_hash=current_setting('welmity.register_session',true) and user_id=$1 and created_at>now()-interval '10 minutes' and expires_at>now()`,[a.id]),'Sign in again as Administrator to change provider settings.');
   check(control.revision===b.revision,'Settings changed. Refresh first.');
  }
  if(connection){
   check(cfg);
   if(op==='connect'){
    check(cfg.clientReady,'Zoho India client unavailable.');
    await audit();return {campaignStart:true,actor:a.id,revision:control.revision};
   }
   if(op==='topic'){
    const topic=text(b.topic,30);
    const info=await campaignTopics(cfg).catch(()=>null);
    check(info&&(info.required?info.topics.some(t=>t.id===topic):topic===''),'Refresh and select an available Zoho topic.');
    check((await c.query('update welmity_admin.om_campaign_connection set topic=$1 where singleton and sealed is not null',[topic||null])).rowCount);
   }else{
    check(op==='disconnect'?!!cfg.linked:op==='link'&&!!sealedGrant);
    check((await c.query(`update welmity_admin.om_campaign_connection set sealed=$1,topic=null,linked=case when $1::text is null then null else now() end where singleton`,[sealedGrant??null])).rowCount);
    if(op==='link')await c.query(`insert into welmity_admin.om_event(actor,kind) values($1,'topic_grant')`,[a.id]);
   }
   check((await c.query(`update welmity_admin.om_control set enabled=false,suspended=true,domains='{}',binding=null,checked=null,revision=revision+1 where channel='campaign'`)).rowCount);
   await audit();return {notice:(op==='topic'?'Topic saved.':op==='disconnect'?'Disconnected from WELMITY.':'Connected.')+' Campaign sending remains off.'};
  }
  if(op==='limits'){
   const n=(v:unknown,max:number,min=0)=>{check(typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max,'Check daily, batch and monthly limits.');return v};
   await c.query('update welmity_admin.om_control set daily=$2,batch=$3,budget=$4,credits=$5,revision=revision+1 where channel=$1',[channel,n(b.daily,5000),n(b.batch,10,1),n(b.budget,100000000),n(b.credits,150000)]);
  }else if(op==='verify'){
   if(campaign){
    check(productionWeb()&&p&&b.method==='campaign','Campaign authorization and reservation rate required.');
    const domains=await p.verify().catch(()=>[]);
    await c.query(`update welmity_admin.om_control set domains=$2,binding=$3,checked=now(),revision=revision+1,suspended=suspended or cardinality($2::text[])=0 where channel=$1`,[channel,domains,p.binding]);
    await audit();return {notice:domains.length?'Campaigns list access confirmed. Sender approval remains with Zoho.':'Campaigns access not confirmed. Sending suspended.'};
   }
   const v=verification();
   if(b.method==='owner'||b.method==='revoke'){
    check(channel==='zepto'&&productionWeb()&&a.is_owner===true,'Owner confirmation requires the production Owner session.');
    const revoke=b.method==='revoke';
    if(revoke)check(control.binding?.startsWith('owner:'),'No Owner confirmation to revoke.');
    else{
     check(v.info.canConfirm&&b.domain==='welmity.com'&&b.agent==='WELMITY_Administrator','Check the configured Agent and sending credentials.');
     check(!control.enabled||control.suspended,'Suspend sending before confirming the domain.');
    }
    await c.query(`update welmity_admin.om_control set domains=$2,binding=$3,checked=case when $4 then null else now() end,
     suspended=true,revision=revision+1 where channel=$1`,[channel,revoke?[]:['welmity.com'],revoke?null:v.ownerBinding,revoke]);
    await c.query(`insert into welmity_admin.audit(actor_id,module,action,target) values($1,'email',$2,$3)`,
     [a.id,revoke?'om_owner_revoke':'om_owner_confirm','zepto:welmity.com:WELMITY_Administrator']);
    return {notice:revoke?'Owner confirmation revoked. Sending suspended.':'Owner confirmation recorded. Sending remains suspended.'};
   }
   check(b.method===undefined||b.method==='api');
   check(channel==='zepto'&&productionWeb()&&v.info.canVerify,'Check production, OAuth and provider identifiers.');
   check(control.binding!==v.binding||!(Date.parse(control.checked)>Date.now()-60000),'Please wait one minute before checking again.');
   const domains=await v.verify().catch(()=>[]);
   await c.query(`update welmity_admin.om_control set domains=$2,binding=$3,checked=now(),revision=revision+1,suspended=suspended or cardinality($2::text[])=0 where channel=$1`,[channel,domains,v.binding]);
   await audit();return {notice:domains.length?'Verified domains refreshed.':'No verified domains. Dispatch suspended.'};
  }else{
   const enable=op==='activate'&&b.enabled===true;check(!enable||health.ready,'Complete provider, worker and budget prerequisites.');
   await c.query(`update welmity_admin.om_control set suspended=not $2,enabled=case when $3 then enabled else $2 end,revision=revision+1 where channel=$1`,[channel,enable,op==='suspend']);
  }await audit();return {notice:'Controls updated.'};
 }
 const boxes=(await rows('select id,address from welmity_admin.mail_book_167() order by address')).map(x=>({id:String(x.id),address:String(x.address),verified:!!health.verified&&control.domains.includes(x.address.split('@')[1])}));
 const box=b.sender?boxes.find(x=>x.id===b.sender):boxes[0];
 check(!b.sender||box,'Address access changed.');
 const scope=[a.id,box?.id,channel];
 const where='employee=$1 and sender=$2 and channel=$3';
 const listSQL=`select id,value->>'subject' title,kind,value->>'tag' tag from welmity_admin.om_item where ${where} and kind in ('list','segment') order by updated desc limit 250`;
 const topic=cfg?.topic||'';
 const consentKey=topic&&cfg?digest(JSON.stringify([cfg.account,topic])):'';
 const members=async(list:string,segment:string)=>{
  const subset=b.outreach;
  check(subset===undefined||page==='email-campaign-create'&&Array.isArray(subset)&&subset.length>0&&subset.length<=100&&subset.every(x=>typeof x==='string'&&x.length<=254),'Invalid outreach selection.');
  const options=await rows(listSQL,scope),tag=segment?options.find(x=>x.id===segment&&x.kind==='segment')?.tag:'';
  check(options.some(x=>x.id===list&&x.kind==='list')&&(!segment||tag),'Select a valid list and segment.');
  return rows(`select email,name from welmity_admin.om_member m where audience=$1 and consent and ($2='' or tag=$2 or $2=any(regexp_split_to_array(tag,', *'))) and not exists(select from welmity_admin.om_stop s where s.email=m.email)
   and not exists(select from welmity_admin.om_event w where w.kind='withdrawal' and w.email=m.email and w.stamp>=m.changed)
   and ($4::text[] is null or m.email=any($4))
   and ($3='' or exists(select from welmity_admin.om_event e where e.item=m.audience and e.email=m.email and e.kind='topic_consent' and e.stamp=m.changed and e.evidence=$3)) order by email limit 5001`,[list,tag,consentKey,subset??null]);
 };
 const offset=Number(b.offset??0);check(Number.isSafeInteger(offset)&&offset>=0&&offset<1000000);
 if(op==='load'){
  const data:Record<string,unknown>={actor:a.id,name:a.display_name,admin,boxes,sender:box?.id,health,actions:sections[page][1].split(' ').filter(can),enabled:control.enabled,suspended:control.suspended};
  if(settings||area==='overview'){
   if(settings&&cfg){
    const owner=a.is_owner&&can('verify'),production=productionWeb();
    const info=owner&&production&&cfg.oauth?await campaignTopics(cfg).catch(()=>null):null;
    data.campaign={owner,production,oauth:cfg.oauth,linked:cfg.linked,clientReady:cfg.clientReady,topic:owner?cfg.topic:undefined,info};
   }
   const {daily,budget,credits,batch,revision,checked,heartbeat}=control;
   if(settings&&channel==='zepto')data.zepto={...verification().info,production:productionWeb(),owner:a.is_owner===true,manual:!!control.binding?.startsWith('owner:')};
   if(settings)Object.assign(data,{daily,budget,credits,batch,revision,checked,heartbeat,unit:p?.unit,usage:await usage(c,channel),failures:(await first(`select count(*) n from welmity_admin.om_attempt where channel=$1 and stamp>now()-interval '24 hours' and result in ('unknown','rejected')`,[channel])).n});
  }
  if(!box||settings)return data;
  if(compose||template){
   const prefs=(await first(`select value from welmity_admin.mail_personal_167 where employee=$1 and kind='settings' and id=$1`,[a.id]))?.value;
   Object.assign(data,{signature:prefs?.signature||'',designation:prefs?.designation||'',drive:attach&&drive,binary:p?.attachments,inline:p?.inlineImages});
  }
  if(area==='overview'||area==='analytics'){
   data.stats=await rows(`select ${jobState} state,count(*) n from welmity_admin.om_item i join welmity_admin.om_job j on j.item=i.id where ${where} group by 1`,scope);
   data.events=await rows(`select e.kind,count(distinct e.job) n from welmity_admin.om_item i join welmity_admin.om_event e on e.item=i.id where ${where} and e.kind in ('open','click','unsubscribe','bounce','complaint') group by e.kind`,scope);
  }
  if(campaign&&report)data.heartbeat=control.heartbeat;
  if(campaign&&report){
   data.items=await campaignRows(c,scope,b,offset,check);
   data.canEdit=has('email-campaign-create.view')&&has('email-campaign-create.edit');
  }else if(compose||report||template)data.items=await rows(`select id,state,revision,updated,due,value->>'subject' title,
   case when i.channel='campaign' and i.state='queued' then (select greatest(i.due,min(j.due)) from welmity_admin.om_job j where j.item=i.id and j.state='waiting' having count(*)>0) end next_due,
   case when i.channel='campaign' then (select max(e.stamp) from welmity_admin.om_event e where e.item=i.id and e.kind='zoho_status') end status_time,
   case when i.channel='campaign' and i.state not in ('paused','cancelled') then (select e.evidence::jsonb from welmity_admin.om_event e where e.item=i.id and e.kind='zoho_status' order by stamp desc limit 1) end as provider_status,
   i.channel='zepto' and i.state='finished' and exists(select 1 from welmity_admin.om_job j where j.item=i.id and ${retryable}) as retryable,
   case when i.channel='zepto' and i.state='finished' then (select min(j.state) from welmity_admin.om_job j where j.item=i.id having count(*)=1) end outcome,
   (select count(*) from welmity_admin.om_job j where j.item=i.id) total from welmity_admin.om_item i where ${where} and kind=$4 ${compose||template?"and state='draft'":''} order by updated desc,id limit 51 offset $5`,[...scope,template?'template':'message',offset]);
  if(compose&&has(`email-${channel}-templates.view`))data.templates=await rows(`select id,value->>'subject' title from welmity_admin.om_item where ${where} and kind='template' and state='draft' order by updated desc limit 200`,scope);
  if(campaign&&(compose||area==='audience'))data.options=await rows(listSQL,scope);
  if(area==='audience'&&cfg&&topic&&can('consent')){
   const info=await campaignTopics(cfg).catch(()=>null);
   data.consentTopic=info?.topics.find(t=>t.id===topic);
   data.consentKey=consentKey;
   data.canObserveTopic=a.is_owner&&productionWeb();
  }
  if(area==='audience'||area==='suppression'){
   data.contacts=await contactRows(c,scope,b,offset,consentKey,area==='suppression');
   data.canExport=area==='audience'&&a.is_owner&&can('import');
  }
  if(data.canObserveTopic&&data.consentTopic&&Array.isArray(data.contacts)){
   const keys=data.contacts.map(x=>digest(JSON.stringify(['topic',topic,x.email]))+':result');
   const results=await rows(`select r.id,r.evidence from welmity_admin.om_event r join welmity_admin.om_event q on q.item=r.item and q.kind='topic_queue' and q.evidence=$2
    where r.id=any($1::text[]) and r.kind='topic_result' and r.evidence in ('unknown','existing','unverified')`,[keys,consentKey]);
   const states=new Map(results.map(r=>[r.id,r.evidence]));
   data.contacts.forEach((x,i)=>{x.reconcile=states.get(keys[i])});
  }
  return data;
 }
 check(box&&b.sender===box.id&&b.actor===a.id,'Reopen this page after changing identity.');
 if(campaign&&area==='audience'&&op==='contacts')return manageContacts(c,scope,b,consentKey,cfg,can,a.is_owner,check,text,email,id);
 if(op==='count'&&compose&&campaign){const n=(await members(id(b.list),b.segment?id(b.segment):'')).length;return {notice:n>5000?'Over 5,000. Narrow the segment.':`${n} eligible recipients`,count:n}}
 if(['lists','segments'].includes(op)&&can(op)){
  const title=text(b.title),tag=op==='segments'?text(b.tag,60):'';check(title&&(op==='lists'||tag));
  const key=randomUUID();await c.query(`insert into welmity_admin.om_item(employee,sender,channel,id,address,kind,value) values($1,$2,$3,$4,$5,$6,$7)`,[...scope,key,box.address,op==='lists'?'list':'segment',{subject:title,tag}]);await audit(key);return {notice:'Saved.'};
 }
 if(op==='suppress'&&can(op)){
  const addr=email(b.email);check(await first(`select 1 from welmity_admin.om_member m join welmity_admin.om_item i on i.id=m.audience where ${where} and m.email=$4`,[...scope,addr]));
  await c.query(`insert into welmity_admin.om_stop(email,reason) values($1,'manual') on conflict do nothing`,[addr]);await audit();return {notice:'Marketing suppressed.'};
 }
 const key=id(b.id),row=await first(`select * from welmity_admin.om_item where ${where} and id=$4 and address=$5 for update`,[...scope,key,box.address]);
 if(campaign&&report&&row?.kind==='message'&&op==='sync'){
  check(cfg&&productionWeb()&&health.release&&(can('history')||can('deliveries'))&&row.state==='finished');
  return refreshReport(c,key,cfg);
 }
 if(op==='observeTopic'&&campaign&&area==='audience'&&row?.kind==='list'){
  check(a.is_owner&&productionWeb()&&can('consent')&&cfg&&topic&&topic===b.topic&&b.consentKey===consentKey&&b.confirm===true);
  const addr=email(b.email),result=digest(JSON.stringify(['topic',topic,addr]))+':result';
  check(await first(`select 1 from welmity_admin.om_member m join welmity_admin.om_event r on r.id=$4 and r.kind='topic_result'
    join welmity_admin.om_event q on q.item=r.item and q.kind='topic_queue' and q.evidence=$3
    where m.audience=$1 and m.email=$2 and m.consent and r.evidence in ('unknown','existing','unverified')
    and exists(select from welmity_admin.om_event where item=$1 and email=$2 and kind='topic_consent' and stamp=m.changed and evidence=$3)
    and not exists(select from welmity_admin.om_stop where email=$2)
    and not exists(select from welmity_admin.om_event where email=$2 and kind='withdrawal' and stamp>=m.changed)`,[key,addr,consentKey,result]),'Check current consent, suppression and the unresolved request.');
  check((await campaignTopics(cfg)).topics.some(t=>t.id===topic),'Recheck the current Zoho topic.');
  await c.query(`insert into welmity_admin.om_event(item,actor,kind,email,evidence) values($1,$2,'topic_verified',$3,$4)`,[key,a.id,addr,consentKey]);
  await audit(key);return {notice:'Zoho membership observation recorded for 24 hours. No consent change, subscription or resend.'};
 }
 if(area==='audience'&&can(op)&&row?.kind==='list'){
  if(op==='import'){
   check(Array.isArray(b.contacts)&&b.contacts.length&&b.contacts.length<=500,'Import 1–500 contacts.');
   const values=Array.from(new Map(b.contacts.map(x=>{const addr=email(x.email);return [addr,{email:addr,name:text(x.name),tag:text(x.tag,60)}] as const})).values());
   const inserted=await c.query(`with added as (insert into welmity_admin.om_member(audience,email,name,tag) select $1,email,name,tag from jsonb_to_recordset($2::jsonb) as t(email text,name text,tag text) on conflict do nothing returning audience,email) insert into welmity_admin.om_event(item,email,actor,kind) select audience,email,$3,'contact_added' from added`,[key,JSON.stringify(values),a.id]);await audit(key);return {notice:`${inserted.rowCount} added · ${b.contacts.length-(inserted.rowCount||0)} skipped · 0 failed. Consent not inferred.`};
  }
  if(op==='consent'){
   const addr=email(b.email),proof=text(b.evidence,240);check(proof.length>=5&&typeof b.consent==='boolean');
   if(b.consent&&topic){
    check(b.consentKey===consentKey&&b.topic===topic&&!await first('select from welmity_admin.om_stop where email=$1',[addr]),'Recheck topic and suppression before recording consent.');
    await c.query(`insert into welmity_admin.om_event(item,actor,kind,email,evidence) values($1,$2,'topic_consent',$3,$4)`,[key,a.id,addr,consentKey]);
   }
   check((await c.query(`update welmity_admin.om_member set consent=$3,evidence=$4,changed=now() where audience=$1 and email=$2`,[key,addr,b.consent,proof])).rowCount);
   await c.query(`insert into welmity_admin.om_event(item,actor,kind,email,evidence) values($1,$2,$3,$4,$5)`,[key,a.id,b.consent?'opt-in':'withdrawal',addr,proof]);await audit(key);return {notice:'Consent recorded. Global suppressions still apply.'};
  }
 }
 if(op==='open'&&row){
  check(row.state==='draft'&&(row.kind==='template'&&(template||compose&&has(`email-${channel}-templates.view`))||row.kind==='message'&&compose));
  check(attach||!row.value.files.length&&(row.value.plain||!/<img /i.test(row.value.html)),'Attachment access required.');return {value:row.value,revision:row.revision};
 }
 if(compose&&op==='discard'&&can('edit')&&row?.kind==='message'&&row.state==='draft'&&b.confirm===true&&row.revision===b.revision){
  await c.query(`update welmity_admin.om_item set value='{}',state='cancelled',revision=revision+1 where id=$1`,[key]);await audit(key);return {notice:'Draft discarded.'};
 }
 if(report&&row?.kind==='message'&&can(op)){
  if(op==='history'||op==='deliveries')return {
   providerStatus:campaign?await first(`select stamp,evidence::jsonb as detail from welmity_admin.om_event where item=$1 and kind='zoho_status' order by stamp desc limit 1`,[key]):undefined,
   queueState:row.state,
   report:campaign?await first(`select stamp,evidence::jsonb as metrics from welmity_admin.om_event where item=$1 and kind='zoho_report' order by stamp desc limit 1`,[key]):undefined,
   jobs:await rows(`select ${campaign?'j.name,j.email,':''}case when j.state='accepted' and exists(select 1 from welmity_admin.om_event e where e.item=j.item and e.job=j.id and e.kind='sent') then 'sent' else ${jobState} end state,attempts,reference,note,updated from welmity_admin.om_job j where item=$1 order by updated desc,id limit 51 offset $2`,[key,offset]),history:await rows(`select kind,stamp,case when kind='zoho_status' then evidence::jsonb end as status from welmity_admin.om_event where item=$1 and kind not in ('campaign_content','zoho_stage','zoho_poll') order by stamp desc limit 60`,[key])};
  check(row.revision===b.revision,'Changed. Refresh your list.');
  if(op==='duplicate'){
   const copy=randomUUID();await c.query(`insert into welmity_admin.om_item(employee,sender,channel,id,address,kind,value) values($1,$2,$3,$4,$5,'message',$6)`,[...scope,copy,box.address,row.value]);await audit(copy);return {notice:'Copied to Create Campaign drafts.'};
  }
  check(b.confirm===true);
  if(campaign)check(!await first(`select 1 from welmity_admin.om_job where item=$1 and state='sending'`,[key]),'Provider handoff has started. In-flight campaigns cannot be recalled.');
  let state='queued';
  if(op==='pause'&&row.state==='queued')state='paused';
  else if(op==='cancel'&&['paused','queued','blocked'].includes(row.state)){
   state='cancelled';await c.query(`update welmity_admin.om_job set state='cancelled',updated=now() where item=$1 and state='waiting'`,[key]);
  }else{
   check(health.active&&box.verified&&has(row.authority),'Original submission authority and active provider required.');
   if(op==='retry'&&row.state==='finished'&&!campaign)check((await c.query(`update welmity_admin.om_job j set state='waiting',due=now()+interval '2 minutes',updated=now() where j.item=$1 and ${retryable}`,[key])).rowCount,'No safely retryable submissions.');
   else check(op==='resume'&&['paused','blocked'].includes(row.state));
  }
  await c.query('update welmity_admin.om_item set state=$2,updated=now(),revision=revision+1 where id=$1',[key,state]);await audit(key);return {notice:`${state}. In-flight submissions cannot be recalled.`};
 }
 if(template&&op==='delete'&&can(op)&&row?.kind==='template'&&b.confirm===true&&row.revision===b.revision){
  await c.query(`update welmity_admin.om_item set value='{}',state='cancelled',revision=revision+1 where id=$1`,[key]);await audit(key);return {notice:'Template removed.'};
 }
 if((compose||template)&&['save','send','schedule'].includes(op)){
  const kind=template?'template':'message',submit=op!=='save';
  check((row?.revision??0)===b.revision&&(!row||row.state==='draft'&&row.kind===kind),'Draft changed. Reopen before continuing.');
  const v=letter(b.value,campaign,template,attach);
  check(!row||attach||!row.value.files.length&&(row.value.plain||!/<img /i.test(row.value.html)));
  if(!row)check(can(template?'create':'compose'));
  else {
   const same=Object.keys({...row.value,...v}).every(k=>k==='when'||(k==='files'?JSON.stringify(row.value.files.map((f:Letter['files'][number])=>[f.name,f.content]))===JSON.stringify(v.files.map(f=>[f.name,f.content])):JSON.stringify(row.value[k])===JSON.stringify(v[k as keyof Letter])));
   check(can('edit')||submit&&same,'Edit permission required.');
  }
  if(!row)await c.query('insert into welmity_admin.om_item(employee,sender,channel,id,address,kind,value) values($1,$2,$3,$4,$5,$6,$7)',[...scope,key,box.address,kind,v]);
  else await c.query('update welmity_admin.om_item set value=$2,revision=revision+1,updated=now() where id=$1',[key,v]);
  if(!submit){await audit(key);return {notice:'Saved.',revision:(row?.revision??0)+1}}
  check(compose&&can(op)&&health.active&&box.verified&&b.confirm===true,'Submission requires authorization, verified sender and active provider.');
  const due=op==='send'?new Date():new Date(text(b.due));check(op==='send'||due.getTime()>Date.now(),'Choose a future date.');
  check((!v.files.length||p?.attachments)&&(v.plain||!/<img /i.test(v.html)||p?.inlineImages),'Provider cannot deliver the selected files. Remove them or use approved hosted links.');
  if(campaign)check(!/\$\[/.test(v.subject+v.html),'Use only the supported name and email placeholders.');
  const plain=(v.plain?v.html:v.html.replace(/<[^>]*>/g,' ')).trim();check(plain,'Enter a message.');
  if(!campaign)check(v.to&&purposes.some(x=>x===v.purpose)&&b.transactional===true&&!/\b(newsletter|discount|promotion|campaign|special offer|sale|coupon|unsubscribe|marketing)\b/i.test(v.subject+' '+plain),'Transactional notifications only.');
  const recipients=campaign?await members(id(v.list),v.segment):[{email:v.to.split(',')[0],name:''}];
  check(recipients.length&&recipients.length<=5000&&(!campaign||b.count===recipients.length),'Preview the eligible recipient count again (1–5,000).');
  const fingerprint=digest(JSON.stringify([box.address,channel,campaign?{...v,campaignName:undefined,fromName:undefined}:v,recipients.map(x=>x.email)]));
  await c.query('select pg_advisory_xact_lock(hashtextextended($1,0))',[fingerprint]);
  check(!await first(`select 1 from welmity_admin.om_item i where fingerprint=$1 and state<>'cancelled' and (updated>now()-interval '15 minutes' or state in ('queued','paused','blocked') or (channel='campaign' and exists(select from welmity_admin.om_job j where j.item=i.id and j.state in ('sending','unknown'))))`,[fingerprint]),'Possible duplicate. Review previous submissions.');
  await c.query(`update welmity_admin.om_item set state='queued',authority=$2,due=$3,fingerprint=$4 where id=$1`,[key,page+'.'+op,due,fingerprint]);
  if(campaign&&topic)await c.query(`insert into welmity_admin.om_event(item,actor,kind,evidence) values($1,$2,'topic_queue',$3)`,[key,a.id,consentKey]);
  await c.query(`insert into welmity_admin.om_job(item,email,name,due) select $1,email,name,$2 from jsonb_to_recordset($3::jsonb) as t(email text,name text)`,[key,due,JSON.stringify(recipients)]);await audit(key);return {notice:'Queued. Check submission history for provider outcomes.'};
 }
 throw new MailProblem('Operation unavailable.');
}