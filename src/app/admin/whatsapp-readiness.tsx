'use client';
import {useState} from 'react';
import {useSnapshotRead} from './use-safe-refresh';

type Readiness = {
 provider:'Twilio';
 checks:{account:boolean;apiKey:boolean;apiSecret:boolean;sender:boolean;otpTemplate:boolean};
 transportConfigured:boolean;otpTransportFlag:boolean;mobileVerificationFlag:boolean;
 providerVerified:false;operationsEnabled:false;
};
const checkRows = [
 ['Account identifier','account'],
 ['API key identifier','apiKey'],
 ['API key secret present','apiSecret'],
 ['WhatsApp sender format','sender'],
 ['Authentication template identifier','otpTemplate']
] as const;
export default function WhatsAppReadiness(){
 const [data,setData]=useState<Readiness|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[reload,setReload]=useState(0);
 useSnapshotRead(background=>{
  const ac=new AbortController();if(!background){setLoading(true);setError('');setData(null)}
  fetch('/api/welmity-admin?module=whatsapp-readiness',{cache:'no-store',credentials:'same-origin',signal:ac.signal})
   .then(async r=>{
    if(!ac.signal.aborted&&[401,403].includes(r.status)){setData(null);window.dispatchEvent(new Event('ems:denied'))}
    if(!r.ok)throw Error('Authorized configuration snapshot unavailable.');
    const v=await r.json();
    if(v.provider!=='Twilio'||!v.checks||checkRows.some(([,k])=>typeof v.checks[k]!=='boolean')||typeof v.transportConfigured!=='boolean'||typeof v.otpTransportFlag!=='boolean'||typeof v.mobileVerificationFlag!=='boolean'||v.providerVerified!==false||v.operationsEnabled!==false)throw Error('Invalid configuration snapshot.');
    if(!ac.signal.aborted)setData(v as Readiness);
   }).catch(()=>{if(!background&&!ac.signal.aborted)setError('Configuration status unavailable.');})
   .finally(()=>{if(!ac.signal.aborted)setLoading(false);});
  return()=>ac.abort();
 },[reload],'whatsapp');
 const label=(value:boolean|undefined)=>loading?'Checking…':value===undefined?'Unavailable':value?'Present / valid format':'Missing or invalid';
 const flag=(value:boolean|undefined)=>loading?'Checking…':value===undefined?'Unavailable':value?'Enabled':'Disabled';
 return <section className="wk-panel"><span className="wc-kicker">PROVIDER CONFIGURATION</span>
  <h2>WhatsApp readiness</h2><p>Local configuration inspection. No provider requests.</p>
  <dl className="wcom-readiness"><div><dt>Provider</dt><dd>Twilio</dd></div>
   <div><dt>Transport configuration</dt><dd>{label(data?.transportConfigured)}</dd></div>
   {checkRows.map(([name,key])=><div key={key}><dt>{name}</dt><dd>{label(data?.checks[key])}</dd></div>)}
   <div><dt>Existing OTP transport flag</dt><dd>{flag(data?.otpTransportFlag)}</dd></div>
   <div><dt>Mobile verification flag</dt><dd>{flag(data?.mobileVerificationFlag)}</dd></div>
   <div><dt>Provider connection / template approval</dt><dd>See separate provider verification below</dd></div>
   <div><dt>Operational messaging</dt><dd>Disabled — preparation only</dd></div>
  </dl>
  {error&&<p className="wa-error" role="alert">{error}</p>}
  
  <p className="wcom-muted">A valid local format does not prove provider authentication, template approval or plan eligibility. Existing authentication settings are unchanged.</p>
 </section>;
}
