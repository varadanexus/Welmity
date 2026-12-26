import type {PoolClient} from 'pg';
import {check,keys,source} from './whatsapp-campaign-audience';
import {fail} from './whatsapp-directory-access';

export function cell(value:unknown){
 const text=String(value??'').replace(/[\x00-\x1f\x7f]/g,' ').replaceAll('"','""');
 return `"${/^[\s\u200b]*[=+@\-＝＋＠－]/u.test(text)?"'":''}${text}"`;
}
export async function campaignReport(c:PoolClient,owner:string,b:Record<string,any>,includeCosts=true){
 const download=b.op==='export';
 keys(b,['op','group','target','query','status',download?'confirm':'page']);source(b.target);
 check(b.group===false&&typeof b.query==='string'&&b.query.length<=100&&typeof b.status==='string'&&b.status.length<=32&&
  (download?b.confirm===true:Number.isInteger(b.page)&&b.page>=0&&b.page<=250));
 const {id,revision}=b.target;
 const run=(await c.query(`select x.state,x.review_id,x.due,a.evidence->'summary' summary from welmity_admin.wa_campaign_runs x
  join welmity_admin.wa_campaign_reviews a on a.id=x.review_id where x.owner_id=$1 and x.campaign_id=$2 and x.revision=$3`,[owner,id,revision])).rows[0];
 if(!run)fail(409,'Run unavailable. Refresh the campaign list.');
 const rows=(await c.query(`select coalesce(r.reference,'Unavailable') reference,coalesce(j.state,'excluded') state,d.provider_status receipt,
  coalesce(j.error,array_to_string(a.reasons,'; ')) reason,coalesce(j.attempts,0) attempts,coalesce(l.n,0) reservations,coalesce(l.units,0) units
  from welmity_admin.wa_campaign_review_rows a left join welmity_admin.whatsapp_live_recipients r on r.id=a.recipient_id
  left join welmity_admin.wa_campaign_jobs j using(review_id,recipient_id)
  left join welmity_admin.whatsapp_live_dispatch d on d.request_id=j.request_id
  left join (select campaign_job_id,count(*)::int n,sum(template_estimate) units from welmity_admin.whatsapp_live_dispatch t
   join welmity_admin.wa_campaign_jobs k on k.id=t.campaign_job_id where k.campaign_id=$2 group by campaign_job_id) l on l.campaign_job_id=j.id
  where a.review_id=$1 order by r.reference,a.recipient_id`,[run.review_id,id])).rows;
 const counts:Record<string,number>=Object.create(null);
 let reservations=0,units=0;
 for(const row of rows){
  for(const label of [row.state,row.receipt&&'provider: '+row.receipt])if(label)counts[label]=(counts[label]??0)+1;
  reservations+=row.reservations;units+=Number(row.units);
 }
 const matches=rows.filter(r=>(!b.status||b.status===r.state||b.status==='provider: '+r.receipt)&&`${r.reference} ${r.reason}`.toLowerCase().includes(b.query.toLowerCase()));
 if(download){
  const columns=['reference','state','receipt','reason','attempts','reservations',...(includeCosts?['units']:[])];
  const csv=[['WELMITY','Campaign outcomes',id,'Full run',b.status||'All outcomes',b.query?'Reference/reason filter applied':'All references',new Date().toISOString(),'Estimated units = INR × 10000'].map(cell).join(','),columns.join(','),...matches.map(r=>columns.map(k=>cell(r[k])).join(','))].join('\r\n');
  await c.query('insert into welmity_admin.wa_campaign_exports(owner_id,campaign_id,review_id,members) values($1,$2,$3,$4)',[owner,id,run.review_id,matches.length]);
  return {csv};
 }
 const history=(await c.query(`select recorded_at,state,reason from welmity_admin.wa_campaign_history where campaign_id=$1
  union all select recorded_at,'export',members::text||' rows' from welmity_admin.wa_campaign_exports where campaign_id=$1 order by recorded_at desc limit 100`,[id])).rows;
 return {state:run.state,summary:run.summary,counts,reservations,units,history,count:matches.length,rows:matches.slice(b.page*20,b.page*20+20)};
}