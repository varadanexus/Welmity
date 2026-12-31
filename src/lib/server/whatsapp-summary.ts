import type {PoolClient} from 'pg';
import {budgetSql} from '../admin/whatsapp-live-budget-query';
import {check,keys} from './whatsapp-campaign-audience';
import {cell} from './whatsapp-campaign-report';

// No message content, contact identifiers, or callback joins. One row per reservation or inbound message.
const traffic=`with traffic as (
 select d.dispatch_day as day,d.created_at at_time,case when d.campaign_job_id is not null then 'Campaign'
 when d.message_type='freeform' then 'Free-form' when d.approved_template_id is not null then 'Dynamic' else 'Operational' end kind,
 coalesce(v.snapshot->>'whatsappName',case when d.message_type='template' then d.purpose end,'') template,
 coalesce(v.snapshot->>'language','') language,coalesce(v.snapshot->>'category',lower(x.category),'') category,
 coalesce(x.name,'') campaign,x.id campaign_id,coalesce(d.provider_status,d.outcome) status,d.outcome,
 case when d.message_type='template' then coalesce(d.template_estimate,b.template_units) else b.freeform_units end units
 from welmity_admin.whatsapp_live_dispatch d
 left join welmity_admin.whatsapp_live_monthly_budgets b on b.month_start=date_trunc('month',d.dispatch_day::timestamp)::date
 left join welmity_admin.wa_campaign_jobs j on j.id=d.campaign_job_id
 left join welmity_admin.whatsapp_campaigns x on x.id=j.campaign_id
 left join welmity_admin.whatsapp_live_template_versions v on v.template_id=coalesce(d.approved_template_id,x.template_id) and v.revision=d.template_revision
 where d.dispatch_day between $1 and $2 and (d.campaign_job_id is null or j.owner_id=$8)
 union all select a.dispatch_day,a.created,'Authentication OTP','welmity_otp','en','authentication','',null,a.outcome,a.outcome,b.template_units
 from welmity_admin.partner_otp_report($1::date,$2::date) a
 left join welmity_admin.whatsapp_live_monthly_budgets b on b.month_start=date_trunc('month',a.dispatch_day::timestamp)::date
 union all select (occurred_at at time zone 'Asia/Kolkata')::date,occurred_at,'Inbound','','','','',null,'received','received',0
 from welmity_admin.whatsapp_live_messages where direction='inbound' and occurred_at>=($1::date::timestamp at time zone 'Asia/Kolkata')
 and occurred_at<(($2::date+1)::timestamp at time zone 'Asia/Kolkata')
), filtered as (select * from traffic where ($3='' or kind=$3) and ($4='' or strpos(lower(template),lower($4))>0)
 and ($5='' or strpos(lower(campaign),lower($5))>0) and ($6='' or category=$6) and ($7='' or status=$7))
 select case grouping(day,template,campaign_id) when 3 then 'Expenditure' when 5 then 'Templates' when 6 then 'Campaigns' else 'Messaging' end section,
 day::text,template,language,category,campaign,campaign_id,kind,status,count(*)::int total,
 count(*) filter(where outcome in ('reserved','uncertain'))::int pending,
 count(*) filter(where kind='Campaign')::int bulk,
 count(*) filter(where status in ('failed','undelivered'))::int failures,
 count(*) filter(where status in ('read','delivered'))::int confirmed,
 ${['queued','accepted','sending','sent','delivered','read','failed','undelivered','uncertain','reserved'].map(s=>`count(*) filter(where status='${s}')::int ${s}`).join(',')},
 case when count(units)=count(*) then sum(units) end estimate,
 case when count(*) filter(where outcome in ('reserved','uncertain') and units is null)=0
 then sum(units) filter(where outcome in ('reserved','uncertain')) end outstanding,max(at_time) latest
 from filtered group by grouping sets ((kind,status),(day,kind),(template,category,language),(campaign_id,campaign))
 having (grouping(template)=1 or template<>'') and (grouping(campaign_id)=1 or campaign_id is not null)
 order by section,day,total desc limit 2001`;
const consent=`with current_preferences as (
 select distinct on(destination,purpose) destination,purpose,state from welmity_admin.wa_preference_events order by destination,purpose,recorded_at desc,id desc
), contacts as (select r.consent_state operational,p.state marketing from welmity_admin.whatsapp_live_recipients r
 left join current_preferences p on r.phone_digest=p.destination and p.purpose='marketing' where r.recycled is null and not r.archived)
 select ${['operational','marketing'].flatMap(k=>['granted','declined','withdrawn','missing'].map(s=>`count(*) filter(where ${s==='missing'?`coalesce(${k},'') not in ('granted','declined','withdrawn')`:`${k}='${s}'`})::int ${k}_${s}`)).join(',')},
 (select count(distinct destination)::int from current_preferences where state='blocked') suppressed_destinations,
 (select count(*)::int from welmity_admin.wa_preference_events where source='recipient_opt_out') opt_out_events from contacts`;

export async function summaryReport(c:PoolClient,owner:string,b:Record<string,any>){
 keys(b,['op','group','start','end','kind','template','campaign','category','status','download']);
 const {start,end,kind,template,campaign,category,status,download}=b;
 const day=(s:string)=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().startsWith(s);
 check(b.group===false&&day(start)&&day(end)&&end>=start&&Date.parse(end)-Date.parse(start)<366*86400000,'Choose up to 366 consecutive days.');
 check(['','Inbound','Free-form','Dynamic','Operational','Campaign','Authentication OTP'].includes(kind)&&['','utility','marketing','authentication'].includes(category)&&
  ['','received','queued','accepted','sending','sent','delivered','read','failed','undelivered','uncertain','reserved'].includes(status)&&
  [template,campaign].every(v=>typeof v==='string'&&v.length<=100)&&['','Messaging','Templates','Campaigns','Expenditure','Consent','Print'].includes(download));
 const rows=(await c.query(traffic,[start,end,kind,template,campaign,category,status,owner])).rows;
 check(rows.length<=2000,'Narrow the date or template filters to see complete results.');
 const contacts=(await c.query(consent)).rows[0];
 const budget=(await c.query(budgetSql)).rows[0];
 const enforced=(await c.query('select budget_enabled from welmity_admin.whatsapp_live_release_control where singleton')).rows[0].budget_enabled;
 const generated=new Date().toISOString();
 if(download){
  await c.query('insert into welmity_admin.wa_summary_exports(owner_id,kind,start_day,end_day) values($1,$2,$3,$4)',[owner,download,start,end]);
  if(download!=='Print'){
   const records=download==='Consent'?[contacts]:rows.filter(r=>r.section===download);
   const labels=Object.keys(records[0]??{});
   const lines=[['WELMITY',download,generated],download==='Consent'?['Current active contacts; all suppression destinations and opt-out history']:
    ['Asia/Kolkata',start,end,kind||'All types',template||'All templates',campaign||'All campaigns',category||'All categories',status||'All statuses'],
    ['Estimate and outstanding: INR × 10,000; not provider billing. Blank = unavailable or not applicable.'],labels,...records.map(row=>labels.map(k=>row[k]))];
   return {csv:lines.map(line=>line.map(cell).join(',')).join('\r\n')};
  }
 }
 return {rows,contacts,budget,enforced,generated};
}