import {adminMaintenanceEnabled} from '../../src/lib/admin/maintenance';
import {processCampaign} from '../../src/lib/server/whatsapp-campaign-worker';

// A Netlify scheduled function, not an application route. No request-controlled jobs.
export const config={schedule:'* * * * *'};
export default async function tick(_request:Request,context:{deploy?:{context:string;published:boolean}}){
 if(adminMaintenanceEnabled())return;
 if(context?.deploy?.context!=='production'||context.deploy.published!==true||process.env.WELMITY_WHATSAPP_CAMPAIGNS_ENABLED!=='true')return;
 try{await processCampaign()}catch{throw Error('Campaign tick failed; inspect job history.')}
}