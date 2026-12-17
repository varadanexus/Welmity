import {localRequest} from '../../../lib/amity-ai-preview';
import {recognizeOnServer} from '../../../lib/amity-medical-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(body:object,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
// First-party loopback development only. Never forwards text to an AI or terminology provider.
export async function POST(request:Request){
 if(process.env.NODE_ENV!=='development'||process.env.AMITY_SYNTHETIC_SOCIAL_TEST!=='true'||!localRequest(request))return reply({available:false},404);
 if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return reply({available:false},415);
 try{
  const reader=request.body?.getReader();if(!reader)return reply({available:false},400);
  const decoder=new TextDecoder();let raw='',bytes=0;
  for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>4096){await reader.cancel();return reply({available:false},413);}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();
  const data:unknown=JSON.parse(raw);if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).length!==1||!('text' in data)||typeof data.text!=='string'||!data.text.trim()||data.text.length>240)return reply({available:false},400);
  const result=await recognizeOnServer(data.text);return reply(result,result.available?200:503);
 }catch{return reply({available:false},400);}
}
