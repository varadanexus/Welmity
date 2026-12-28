import {indexKey} from '../../lib/server/indexnow-config';
export const dynamic='force-dynamic';
export function GET(request:Request){
 const key=indexKey(request);
 return new Response(key??null,{status:key?200:404,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
}