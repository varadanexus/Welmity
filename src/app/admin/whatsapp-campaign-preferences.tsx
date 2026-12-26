'use client';
import {useState} from 'react';
import {fieldTypes,type Choice,type InputField} from '../../lib/admin/whatsapp-template-messaging';
import {request,useData,Select,useCampaignRights} from './whatsapp-campaign-controls';

type Event={id:string;purpose:string;state:string;source:string;recorded_at:string;evidence?:{reference:string;policy:string;notes:string}};
export function Preferences({id}:{id:string}){
 const can=useCampaignRights();
 const {data,state,reload}=useData<{events:Event[]}>({op:'preferences',group:false,id});
 const [purpose,set]=useState('marketing'),[error,warn]=useState(''),[busy,lock]=useState(false);
 const current=(p:string)=>data?.events.find(e=>e.purpose===p);
 const prior=current(purpose),marketing=purpose==='marketing';
 return <section className="wlt-availability"><h3>Messaging Preferences</h3>{state}{data&&<>
  <p>Marketing: {current('marketing')?.state||'Not recorded'} · All campaigns: {current('all_block')?.state||'No restriction'} · Marketing restriction: {current('marketing_block')?.state||'None'}</p>
  <p>Releasing a restriction does not restore consent. Never enter medical or identity details.</p>
  <Select required label="Permission or restriction" value={purpose} options={['marketing','all_block','marketing_block']} change={set}/>
  <form key={purpose} autoComplete="off" onSubmit={async e=>{
   e.preventDefault();const fields=Object.fromEntries(new FormData(e.currentTarget));
   if(!confirm(`Confirm ${purpose.replaceAll('_',' ')}: ${fields.state}? This will be audited.`))return;
   lock(true);warn('');try{await request({op:'preferenceChange',group:false,id,purpose,...fields,previous:prior?.id??null,confirm:true});reload()}catch(e){warn((e as Error).message)}finally{lock(false)}
  }}>
   <label>Decision<select name="state" required><option value="">Choose</option>{(marketing?prior?.state==='granted'?['withdrawn']:prior?['granted']:['granted','declined']:prior?.state==='blocked'?['released']:['blocked']).filter(can).map(s=><option key={s}>{s}</option>)}</select></label>
   <label>Source or reason<select name="source" required><option value="">Choose</option>{(marketing?['written','web_form','direct']:['administrative','recipient_opt_out','invalid_destination','other']).map(s=><option key={s} value={s}>{s.replaceAll('_',' ')}</option>)}</select></label>
   <label>Evidence reference<input name="reference" required maxLength={100}/></label><label>Policy version<input name="policy" required maxLength={100}/></label>
   <label>Administrative notes<input name="notes" maxLength={300}/></label><button disabled={busy}>Confirm preference</button>
  </form>{error&&<p role="alert">{error}</p>}
  <details><summary>Preference history ({data.events.length})</summary>{data.events.map(e=><p key={e.id}>{new Date(e.recorded_at).toLocaleString()} · {e.purpose} · {e.state} · {e.source} · {e.evidence?.reference} {e.evidence?.policy} {e.evidence?.notes}</p>)}</details>
 </>}</section>;
}
export function CampaignGrant({id,revision}:{id:string;revision:number}){
 const can=useCampaignRights();
 const {data,state,reload}=useData<{item:Choice}>({op:'campaignPermission',group:false,id});
 const [edited,set]=useState<InputField[]>(),[error,warn]=useState(''),[busy,lock]=useState(false);
 const item=data?.item,fields=edited??item?.fields??[];
 async function save(enabled:boolean){
  if(!item||!confirm(`${enabled?'Authorize':'Revoke'} campaign messaging for ${item.name} r${revision}? This will not launch a campaign.`))return;
  lock(true);warn('');try{await request({op:'campaignGrant',group:false,id,revision,version:item.version,enabled,fields,confirm:true});set(undefined);reload()}catch(e){warn((e as Error).message)}finally{lock(false)}
 }
 return <section className="wlt-availability"><h3>Campaign Messaging</h3>{state}{item&&(item.revision!==revision?<p>Reopen the current template.</p>:<>
  <p>{item.enabled?'Authorized':'Off'} · {item.category} · r{revision} · Authorization v{item.version}. Independent of Inbox and launch approval.</p>
  {fields.map((f,i)=><div key={f.key}><label>Variable {f.key}<input value={f.label} maxLength={80} onChange={e=>set(fields.map((v,n)=>n===i?{...v,label:e.target.value}:v))}/></label>
   <Select label="Validation" required value={f.type} options={Object.keys(fieldTypes)} change={type=>set(fields.map((v,n)=>n===i?{...v,type:type as InputField['type']}:v))}/></div>)}
  {item.reason?<p>{item.reason}</p>:can('enable')&&<button disabled={busy} onClick={()=>save(true)}>Authorize campaign fields</button>}
  {item.enabled&&can('disable')&&<button disabled={busy} onClick={()=>save(false)}>Revoke campaign messaging</button>}{error&&<p role="alert">{error}</p>}
 </>)}</section>;
}