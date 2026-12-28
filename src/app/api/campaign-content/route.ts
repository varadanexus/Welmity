import {transaction} from '../../../lib/admin/db';
import {digest,productionWeb,released} from '../../../lib/server/outbound-provider';
import {adminMaintenanceEnabled} from '../../../lib/admin/maintenance';
import {loadCampaign} from '../../../lib/server/zoho-campaigns';

// Zoho imports rendered HTML, not a draft or contact list. Only a hash of the
// short-lived random bearer is stored. Never render arbitrary supplied HTML.
export async function GET(request:Request){
 const key=new URL(request.url).searchParams.get('k')||'';
 const missing=()=>new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
 if(!productionWeb()||!released('campaign')||adminMaintenanceEnabled()||!/^\w{64}$/.test(key))return missing();
 const html=await transaction(async c=>{
  await c.query("set local welmity.om_service='dispatch'");
  const row=(await c.query(`select e.item,e.evidence from welmity_admin.om_event e join welmity_admin.om_item i on i.id=e.item
   join welmity_admin.om_control ctl on ctl.channel=i.channel where i.channel='campaign' and i.state='queued'
   and ctl.enabled and not ctl.suspended and ctl.binding=$2 and e.id=$1 and e.kind='campaign_content'
   and e.stamp>now()-interval '15 minutes'`,[digest('html:'+key),(await loadCampaign(c)).binding])).rows[0];
  if(row&&request.method==='GET')await c.query(`insert into welmity_admin.om_event(id,item,kind) values($1,$2,'campaign_content_requested') on conflict do nothing`,[digest('fetch:'+key),row.item]);
  return row?.evidence;
 });
 if(!html)return missing();
 return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"sandbox; default-src 'none'; img-src https://www.welmity.com; style-src 'unsafe-inline'"}});
}