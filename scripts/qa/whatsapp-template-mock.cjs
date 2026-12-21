const fs=require('node:fs'),path=require('node:path'),{randomBytes}=require('node:crypto');
module.exports=tmp=>{
 const guarded=global.fetch;
 global.fetch=async(input,init)=>{
  const u=new URL(typeof input==='string'||input instanceof URL?input:input.url);
  if(!['content.twilio.com','api.twilio.com'].includes(u.hostname))return guarded(input,init);
  const {contents,mode}=JSON.parse(fs.readFileSync(path.join(tmp,'fixtures.json')));
  if(u.hostname==='content.twilio.com'&&(init?.method??'GET')==='GET'){
   if(u.pathname==='/v1/ContentAndApprovals')return Response.json({contents,meta:{next_page_url:null}});
   const t=contents.find(t=>u.pathname.split('/')[3]===t.sid);
   if(t)return Response.json(u.pathname.endsWith('/ApprovalRequests')?{account_sid:t.account_sid,sid:t.sid,whatsapp:t.approval_requests}:t);
  }
  if(u.hostname==='api.twilio.com'&&u.pathname.endsWith('/Messages.json')&&init?.method==='POST'){
   const b=Object.fromEntries(new URLSearchParams(init.body)),sid='SM'+randomBytes(16).toString('hex');
   if(!b.ContentSid||b.Body!==undefined||b.MediaUrl!==undefined)throw Error('Bad transport');
   fs.appendFileSync(path.join(tmp,'mock.jsonl'),JSON.stringify({b,sid})+'\n');
   if(mode==='held-rate'){
    for(let i=0;i<150&&!fs.existsSync(path.join(tmp,'release-rate'));i++)await new Promise(r=>setTimeout(r,50));
    return Response.json({code:20429,status:429},{status:429});
   }
   if(mode==='slow')await new Promise(r=>setTimeout(r,2200));
   if(mode==='timeout')throw Error('Synthetic timeout');
   if(mode==='rate')return Response.json({code:20429,status:429},{status:429});
   if(mode==='reject')return Response.json({code:21614,status:400},{status:400});
   return Response.json({sid,status:'queued'},{status:201});
  }
  throw Error('Unrecognized provider operation');
 };
};