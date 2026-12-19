// Isolated QA preload. Never forward any provider request to the network.
const fs=require('node:fs'),path=require('node:path'),{createHmac,createHash}=require('node:crypto');
const origin='http://127.0.0.1:3101',publicOrigin='https://qa.example.invalid';
const marker=()=>process.env.NODE_ENV==='development'&&process.env.WELMITY_LOCAL_QA==='true'&&/^welmity_waqa_[0-9a-f]{12}$/.test(process.env.QA_DB_NAME||'')&&fs.readFileSync(path.join(process.cwd(),'.welmity-qa-marker'),'utf8')===process.env.QA_DB_NAME;
if(!marker())throw Error('L9D preload requires disposable QA clone');
const original=global.fetch;
const account=process.env.WELMITY_TWILIO_ACCOUNT_SID,from=process.env.WELMITY_WHATSAPP_FROM;
const url='https://api.twilio.com/2010-04-01/Accounts/'+account+'/Messages.json';
const log=event=>fs.appendFileSync(path.join(process.cwd(),'qa-transport-events.jsonl'),JSON.stringify(event)+'\n');
const check=(v,m)=>{if(!v)throw Error('Mock provider: '+m)};
async function mock(input,init){
 const opt=init||{},headers=new Headers(opt.headers??(input instanceof Request?input.headers:undefined));
 check((opt.method??input.method)==='POST','POST required');
 check(headers.get('authorization')==='Basic '+Buffer.from(process.env.WELMITY_TWILIO_API_KEY_SID+':'+process.env.WELMITY_TWILIO_API_KEY_SECRET).toString('base64'),'synthetic auth required');
 check(headers.get('content-type')?.startsWith('application/x-www-form-urlencoded'),'form encoding required');
 const p=new URLSearchParams(opt.body instanceof URLSearchParams||typeof opt.body==='string'?opt.body:input instanceof Request?await input.clone().text():'');
 const target=new URL(p.get('StatusCallback')||'https://invalid.invalid');
 const request=target.searchParams.get('request'),proof=target.searchParams.get('proof');
 check(target.origin===publicOrigin&&target.pathname==='/api/welmity-whatsapp-webhook/status'&&/^[0-9a-f-]{36}$/.test(request||'')&&/^[0-9a-f]{64}$/.test(proof||'')&&target.search==='?request='+request+'&proof='+proof,'callback URL invalid');
 check(p.get('From')===from&&p.get('ContentRetention')==='discard'&&['whatsapp:+99999998','whatsapp:+999999999999999'].includes(p.get('To')),'non-synthetic addressing or retention');
 const scenario=request===process.env.QA_RACE_REQUEST?'race':request===process.env.QA_FREEFORM_REQUEST?'freeform':request===process.env.QA_TIMEOUT_REQUEST?'timeout':null;
 check(scenario,'unexpected outbound attempt');
 check(scenario==='freeform'?p.get('Body')==='Synthetic QA freeform'&&!p.has('ContentSid'):p.get('ContentSid')==='HX'+'f'.repeat(32)&&!p.has('Body'),'wrong transport payload');
 log({request,scenario,stage:'entered'});
 const sid='SM'+createHash('sha256').update(request).digest('hex').slice(0,32);
 if(scenario==='timeout')throw Error('Synthetic provider response lost without callback');
 if(scenario==='race'){
  const release=path.join(process.cwd(),'qa-release-race');
  const until=Date.now()+90000;
  while(!fs.existsSync(release)){if(Date.now()>until)throw Error('QA race release timeout');await new Promise(r=>setTimeout(r,50));}
 }
 async function callback(kind){
  const form=new URLSearchParams({AccountSid:account,From:from,To:p.get('To'),MessageSid:sid,MessageStatus:'delivered'});
  const actual=new URL(target.href);
  if(kind==='wrong-proof')actual.searchParams.set('proof',(proof[0]==='0'?'1':'0')+proof.slice(1));
  if(kind==='wrong-phone')form.set('To','whatsapp:+99999999');
  let signed=actual.href;for(const [k,v] of [...form.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0))signed+=k+v;
  const sig=createHmac('sha1',process.env.WELMITY_TWILIO_AUTH_TOKEN).update(signed).digest('base64');
  const res=await original(origin+actual.pathname+actual.search,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','X-Twilio-Signature':kind==='unsigned'?'invalid':sig},body:form,redirect:'error',signal:AbortSignal.timeout(90000)});
  await res.text();log({request,stage:kind,status:res.status});
  check(res.status===(['wrong-proof','wrong-phone','unsigned'].includes(kind)?403:200),'callback '+kind+' status '+res.status);
 }
 if(scenario==='race'){await callback('unsigned');await callback('wrong-proof');await callback('wrong-phone');}
 await callback('valid');await callback('replay');
 if(scenario==='freeform')throw Error('Synthetic response lost after verified callback');
 return new Response(JSON.stringify({sid,status:'queued'}),{status:201,headers:{'Content-Type':'application/json'}});
}
global.fetch=async function(input,init){
 const u=new URL(typeof input==='string'||input instanceof URL?input:input.url);
 if(u.href===url)return mock(input,init);
 if(u.origin!==origin||u.username||u.password)throw Error('QA external fetch blocked');
 return original.call(this,input,{...init,redirect:'error'});
};
