'use client';
import {useState} from 'react';
import type {Choice} from '../../lib/admin/whatsapp-template-messaging';
import type {Source} from '../../lib/admin/whatsapp-campaign';
import {Pages,request,Select,useData,useCampaignRights} from './whatsapp-campaign-controls';
import {Preferences} from './whatsapp-campaign-preferences';
import {Preview} from './whatsapp-template-editor';

type Rule={from:string;value:string;fallback:string};
type Recipient={id:string;name:string;suffix:string;manual:Record<string,string>;values:Record<string,string>;rendered?:string;reasons:string[]};
type Report={item:Choice;ticket:string;reviewed?:string;rows:Recipient[];reasons:string[];mappings:Record<string,Rule>;count:number;
 summary:{selected:number;unique:number;eligible:number;excluded:number;missing:number;consent:number;suppressed:number;priceRevision:number;unit:number;month:string;used:number;reserved:number;cost:number;available:number;after:number;cap:number;status:string;daily:number;limit:number;global:boolean}};
import {inrUnits} from '../../lib/admin/whatsapp-inr';
export const money=(v:number|null)=>v==null?'Unavailable':inrUnits(v);
export const amount=(v:number|null)=><span className="wcm-money">{money(v)}</span>;
const empty={from:'manual',value:'',fallback:''};
export default function Review({target,edit,changed,timing,launch}:{target:Source;edit:boolean;changed:(revision:number)=>void;timing:string;launch:(review:string)=>void}){
 const [page,go]=useState(0),[query,search]=useState(''),[reason,filter]=useState(''),[index,pick]=useState(0);
 const [key,field]=useState('1'),[selected,select]=useState<string[]>([]),[rule,set]=useState<Rule>(),[bulk,fill]=useState('');
 const [error,warn]=useState(''),[busy,lock]=useState(false);
 const {data,state,reload}=useData<Report>({op:'assess',group:false,target,page,query,reason});
 const row=data?.rows[index],m=rule??data?.mappings[key]??empty;
 const can=useCampaignRights();
 const move=(n:number,i=0)=>{go(n);pick(i);select([])};
 async function submit(changes?:object[]){
  if(!data||busy||!confirm(changes?'Save these values and invalidate any prior review?':'Confirm this exact audience, personalized messages and estimate? This does not launch or send.'))return;
  lock(true);warn('');try{
   const result=await request<{revision:number}>({target,group:false,confirm:true,...changes?{op:'map',changes}:{op:'confirmReview',ticket:data.ticket}});
   if(changes){changed(result.revision);set(undefined);select([]);fill('')}else reload();
  }catch(e){warn((e as Error).message)}finally{lock(false)}
 }
 const apply=(value:string)=>submit(selected.map(recipient=>({...empty,key,recipient,value})));
 const s=data?.summary;
 return <section>{state}{error&&<p role="alert">{error}</p>}{data&&s&&<fieldset disabled={busy} className="wcm-review">
  <div className="wcm-info"><strong>{data.item.name} · {data.item.category} · r{data.item.revision}</strong>
   <p>{s.selected} selected · Unique recipients: {s.unique} · {s.eligible} eligible · {s.excluded} excluded</p>
   <p>{s.missing} missing values · {s.consent} consent restrictions · {s.suppressed} suppressed</p>
   <p>{s.status} · {s.daily} / {s.limit??'No configured limit'} today · Global controls {s.global?'ready':'restricted'}</p>
   <p>INR planning rates · {s.month} v{s.priceRevision} · {amount(s.unit)} each · Estimate {amount(s.cost)}</p>
   <p>Cap {amount(s.cap)} · Ledger usage {amount(s.used)} including reservations {amount(s.reserved)} · Available {amount(s.available)} · After campaign {amount(s.after)}</p>
   <small>Includes failed attempts. Actual provider charges unavailable. Current limits and eligibility are not guaranteed for future dates.</small>
  </div>
  {edit&&data.item.fields.length>0&&<><h3>Variable mapping</h3><div className="wcm-fields">
   <label>Variable<select value={key} onChange={e=>{field(e.target.value);set(undefined);fill('')}}>{data.item.fields.map(f=><option key={f.key} value={f.key}>{f.label} · {f.type}</option>)}</select></label>
   <Select label="Default source" required value={m.from} options={['manual','fixed','name','first','organization','category','country']} change={from=>set({...empty,from})}/>
   {m.from==='fixed'?<label>Fixed value<input maxLength={256} value={m.value} onChange={e=>set({...m,value:e.target.value})}/></label>:<label>Explicit fallback (optional)<input maxLength={256} value={m.fallback} onChange={e=>set({...m,fallback:e.target.value})}/></label>}
   {can('map')&&<button onClick={()=>submit([{key,recipient:null,...m}])}>Save mapping</button>}</div>
   <small>Manual overrides take priority. Clearing restores the mapping. Times use IST. Avoid clinical and identity details.</small>
   <div className="wcm-fields"><label>Override for selected recipients<input maxLength={256} value={bulk} onChange={e=>fill(e.target.value)}/></label>
    {can('override')&&<><button disabled={!selected.length||!bulk} onClick={()=>apply(bulk)}>Apply to {selected.length}</button><button disabled={!selected.length} onClick={()=>apply('')}>Clear selected overrides</button></>}</div></>}
  <div className="wcm-fields"><label>Search recipients<input type="search" value={query} maxLength={100} onChange={e=>{move(0);search(e.target.value)}}/></label>
   <Select label="Eligibility" options={['Eligible','Excluded',...data.reasons]} value={reason} change={v=>{filter(v);move(0)}}/><button onClick={reload}>Recalculate</button></div>
  <div className="wcm-grid"><div><table><thead><tr><th>Recipient</th><th>{edit?'Value / status':'Eligibility'}</th></tr></thead><tbody>
   {data.rows.map((r,i)=><tr key={r.id}><td>{edit&&data.item.fields.length>0&&<input type="checkbox" aria-label={'Select '+r.name} checked={selected.includes(r.id)} onChange={e=>select(e.target.checked?[...selected,r.id]:selected.filter(x=>x!==r.id))}/>}
    <button aria-pressed={i===index} onClick={()=>pick(i)}>{r.name} · ••••{r.suffix}</button></td><td>{edit&&r.values[key]}<small>{r.reasons.join(' · ')||'Eligible'}</small></td></tr>)}
  </tbody></table>{!data.count&&<p>No matching recipients.</p>}<Pages count={data.count} page={page} go={move}/></div>
  {row&&<aside><h3>Simulation · {row.name}</h3><p>{row.reasons.join(' · ')||'Validated'}</p>
   <Preview body={row.rendered??data.item.body} header="" footer="" buttons={[]}/>
   <button disabled={!page&&!index} onClick={()=>index?pick(index-1):move(page-1,19)}>Previous recipient</button>
   <button disabled={page*20+index+1>=data.count} onClick={()=>index===19?move(page+1):pick(index+1)}>Next recipient</button>
   {can('preferences')&&<details key={row.id}><summary>Consent &amp; suppression</summary><Preferences id={row.id}/></details>}</aside>}</div>
  {!edit&&(data.reviewed?<><p role="status">Review confirmed. No messages sent. Confirmation expires after 15 minutes.</p>
   <button className="wlt-primary" disabled={!can(timing?'schedule':'launch')||!s.global||s.status!=='Within current estimated budget'} onClick={()=>{
    if(data.reviewed&&confirm(`Authorize ${data.item.category} messages to ${s.eligible} recipients? ${s.excluded} excluded. Estimated ${money(s.cost)}. ${timing||'Queue immediately'}. Submitted messages cannot be recalled.`))launch(data.reviewed);
   }}>{timing?'Schedule Campaign':'Launch Campaign'}</button></>:can('approve')?<button className="wlt-primary" disabled={!s.eligible||!s.unit} onClick={()=>submit()}>Approve reviewed campaign</button>:<p>Awaiting approval.</p>)}
 </fieldset>}</section>;
}