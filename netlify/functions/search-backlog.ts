import {dispatchSearch} from '../search-runtime/dispatch';

// M02.14G.1: extra published-deploy wakes only. Cron has no year field.
// Keep search-recovery's six-hour schedule independent of this one-off window.
export const config={schedule:'*/5 13-15 29 12 *'};
export default async function backlog(_:Request,context:{site?:{id:string};deploy?:{context:string;published:boolean;id:string}}){
 const now=Date.now(),deploy=context.deploy;
 if(now<Date.parse('2026-12-29T13:35:00Z')||now>=Date.parse('2026-12-29T16:00:00Z'))return;
 if(process.env.WELMITY_INDEXNOW!=='enabled'||context.site?.id!=='02f41e9e-497c-4e0f-ab58-09821a4368ea'||
    deploy?.published!==true||deploy.context!=='production')return;
 await dispatchSearch(deploy.id,now+27000,'backlog');
}