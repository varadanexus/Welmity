import 'server-only';
import {origin} from './search-config.mjs';
import {adminMaintenanceEnabled} from '../admin/maintenance';

export function indexKey(request:Request){
 const key=process.env.WELMITY_INDEXNOW_KEY,secret=process.env.WELMITY_SEARCH_SIGNAL;
 if(!secret||secret===key||!/^[a-f0-9]{64}$/.test(secret))return;
 if(process.env.WELMITY_SEARCH_BUILD!=='active'||process.env.WELMITY_INDEXNOW!=='enabled'||
   !process.env.WELMITY_OUTBOUND_BUILD||process.env.SITE_ID!=='02f41e9e-497c-4e0f-ab58-09821a4368ea'||
   process.env.WELMITY_ADMIN_ORIGIN!==origin||request.headers.get('host')!==new URL(origin).host||
   new URL(request.url).origin!==origin||adminMaintenanceEnabled()||!key||!/^[-a-zA-Z0-9]{32,128}$/.test(key))return;
 return key;
}