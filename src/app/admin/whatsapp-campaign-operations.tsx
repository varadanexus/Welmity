'use client';
import {useState} from 'react';
import Icon from './command-icons';
import {request,useData,useCampaignRights} from './whatsapp-campaign-controls';
type Settings={revision:number;enabled:boolean;stopped:boolean;marketing:boolean;scheduled:boolean;maximum:number;per_hour:number;maximum_enabled:boolean;hour_enabled:boolean};
type Change={recorded_at:string;actor:string;setting:string;previous_value:boolean|number;new_value:boolean|number;revision:number};
type Snapshot={settings:Settings;history:Change[];capable:boolean};
const permissions=[['enabled','Campaign execution','Allow reviewed campaigns to process.','whatsapp-campaigns'],['marketing','Marketing campaigns','Requires separate Marketing consent and template permission.','users'],['scheduled','Scheduled processing','Allow authorized jobs to start when due.','schedules']] as const;
const limits=[['maximum_enabled','maximum','Recipients per campaign',5000,'Eligible jobs at launch and dispatch. Technical selection ceiling: 5,000.'],['hour_enabled','per_hour','Maximum processing attempts per hour',60,'Campaign reservations in the last 60 minutes, including retries. One job per scheduled tick.']] as const;
const time=(v:string)=>new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST';
const display=(v:boolean|number)=>typeof v==='boolean'?v?'On':'Off':v.toLocaleString('en-IN');
export default function CampaignOperations({prerequisites}:{prerequisites:boolean}){
 const {data,state,reload}=useData<Snapshot & {prerequisites?:boolean}>({op:'controls',group:false});
 return <>{state}{data&&<Panel key={data.settings.revision} snapshot={data} prerequisites={data.prerequisites??prerequisites} reload={reload}/>}</>;
}
function Panel({snapshot,prerequisites,reload}:{snapshot:Snapshot;prerequisites:boolean;reload:()=>void}){
 const {settings:v,capable,history}=snapshot;
 const can=useCampaignRights();
 const [draft,set]=useState(v),[busy,lock]=useState(false),[error,warn]=useState('');
 const active=capable&&prerequisites&&v.enabled&&!v.stopped;
 const changes=[...permissions.map(([k,label])=>[k,label] as const),...limits.flatMap(([flag,k,label])=>[[flag,label+' limit'],[k,label]] as const)]
  .filter(([k])=>draft[k]!==v[k]).map(([k,label])=>`${label}: ${display(v[k])} → ${display(draft[k])}`);
 async function apply(op:'saveControls'|'releaseStop'|'emergency'){
  const prompt=op==='saveControls'?changes.join('\n')+'\nSave settings? Enabling permissions can resume authorized jobs. The emergency stop will not change.':op==='releaseStop'?'Release emergency stop? Campaign execution will remain off. Unsaved edits will be discarded.':'Stop campaign execution and turn off all campaign permissions? Accepted messages cannot be recalled.';
  if(busy||!window.confirm(prompt))return;
  lock(true);warn('');try{await request({op,group:false,confirm:true,...op==='saveControls'?{settings:draft}:op==='releaseStop'?{revision:v.revision}:{}});reload()}
  catch(e){warn((e as Error).message)}finally{lock(false)}
 }
 return <section className="wk-panel woc-campaign"><h2>Campaign availability</h2>
  <div className="woc-flags"><span data-on={capable}>Infrastructure: {display(capable)}</span>
   {permissions.map(([k,label])=><span key={k} data-on={active&&v[k]}>{label}: {display(active&&v[k])}</span>)}<span>Worker health: unverified</span></div>
  <small>Revision {v.revision} · {history[0]?`${time(history[0].recorded_at)} · ${history[0].actor}`:'No recorded changes'}</small>
  <section className="woc-stop"><h3><Icon name="alerts"/> {v.stopped?'Campaign execution stopped':'Emergency stop released'}</h3>
   <p>{v.stopped?'New campaign submissions are blocked.':'Stop new campaign submissions immediately.'} Messages already accepted by the provider cannot be recalled.</p>
   <button type="button" disabled={busy||!can(v.stopped?'release':'emergency')} onClick={()=>apply(v.stopped?'releaseStop':'emergency')}>{v.stopped?'Review and Release Emergency Stop':'Emergency Stop'}</button></section>
  {error&&<p role="alert">{error} <button onClick={reload}>Reload settings</button></p>}
  <form onSubmit={e=>{e.preventDefault();void apply('saveControls')}}><fieldset disabled={busy||!can('configure')}><legend>Campaign permissions</legend>
   <small>Individual Inbox messaging is independent. Changes require recent sign-in. Delegates must retain enforced limits.</small>
   {permissions.map(([k,label,hint,icon])=>{
    const reason=v.stopped?'Emergency stop active':!capable?'Infrastructure disabled':!prerequisites?'Check template, callback and budget controls':k!=='enabled'&&!draft.enabled?'Enable campaign execution first':'';
    return <label key={k} className="woc-switch"><Icon name={icon}/><span><strong>{label}</strong><small>{hint} Effective: {display(active&&v[k])}. {reason}</small></span>
     <input type="checkbox" role="switch" checked={draft[k]} disabled={!draft[k]&&!!reason} onChange={e=>set({...draft,[k]:e.target.checked})}/></label>;
   })}
   <h3>Processing limits</h3><div className="woc-grid">{limits.map(([flag,k,label,max,hint])=><div key={k}>
    <label className="woc-switch"><span>{label}</span><input type="checkbox" role="switch" checked={draft[flag]} onChange={e=>set({...draft,[flag]:e.target.checked})}/></label>
    <input type="number" aria-label={label} required min={1} max={max} disabled={!draft[flag]} value={draft[k]||''} onChange={e=>set({...draft,[k]:Number(e.target.value)})}/>
    <small>{hint} {draft[flag]?'':'Application quota off; technical safeguards remain.'}</small></div>)}</div>
   {changes.map(line=><small key={line}>{line}</small>)}<button className="wwa-primary" disabled={!changes.length}>Save Settings</button></fieldset></form>
  <h3>Activity & audit</h3>{!history.length&&<p>No campaign configuration changes recorded.</p>}
  <ul className="woc-audit">{history.map(h=><li key={`${h.revision}:${h.setting}`}><strong>{h.setting.replace('campaign.','').replaceAll('_',' ')}</strong> {display(h.previous_value)} → {display(h.new_value)}<small>{h.actor} · {time(h.recorded_at)} · Revision {h.revision}</small></li>)}</ul>
 </section>;
}