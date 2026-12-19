import {Buffer} from 'node:buffer';

export async function verifyLiveInboundTimestamp(
 sid:string,from:string,to:string
):Promise<string|null>{
 try{
  if(process.env.WELMITY_WHATSAPP_INBOX_CAPTURE!=='true')return null;
  if(!/^(SM|MM)[0-9a-fA-F]{32}$/.test(sid))return null;
  if(!/^whatsapp:\+[1-9]\d{7,14}$/.test(from))return null;
  if(to!==process.env.WELMITY_WHATSAPP_FROM?.trim())return null;

  const account=process.env.WELMITY_TWILIO_ACCOUNT_SID?.trim()??'';
  const key=process.env.WELMITY_TWILIO_API_KEY_SID?.trim()??'';
  const secret=process.env.WELMITY_TWILIO_API_KEY_SECRET?.trim()??'';

  if(!/^AC[0-9a-fA-F]{32}$/.test(account))return null;
  if(!/^SK[0-9a-fA-F]{32}$/.test(key)||!secret)return null;

  const response=await fetch(
   `https://api.twilio.com/2010-04-01/Accounts/${account}/Messages/${sid}.json`,
   {
    method:'GET',
    headers:{
     Authorization:'Basic '+Buffer.from(`${key}:${secret}`).toString('base64')
    },
    cache:'no-store',
    redirect:'error',
    signal:AbortSignal.timeout(4000)
   }
  );

  if(!response.ok)return null;

  const data=await response.json();

  if(data.sid!==sid||
     data.account_sid!==account||
     data.direction!=='inbound'||
     data.from!==from||
     data.to!==to)return null;

  if(typeof data.date_created!=='string')return null;

  const timestamp=Date.parse(data.date_created);

  if(!Number.isFinite(timestamp)||timestamp>Date.now())return null;

  return new Date(timestamp).toISOString();
 }catch{
  return null;
 }
}
