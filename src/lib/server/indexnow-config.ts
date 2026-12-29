import 'server-only';
import {origin,publicDatabase,publicPaths,releasedLocales} from './search-config.mjs';
import {adminMaintenanceEnabled} from '../admin/maintenance';

export function runtimeKey(build:string){
 const key=process.env.WELMITY_INDEXNOW_KEY;
 if(process.env.WELMITY_SEARCH_BUILD!=='active'||process.env.WELMITY_INDEXNOW!=='enabled'||
   !/^[a-f0-9]{24}$/.test(build)||build!==process.env.WELMITY_OUTBOUND_BUILD||
   process.env.SITE_ID!=='02f41e9e-497c-4e0f-ab58-09821a4368ea'||process.env.WELMITY_ADMIN_ORIGIN!==origin||
   process.env.WELMITY_USE_REMOTE_CATALOG!=='true'||process.env.WELMITY_USE_REMOTE_CMS!=='true'||
   process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'')!==publicDatabase||
   !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_')||
   releasedLocales.some(lang=>!['ar','fr','bn','ru','es','pt','sw','hi','ur'].includes(lang))||adminMaintenanceEnabled()||!key||!/^[a-f0-9]{32}$/.test(key))return;
 return key;
}

export function indexKey(request:Request){
 if(request.headers.get('host')!==new URL(origin).host||new URL(request.url).origin!==origin)return;
 return runtimeKey(process.env.WELMITY_OUTBOUND_BUILD??'');
}