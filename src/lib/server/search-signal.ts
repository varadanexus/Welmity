import {createHmac,randomUUID} from 'node:crypto';

// Shared only by Netlify production publishers. No event payload or URL list crosses this boundary.
export async function signalSearch(build:string){
 const secret=process.env.WELMITY_SEARCH_SIGNAL;
 if(process.env.WELMITY_INDEXNOW!=='enabled'||process.env.WELMITY_ADMIN_MAINTENANCE_ENABLED==='true'||
    process.env.SITE_ID!=='02f41e9e-497c-4e0f-ab58-09821a4368ea'||!build||!secret||!process.env.WELMITY_INDEXNOW_KEY||
    !/^[a-f0-9]{64}$/.test(secret)||secret===process.env.WELMITY_INDEXNOW_KEY)return;
 const time=String(Date.now()),nonce=randomUUID();
 const signature=createHmac('sha256',secret).update(`publication:v2:${build}:${nonce}:${time}`).digest('hex');
 const response=await fetch('https://www.welmity.com/api/search-publication',{method:'POST',redirect:'error',
  headers:{'x-search-wake':nonce,'x-search-time':time,'x-search-signature':signature},signal:AbortSignal.timeout(22000)});
 if(response.status!==204)throw Error('Publication signal not acknowledged');
}