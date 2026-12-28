import {cache} from 'react';
import {publicDatabase} from './server/search-config.mjs';
import {validateCmsValue,type CmsMap} from './cms-fields';
// Only published values are exposed; this never uses the admin connection or credentials.
export const readPublishedCms=cache(async ():Promise<CmsMap|null>=>{
 if(process.env.WELMITY_USE_REMOTE_CMS!=='true')return process.env.WELMITY_SEARCH_BUILD==='active'?null:{};
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(url?.replace(/\/$/,'')!==publicDatabase||!key?.startsWith('sb_publishable_'))return null;
 try{const headers={apikey:key,Prefer:'count=exact'};
 const response=await fetch(`${publicDatabase}/rest/v1/welmity_cms_public?select=key,value&order=key.asc`,{headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
 if(!response.ok)return null;const rows:unknown=await response.json();if(!Array.isArray(rows))return null;
 if(response.headers.get('content-range')!==(rows.length?`0-${rows.length-1}/${rows.length}`:'*/0'))return null;
 const result:CmsMap={};
 for(const row of rows){
  if(!row||typeof row.key!=='string'||Object.hasOwn(result,row.key))return null;
  const value=validateCmsValue(row.key,row.value);
  if(value===null)return null;
  result[row.key]=value;
 }
 return result;
 }catch{return null;}
});
export const getPublicCms=cache(async ():Promise<CmsMap>=>await readPublishedCms()??{});
