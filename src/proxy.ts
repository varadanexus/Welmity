import {NextResponse,type NextRequest} from 'next/server';
import {origin,publicPaths} from './lib/server/search-config.mjs';
import {aliasSource} from './lib/server/search-overrides';
import {readPublic} from './lib/catalog-server';
import {localeOf} from './lib/locales';

// Overwrite any caller-supplied value. Never use this header for authorization or indexing.
export async function proxy(request:NextRequest){
 const path=request.nextUrl.pathname;
 if(['GET','HEAD'].includes(request.method)&&aliasSource(path)&&process.env.WELMITY_USE_REMOTE_CMS==='true'&&request.nextUrl.origin===origin&&request.headers.get('host')===new URL(origin).host){
  const rows=await readPublic<{path:string;destination:string;code:string}>('welmity_search_aliases','select=path,destination,code&path=eq.'+encodeURIComponent(path)+'&limit=2');
  const rule=rows?.length===1?rows[0]:null;
  if(rule?.path===path&&publicPaths.includes(rule.destination)&&['307','308'].includes(rule.code)){
   const response=NextResponse.redirect(new URL(rule.destination,origin),rule.code==='308'?308:307);
   response.headers.set('Cache-Control','no-store');return response;
  }
 }
 const headers=new Headers(request.headers);
 const lang=localeOf(request.nextUrl.pathname.split('/')[1]);
  headers.set('x-welmity-language',lang);
 return NextResponse.next({request:{headers}});
}
// Match locale documents only. Keep this static literal aligned with locales.ts.
export const config={matcher:['/((?!api/|_next/|.*\\..*).*)']};