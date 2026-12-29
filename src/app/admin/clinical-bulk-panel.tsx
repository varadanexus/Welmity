import {useState} from 'react';
import {manifest,type BulkRow} from '../../lib/clinical-bulk';
import {fields,type Register} from '../../lib/clinical';

const stages={inform:'Publish as information',assign:'Assign team',prepare:'Fill missing fields',submit:'Submit for review',start:'Begin review',verify:'Bind signed declaration',approve:'Approve revisions',publish:'Publish reviewed editions',category:'Set category'};
type Stage=keyof typeof stages;
type Props={data:Register;rows:BulkRow[];save:(op:string,payload:Record<string,unknown>)=>Promise<void>;task:(work:()=>Promise<void>)=>Promise<void>};
const shared=['scope','disclosure','sources'] as const;
async function hash(input:BufferSource){
 const bytes=await crypto.subtle.digest('SHA-256',input);
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export default function BulkPanel({data,rows,save,task}:Props){
 const options=(Object.keys(stages) as Stage[]).filter(k=>rows.some(r=>r.actions.includes(k)));
 const [stage,choose]=useState<Stage>(options.find(k=>!['assign','category','prepare'].includes(k))??options[0]??'submit');
 const [values,set]=useState<Record<string,string>>({}),[dates,date]=useState<Record<string,string>>({});
 const [skip,exclude]=useState<string[]>([]),[file,attach]=useState<File>();
 const can=(r:BulkRow)=>r.actions.includes(stage)&&(stage!=='prepare'||shared.some(k=>values[k]?.trim()&&!r.copy[k].trim()));
 const candidates=rows.filter(can),targets=candidates.filter(r=>!skip.includes(r.path));
 const blocked=rows.filter(r=>r.blocked||!r.actions.includes(stage)&&!r.requirements.length).length;
 const lines=manifest(targets),dated=stage==='publish'||stage==='approve';
 const day=(r:BulkRow)=>(stage==='publish'&&r.publishedOn)||dates[r.path]||values.day||'';
 const today=new Date().toISOString().slice(0,10);
 function complete(r:BulkRow){
  if(dated)return /^\d{4}-\d{2}-\d{2}$/.test(day(r))&&(stage==='approve'?day(r)>today:day(r)<=today);
  if(stage==='assign')return !!((values.author||r.author)&&values.reviewer&&values.speciality?.trim()&&values.qualification?.trim());
  if(stage==='category')return !!values.category?.trim();
  if(stage==='verify')return !!file?.size&&file.size<=2097152;
  return true;
 }
 const ready=candidates.filter(complete);
 const statements:Partial<Record<Stage,string>>={
  inform:'I authorize public release of the original guides or saved headline, summary and body if edited, without credits or review fields. Emergency pages retain fixed warnings only.',
  verify:'I verified the authentic signed document lists every included path and exact revision below. I checked each author, consent, reviewer identity, qualification and competence for that scope.',
  approve:'I personally reviewed every included revision and its references within my professional competence and confirm the expiry dates.',
  publish:'I authorize public release of each included edition and its credits and confirm each genuine original publication date.',
  assign:'These credentials apply to every included resource. Reassignment cancels existing approval and evidence.',
  prepare:'These entries apply to every blank field indicated. I checked the references for each resource.'
 };
 const statement=statements[stage]??'I confirm the included resources and this change.';
 function update(key:string,value:string){set({...values,[key]:value})}
 function submit(form:HTMLFormElement){
  const attest=new FormData(form).get('attest')==='yes';
  if(!targets.length||!attest||!confirm(`${stages[stage]} · ${targets.length} included, ${rows.length-targets.length} unchanged?`))return;
  void task(async()=>{
   const op='bulk-'+stage;
   const payload:Record<string,unknown>={...values,actor:data.me,attest,confirm:op,manifest:await hash(new TextEncoder().encode(lines)),
    items:targets.map(r=>({path:r.path,version:r.version,...(dated?{[stage==='approve'?'expires':'publishedOn']:day(r)}:{})}))};
   if(stage==='verify'){
    if(!file?.size||file.size>2097152)throw Error('Select the registered signed declaration, up to 2 MiB.');
    payload.proof=await hash(await file.arrayBuffer());
   }
   await save(op,payload);
  });
 }
 return <section className="ce-panel ce-bulk"><h2>Bulk publication & optional review · {rows.length} selected</h2>
  <div>{options.map(k=><button key={k} aria-pressed={stage===k} onClick={()=>{choose(k);set({});date({});attach(undefined);exclude([])}}>{stages[k]} ({rows.filter(r=>r.actions.includes(k)).length})</button>)}</div>
  {!options.length&&<p>No available action for your role and these records.</p>}
  <h3>{stages[stage]} · readiness before confirmation</h3>
  <p>{ready.length} ready for this step · {rows.length-ready.length-blocked} incomplete · {blocked} blocked or closed. Only checked rows will change.</p>
  <div className="ce-bar">
   {stage==='assign'&&<>{(['author','reviewer'] as const).map(k=><label key={k}>{k}<select value={values[k]??''} onChange={e=>update(k,e.target.value)}><option value="">{k==='author'?'Keep each existing author':'Choose reviewer'}</option>{data.people.map(p=><option key={p.id} value={p.id}>{p.name} · {p.id.slice(-6)}</option>)}</select></label>)}
   {(['speciality','qualification'] as const).map(k=><label key={k}>{k}<input maxLength={k==='speciality'?120:180} value={values[k]??''} onChange={e=>update(k,e.target.value)}/></label>)}</>}
   {stage==='category'&&<label>Internal category<input maxLength={80} value={values.category??''} onChange={e=>update('category',e.target.value)}/></label>}
   {stage==='prepare'&&<><p>Fill blanks only. Leave unrelated fields empty. Edit exceptions individually.</p>{shared.map(k=><label key={k}>{fields[k]}<textarea maxLength={k==='sources'?3000:500} value={values[k]??''} onChange={e=>update(k,e.target.value)}/></label>)}</>}
   {dated&&<label>{stage==='approve'?'Common future expiry':'Common original publication date'} (UTC)<input type="date" value={values.day??''} onChange={e=>update('day',e.target.value)}/></label>}
  </div>
  <div className="ce-bulk-grid">{rows.map(r=><div className="ce-row" key={r.path}>
   <div style={{flex:'1 1 420px'}}><label><input type="checkbox" disabled={!can(r)} checked={targets.includes(r)} onChange={e=>{attach(undefined);exclude(e.target.checked?skip.filter(p=>p!==r.path):[...skip,r.path])}}/> {r.title} · {r.status}</label>
    <small>{r.path} · v{r.version} · {r.revision||'No current revision'}</small>
    {stage!=='inform'&&<small>Author: {r.credit.author||'—'} · Reviewer: {r.credit.reviewer||'—'} · {r.credit.speciality} {r.credit.qualification} · Evidence: {r.verified?'bound':'missing'} · Expiry: {r.expires||'—'}</small>}
    <small className="ce-blocked">{stage==='inform'?(can(r)?(r.urgent?'Fixed safety page':'Ready for publication'):r.blocked?r.requirements[0]:'Complete headline, summary and body'):r.requirements.join(' · ')}</small>
    {targets.includes(r)&&!complete(r)&&<small>Complete the {dated?'UTC date':'shared details'} before confirming.</small>}
    <details><summary>Inspect saved copy and references</summary>{(Object.keys(fields) as (keyof typeof fields)[]).map(k=><p key={k} style={{whiteSpace:'pre-wrap'}}>{fields[k]}: {r.copy[k]||(stage==='prepare'&&values[k]?`Proposed: ${values[k]}`:'—')}</p>)}</details>
   </div>
   {dated&&targets.includes(r)&&<label>{stage==='approve'?'Expiry':'Original publication'}<input type="date" readOnly={stage==='publish'&&!!r.publishedOn} value={day(r)} onChange={e=>date({...dates,[r.path]:e.target.value})}/></label>}
  </div>)}</div>
  {stage==='verify'&&<div key={lines}><label>Copy these exact lines into the declaration before signing<textarea readOnly rows={6} value={lines}/></label>
   <label>Registered signed declaration (≤2 MiB)<input type="file" accept="application/pdf,image/png,image/jpeg" onChange={e=>{e.currentTarget.closest('section')?.querySelector('form')?.reset();attach(e.target.files?.[0])}}/></label>
   <small>Non-confidential evidence only. No patient data. Compare the signed file with this list manually; EMS matches the file digest, not the signature or contents.</small></div>}
  <form key={JSON.stringify([stage,lines,values,dates,file?.name])} onSubmit={e=>{e.preventDefault();submit(e.currentTarget)}}>
   <label><input required type="checkbox" name="attest" value="yes"/> {statement}</label>
   <button disabled={!targets.length||!targets.every(complete)}>{stages[stage]} · {targets.length}</button>
  </form>
 </section>;
}