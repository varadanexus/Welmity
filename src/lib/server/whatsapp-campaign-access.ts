import type {PoolClient} from 'pg';
import {sha} from '../admin/security';
import {assess} from './whatsapp-campaign-review';
import {communicationActions,permitsCommunication,type CommunicationAction} from '../admin/communication-access';
import {blank} from '../admin/whatsapp-campaign';
import {check,source,uuid,keys} from './whatsapp-campaign-audience';
import {campaignRequest,readCampaignDraft} from './whatsapp-campaign-store';
import {fail} from './whatsapp-directory-access';
import {readRelease} from './whatsapp-live-controls';
import {campaignReport} from './whatsapp-campaign-report';

type Actor=Parameters<typeof permitsCommunication>[0]&{id:string};
const sharing=['assign','reassign','unassign','collaborators'];
export async function campaignOperation(c:PoolClient,user:Actor,hash:string,b:Record<string,any>){
 check(b&&typeof b.op==='string'&&typeof b.group==='boolean');
 const {op,group}=b;
 const can=(action:string)=>{
  const key=`whatsapp-campaigns.${action}` as CommunicationAction;
  return Object.hasOwn(communicationActions,key)&&permitsCommunication(user,key);
 };
 // These reads support a selected action; they never enter the grant set or
 // satisfy a mutation check. wc_open binds the same duty to the tenant.
 const assessment=['review','approve','launch','schedule','map','override'];
 const preferences=['preferences','granted','withdrawn','declined','blocked','released'];
 const audience=['audience','recipients','sources','group_edit','group_create'];
 const requireOne=(keys:string[])=>{if(!keys.some(can))fail(403,'Campaign action unavailable.')};
 const duties=new Set<string>();
 const need=(action:string)=>{if(!can(action))fail(403,'Campaign permission required: '+action);duties.add(action)};
 const special=sharing.includes(op);
 const id=op==='read'?b.id:['save','audience'].includes(op)?b.draft?.id:b.target?.id;
 if(id)check(uuid(id));
 if(special){source(b.target);check(!group);keys(b,['op','target','group','employee','previous','generation','confirm']);
  if(op!=='collaborators')check(b.confirm===true&&(op==='unassign'||uuid(b.employee))&&(op==='assign'||uuid(b.previous)&&uuid(b.generation)));
 }
 const reviewing=op==='reauthorize';
 if(reviewing){if(!user.is_owner||group||!uuid(b.review)||b.confirm!==true)fail(403,'Owner review required.');source(b.target)}
 if(!user.is_owner||reviewing){
  if(!(await c.query("select to_regprocedure('welmity_admin.wc_authority_ready()') is not null ready")).rows[0]?.ready||!(await c.query('select welmity_admin.wc_authority_ready() ready')).rows[0]?.ready)fail(503,'Campaign delegation unavailable.');
 }
 const {space}= (await c.query('select welmity_admin.wc_open($1,$2,$3,$4) space',[hash,reviewing?'resume':op,id||null,group])).rows[0];
 if(!space)fail(403,'Campaign workspace unavailable.');
 if(special){
  if(op!=='collaborators')need(op);
  return (await c.query('select welmity_admin.wc_share($1::jsonb) result',[JSON.stringify(b)])).rows[0].result;
 }
 if(!user.is_owner){
  switch(op){
   case 'list':if(group)requireOne(['audience','group_create','group_edit','group_duplicate','group_archive','group_restore','sources']);else need('view');break;
   case 'read':if(group)need('group_edit');else if(!['edit','recipients','sources','template','timing',...assessment].some(can))fail(403,'Draft access required.');break;
   case 'contactDirectory':requireOne([...preferences,...audience]);break;
   case 'audience':requireOne(audience);break;
   case 'sources':requireOne(['audience','sources']);break;
   case 'option':case 'templates':case 'campaignPermission':if(!['template','enable','disable',...(op==='option'?assessment:[])].some(can))fail(403,'Template access required.');break;
   case 'campaignGrant':need(b.enabled===true?'enable':'disable');break;
   case 'preferenceChange':check(['granted','declined','withdrawn','blocked','released'].includes(b.state));need(b.state);break;
   case 'preferences':requireOne(preferences);break;
   case 'controls':requireOne(['controls','release','configure']);break;
   case 'emergency':case 'pause':case 'resume':case 'cancel':case 'rename':case 'delete':case 'export':need(op);break;
   case 'saveControls':need('configure');check(b.settings?.maximum_enabled===true&&b.settings.hour_enabled===true);break;
   case 'releaseStop':need('release');break;
   case 'report':if(!['reports','delivery','analytics'].some(can))fail(403,'Reports unavailable.');break;
   case 'assess':requireOne(assessment);break;
   case 'confirmReview':need('approve');break;
   case 'map':check(Array.isArray(b.changes));for(const change of b.changes)need(change?.recipient===null?'map':'override');break;
   case 'launch':{
    const row=(await c.query('select intended_at from welmity_admin.whatsapp_campaigns where id=$1 for update',[id])).rows[0];
    if(!row)fail(403,'Unavailable campaign.');need(row.intended_at?'schedule':'launch');break;
   }
   case 'archive':case 'restore':case 'duplicate':need(group?'group_'+op:op);break;
   case 'save':{
    const d=b.draft;check(d&&typeof d.id==='string');
    if(group){need(id?'group_edit':'group_create');break}
    if(id)await c.query("select welmity_admin.wc_duties(array['view'])");
    const old=id?await readCampaignDraft(c,false,id):blank;
    if(!id)need('create');
    const compare=(v:unknown)=>JSON.stringify(Array.isArray(v)?v.map(x=>typeof x==='string'?x:[x?.id,x?.revision]).sort():v);
    const changed=(fields:(keyof typeof blank)[])=>fields.some(k=>compare(d[k])!==compare(old[k]));
    const details=changed(['name','category','tags','description','reference']),members=changed(['manual','excluded']),groups=changed(['sources','refresh']),template=changed(['template']),timing=changed(['zone','local']);
    if(id&&(details||!(members||groups||template||timing)))need('edit');
    if(members)need('recipients');if(groups)need('sources');if(template)need('template');if(timing)need('timing');break;
   }
   default:fail(403,'Unsupported campaign action.');
  }
  if(['save','map','preferenceChange','campaignGrant'].includes(op))await c.query('select welmity_admin.wc_duties($1::text[])',[[...duties]]);
 }
 if(op==='launch'||op==='resume'||reviewing){
  const status=(await c.query('select welmity_admin.wc_preflight($1) status',[b.review])).rows[0].status;
  if(!reviewing&&status!=='owner'&&status!=='ready')fail(409,'Check scheduler readiness, budget and enforced limits. Nothing queued.');
  if(reviewing||op==='resume'&&status==='ready'){
   if(!(await c.query(`select 1 from welmity_admin.wa_campaign_runs where campaign_id=$1 and owner_id=$2 and review_id=$3 and revision=$4 and state='paused' for update`,[id,space,b.review,b.target.revision])).rowCount)fail(409,'Paused run or review changed.');
   const hold=(await c.query('select welmity_admin.wc_recheck() stamp')).rows[0].stamp;
   if(hold==='blocked')fail(409,'Authorization hold. Restore participant authority and obtain review and approval scope. If pricing or template evidence changed, cancel remaining work and review a new draft using only never-submitted recipients.');
   if(reviewing&&!hold)fail(409,'No authorization hold on this revision.');
   if(hold){
    need('approve');source(b.target);check(b.confirm===true);
    const result=await assess(c,id,b.target.revision),s=result.summary;
    const pending=(await c.query(`select j.recipient_id,r.identity_token from welmity_admin.wa_campaign_jobs j join welmity_admin.wa_campaign_review_rows r using(review_id,recipient_id) where j.campaign_id=$1 and j.review_id=$2 and j.state='queued' and j.request_id is null order by j.recipient_id`,[id,b.review])).rows;
    const current=new Map(result.rows.filter(x=>!x.reasons.length&&x.payload).map(x=>[x.id,x.identityToken]));
    if(!pending.length||!s.global||!s.unit||s.available==null||s.available<pending.length*s.unit||s.limit!=null&&s.daily+pending.length>s.limit||pending.some(x=>current.get(x.recipient_id)!==x.identity_token))fail(409,'Remaining audience, content or budget changed. Reconcile submissions before creating a new reviewed draft.');
    const reviewToken=sha(JSON.stringify([hash,op,id,b.target.revision,hold,b.review,result.ticket,pending]));
    if(!b.reviewToken)return {reviewToken,remaining:pending.length,units:pending.length*s.unit};
    if(b.reviewToken!==reviewToken)fail(409,'Authorization review changed. Review again.');
    if((await c.query('select welmity_admin.wc_recheck($1) stamp',[hold])).rows[0].stamp!==hold)fail(409,'Authority changed.');
    if(reviewing)return {ok:true,paused:true};
    delete b.reviewToken;
   }
  }
 }
 const result=(!user.is_owner&&op==='export'?await campaignReport(c,space,b,can('analytics')):await campaignRequest(c,space,b,!user.is_owner)) as Record<string,any>;
 if(user.is_owner)return result;
 if(op==='preferences'&&!can('preferences'))return {events:[]};
 if(op==='controls'){
  const r=await readRelease(c);return {...result,prerequisites:r.features.template.effective&&r.callbackStatus&&r.control.budget_enabled};
 }
 if(op==='list'&&!group&&!can('analytics')){
  delete result.usage;delete result.counts;for(const row of result.items)delete row.units;
 }
 if(op==='report'){
  if(!can('delivery')){result.rows=[];result.count=0;result.history=[]}
  if(!can('analytics')){result.summary={};delete result.reservations;delete result.units;for(const row of result.rows)delete row.units}
  else {const {selected,unique,suppressed,eligible,excluded,cost}=result.summary;result.summary={selected,unique,suppressed,eligible,excluded,cost}}
  if(!can('reports')&&!can('analytics'))result.counts={};
 }
 if(op==='assess'||op==='campaignPermission'){delete result.item.lastUsed;delete result.item.purpose}
 if(op==='templates')for(const option of result.items)delete option.individual;
 if(op==='option'&&result.item)delete result.item.individual;
 return result;
}