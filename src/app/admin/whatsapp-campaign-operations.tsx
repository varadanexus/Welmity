'use client';
import {useState} from 'react';
import {request,useData} from './whatsapp-campaign-controls';
type Settings={revision:number;enabled:boolean;stopped:boolean;marketing:boolean;scheduled:boolean;maximum:number;per_hour:number};
export default function CampaignOperations(){
 const {data,state,reload}=useData<{capable:boolean;settings:Settings}>({op:'controls',group:false});
 const [error,warn]=useState(''),[busy,lock]=useState(false);
 async function save(settings?:Settings){
  if(!data||busy||!confirm(settings?'Apply campaign limits and permissions? Enabling may resume authorized work.':'Stop all campaign processing? Already accepted messages cannot be recalled.'))return;
  lock(true);warn('');try{await request({op:settings?'saveControls':'emergency',group:false,settings,confirm:true});reload()}catch(e){warn((e as Error).message)}finally{lock(false)}
 }
 const v=data?.settings;
 return <section className="wk-panel"><h2>Campaigns</h2>{state}{error&&<p role="alert">{error}</p>}{data&&v&&<>
  <p>Infrastructure: {data.capable?'Available':'Disabled'} · Execution: {v.stopped?'Emergency stop':v.enabled?'Authorized':'Off'} · Revision {v.revision}</p>
  <p>These controls do not change individual Inbox permissions. Accepted messages cannot be recalled.</p>
  <button className="wa-secondary" disabled={busy} onClick={()=>save()}>Emergency stop</button>
  <form key={v.revision} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void save({revision:v.revision,enabled:f.has('enabled'),stopped:false,scheduled:f.has('scheduled'),marketing:f.has('marketing'),maximum:Number(f.get('maximum')),per_hour:Number(f.get('per_hour'))})}}>
   <fieldset disabled={busy} className="woc-grid"><legend>Owner authorization</legend>
    {(['enabled','marketing','scheduled'] as const).map((key,i)=><label key={key}><input type="checkbox" name={key} defaultChecked={v[key]}/> {['Campaign execution','Marketing campaigns','Scheduled processing'][i]}</label>)}
    <label>Recipients per campaign<input name="maximum" type="number" required min={1} max={5000} defaultValue={v.maximum}/></label>
    <label>Maximum processing attempts per hour<input name="per_hour" type="number" required min={1} max={60} defaultValue={v.per_hour}/></label></fieldset>
   <button className="wwa-primary" disabled={busy}>{v.stopped?'Review settings and release stop':'Confirm campaign settings'}</button>
  </form></>}</section>;
}