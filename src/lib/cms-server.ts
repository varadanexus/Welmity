import {cache} from 'react';
import {validateCmsValue,type CmsMap} from './cms-fields';
// Only published values are exposed; this never uses the admin connection or credentials.
export const getPublicCms=cache(async ():Promise<CmsMap>=>{
 if(process.env.WELMITY_USE_REMOTE_CMS!=='true')return {};
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key||!url.startsWith('https://')||!(key.startsWith('sb_publishable_')||key.split('.').length===3))return {};
 try{const headers:Record<string,string>={apikey:key};if(!key.startsWith('sb_publishable_'))headers.Authorization=`Bearer ${key}`;
 const response=await fetch(`${url.replace(/\/$/,'')}/rest/v1/welmity_cms_public?select=key,value`,{headers,cache:'no-store',signal:AbortSignal.timeout(5000)});
 if(!response.ok)return {};const rows:unknown=await response.json();if(!Array.isArray(rows))return {};
 const result:CmsMap={};for(const row of rows){if(row&&typeof row.key==='string'){const v=validateCmsValue(row.key,row.value);if(v!==null)result[row.key]=v;}}return result;
 }catch{return {};}
});
