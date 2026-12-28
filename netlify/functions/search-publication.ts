import {createHmac} from 'node:crypto';

// Send only a deployment signal; never forward the event or accept URLs.
export default {
 async deploySucceeded({deploy}:{deploy:{id:string;siteId:string;context:string;publishedAt:string|null}}){
  const secret=process.env.WELMITY_SEARCH_SIGNAL;
  if(deploy.siteId!=='02f41e9e-497c-4e0f-ab58-09821a4368ea'||deploy.context!=='production'||!deploy.publishedAt||
    process.env.WELMITY_INDEXNOW!=='enabled'||!secret||!/^[a-f0-9]{64}$/.test(secret))return;
  const time=String(Date.now());
  const signature=createHmac('sha256',secret).update(`deploy:${deploy.id}:${time}`).digest('hex');
  const response=await fetch('https://www.welmity.com/api/search-publication',{method:'POST',redirect:'error',
   headers:{'x-search-time':time,'x-search-signature':signature},signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw new Error('Publication signal not acknowledged');
 },
};