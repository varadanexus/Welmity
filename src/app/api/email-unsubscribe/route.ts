import {transaction} from '../../../lib/admin/db';
import {recordEvent} from '../../../lib/server/outbound-events';
import {service} from '../../../lib/server/outbound-worker';
const screen=(body:string)=>new Response(`<!doctype html><meta name="viewport" content="width=device-width"><title>WELMITY preferences</title><h1>WELMITY</h1>${body}`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'",'X-Robots-Tag':'noindex'}});
export function GET(){return screen('<form method="post"><button>Unsubscribe from WELMITY marketing emails</button></form>')}
export async function POST(request:Request){
 const token=new URL(request.url).searchParams.get('t')||'';
 if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(token))return new Response(null,{status:400});
 await transaction(async c=>{await service(c);const j=(await c.query('select id from welmity_admin.om_job where unsubscribe=$1',[token])).rows[0];if(j)await recordEvent(c,'campaign',j.id,'unsubscribe')});
 return screen('If the link is valid, marketing emails have been stopped.');
}