// Synthetic provider responses only. This module never performs I/O.
const {createHash,randomUUID}=require('node:crypto');
module.exports=function mockDrive({drive,parent,root}){
 const folder='application/vnd.google-apps.folder';
 const items=new Map([[root,{id:root,parents:[parent],name:'Inbound Attachments',mimeType:folder}]]);
 const bytes=new Map();
 const save=(meta,payload)=>{
  if(items.has(meta.id))return new Response(null,{status:409});
  items.set(meta.id,meta);
  if(payload)bytes.set(meta.id,payload);
  return Response.json({id:meta.id},{status:201});
 };
 return (u,init={})=>{
  const {pathname:p,searchParams:q}=u;
  if(p==='/token'&&init.method==='POST')return Response.json({access_token:'synthetic-drive-token',expires_in:3600,token_type:'Bearer'});
  if(p==='/drive/v3/files/generateIds')return Response.json({ids:['qa_'+randomUUID()]});
  if(p==='/drive/v3/files'&&(!init.method||init.method==='GET'))return Response.json({files:[]});
  if(p==='/drive/v3/files'&&init.method==='POST')return save(JSON.parse(init.body));
  if(p==='/upload/drive/v3/files'&&init.method==='POST'){
   const boundary=new Headers(init.headers).get('content-type').split('boundary=')[1];
   const body=Buffer.from(init.body),sep=Buffer.from('\r\n\r\n');
   const first=body.indexOf(sep),second=body.indexOf('\r\n--'+boundary,first+4),third=body.indexOf(sep,second)+4;
   if(first<0||second<0||third<4)throw Error('Invalid mock multipart request');
   return save(JSON.parse(body.subarray(first+4,second)),body.subarray(third,body.length-Buffer.byteLength('\r\n--'+boundary+'--\r\n')));
  }
  const file=p.match(/^\/drive\/v3\/files\/([\w-]+)(\/permissions)?$/);
  if(!file)throw Error('Unexpected mock Drive operation');
  if(file[2])return Response.json({permissions:[]});
  const item=items.get(file[1]),payload=bytes.get(file[1]);
  if(!item)return new Response(null,{status:404});
  if(q.get('alt')==='media')return payload?new Response(payload):new Response(null,{status:404});
  return Response.json({...item,driveId:drive,trashed:false,capabilities:{canAddChildren:true,canDownload:true},...(payload&&{size:String(payload.length),sha256Checksum:createHash('sha256').update(payload).digest('hex')})});
 };
};