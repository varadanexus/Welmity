import {processCampaign} from '../../src/lib/server/whatsapp-campaign-worker';

// A Netlify scheduled function, not an application route. No request-controlled jobs.
export const config={schedule:'* * * * *'};
export default async function tick(){
 if(process.env.CONTEXT!=='production'||process.env.WELMITY_WHATSAPP_CAMPAIGNS_ENABLED!=='true')return;
 try{await processCampaign()}catch{throw Error('Campaign tick failed; inspect job history.')}
}