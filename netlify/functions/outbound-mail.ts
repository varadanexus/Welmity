import {adminMaintenanceEnabled} from '../../src/lib/admin/maintenance';
import {dispatch} from '../../src/lib/server/outbound-worker';
export const config={schedule:'*/5 * * * *'};
export default async function tick(_:Request,context:{deploy?:{context:string;published:boolean}}){
 if(adminMaintenanceEnabled()||context.deploy?.context!=='production'||!context.deploy.published)return;
 const results=await Promise.allSettled([dispatch('zepto',undefined,context.deploy),dispatch('campaign',undefined,context.deploy)]);
 if(results.some(r=>r.status==='rejected'))throw Error('Email queue unavailable. Review channel health.');
}