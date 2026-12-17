// AMITY_SAFETY_V1: accept bounded navigation JSON only; never forward free text.
export async function readNavigationJson(request:Request):Promise<unknown>{
 if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw Error('Unsupported content type');
 const reader=request.body?.getReader();if(!reader)throw Error('Missing body');
 const decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,raw='';
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>512){await reader.cancel();throw Error('Body too large');}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();return JSON.parse(raw) as unknown;}
 finally{reader.releaseLock();}
}
export const cloudPreviewAllowed=(environment:string|undefined,preview:string|undefined,managed:string|undefined)=>environment==='development'&&preview==='true'&&managed==='true';
