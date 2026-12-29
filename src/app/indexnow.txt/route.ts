import {indexKey} from '../../lib/server/indexnow-config';
export const dynamic='force-dynamic';
export function GET(request:Request){
 const key=indexKey(request);
 const headers=new Headers({'Content-Type':'text/plain; charset=utf-8','Cache-Control':'private, no-store','Netlify-CDN-Cache-Control':'no-store','X-Robots-Tag':'noindex'});
 if(key)headers.set('X-Welmity-Release',process.env.WELMITY_OUTBOUND_BUILD!);
 return new Response(key??null,{status:key?200:404,headers});
}