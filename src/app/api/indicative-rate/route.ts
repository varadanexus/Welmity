import {createRates} from '../../../lib/rates';
const pair=createRates();
export async function GET(request:Request){
 if(process.env.NODE_ENV!=='development')return new Response(null,{status:404});
 const query=new URL(request.url).searchParams;
 return Response.json(await pair(query.get('from')||'',query.get('to')||''),{headers:{'Cache-Control':'private, no-store'}});
}
