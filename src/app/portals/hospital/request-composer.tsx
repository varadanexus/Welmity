'use client';
import {Workflow,stage,useGuide,Summary,Difference} from '@/components/portal/workflow';
import {label} from '@/lib/partner';
import {blank,describe,dateOK,windowProblem,type WindowChange} from '@/lib/schedule-request';
import {WindowChanges} from './window-changes';
import {Attachments} from './attachments';
import {create,hints} from './request-labels';
import type {Portal} from './use-portal';
import type {Row} from './navigation';

const identity=['Hospital identity','name branch_name hospital_type description'],location=['Address & website','address city state country website'];
const plans:Record<string,string[][]>={registration:[['Representative','representative designation phone'],identity,location,['Authority','authority']],profile:[identity,location],contact:[['Message to WELMITY','subject message'],['Supporting documents','']],files:[['Document details','document_title renewal_date'],['Private PDF','']],users:[['Access & work email','request work_email'],['Responsibilities','responsibility']],doctors:[['Doctor identity','new_doctor_name professional_email'],['Clinical role','department designation'],['Appointment & hours','appointment schedule']]};
const optional=['branch_name','website','renewal_date','state','hospital_type'];
const details=['name','reference','designation','department','starts_on','expires_on'];
const last='Final Review & Submission';
export function Composer({c}:{c:Portal}){
 const d=c.data!,p=d.page,{item,values:v,file}=c.draft,kind=p==='doctors'&&v.change_type;
 const schedule=kind==='Schedule change',legacy=!!item.id&&!v.changes&&!v.amendment&&!!kind;
 const card:Row={...item.baseline,...(item.payload?.schedule_context||v.schedule_context||{})},scope=d.scope||{};
 const rows:WindowChange[]=v.changes||[blank(card.branch_zone||card.windows?.[0]?.zone)];
 const summary=rows.map(x=>describe(x,card.windows)).join('\n');
 const attachment=p==='contact',busy=c.busy||attachment&&!!c.attachments.batch.pending;
 const groups=kind?[['Doctor & Hospital Affiliation',''],...(schedule?[['Existing Consultation Schedule','']]:[]),[schedule?'Proposed Schedule Changes':'Proposed Affiliation Changes',legacy?'effective_date proposal':schedule?'':'amendment department designation effective_date expires_on proposal'],['Reason & Supporting Information','reason']]:plans[p];
 const proposalIndex=schedule?2:1;
 const keys=(i:number)=>groups[i][1].split(' ').filter(k=>k&&!(p==='doctors'&&!kind&&(v.doctor||d.test&&k==='professional_email')&&['professional_email','new_doctor_name'].includes(k)));
 const problem=(i:number)=>{
  if(kind&&i===0&&!card.name)return 'Reopen the authorized affiliation.';
  if(schedule&&!legacy&&i===proposalIndex)return windowProblem(rows,card);
  if(p==='files'&&i===1&&(!file||file.size>524288))return 'Select a PDF up to 512 KiB. Drafts save metadata only.';
  if(attachment&&i===1&&c.attachments.blocked)return 'Resolve incomplete attachments.';
  if(p==='doctors'&&!kind&&d.test&&!v.doctor)return 'Select a linked TEST doctor in the invitation directory.';
  for(const k of keys(i)){
   const value=String(v[k]??'').trim();
   if(!value){if(optional.includes(k)||k==='expires_on'||k==='proposal'&&!legacy)continue;return `Complete ${label(k)}.`}
   if(k==='country'&&!/^[A-Z]{2}$/.test(value)||k.endsWith('email')&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)||k==='website'&&!/^https:\/\/[^\s@]+$/i.test(value)||['effective_date','expires_on','renewal_date'].includes(k)&&!dateOK(value)||k==='expires_on'&&value<v.effective_date||k==='authority'&&value!=='Confirmed'||d.test&&p==='doctors'&&value.includes('@'))return `Check ${label(k)}.`;
  }
 };
 const stages=groups.map(([title],i)=>stage(title,problem(i),keys(i).some(k=>!!v[k])||!!(schedule&&i===2&&v.changes),attachment&&i===1&&!c.attachments.batch.files.length));
 stages.push(stage(last));
 const guide=useGuide(stages,item.state==='Correction'||!!item.feedback,item.feedback,!!item.id),index=guide.index;
 function change(patch:Row,file?:File){guide.reset();c.change(patch,file)}
 const input=(k:string)=>{
  const value=v[k]??'',long=['message','description','schedule','responsibility','reason','proposal'].includes(k),options=k==='amendment'?['Amend','End affiliation']:null;
  const update=(s:string)=>change({[k]:k==='country'?s.toUpperCase():s});
  return <label key={k} className={long?'wf-wide':''}>{hints[k]||label(k)}{optional.includes(k)||k==='expires_on'||k==='proposal'&&!legacy?' (optional)':' *'}
   {k==='authority'?<input type="checkbox" checked={value==='Confirmed'} onChange={e=>update(e.target.checked?'Confirmed':'')}/>:options?<select value={value} onChange={e=>update(e.target.value)}><option value="">Choose action</option>{options.map(x=><option key={x}>{x}</option>)}</select>:long?<textarea rows={4} maxLength={['description','message','proposal'].includes(k)?2000:['reason','schedule'].includes(k)?500:150} value={value} onChange={e=>update(e.target.value)}/>:<input type={['effective_date','renewal_date','expires_on'].includes(k)?'date':k.endsWith('email')?'email':'text'} maxLength={['website','address'].includes(k)?500:['city','state','hospital_type'].includes(k)?100:150} value={value} onChange={e=>update(e.target.value)}/>}
  </label>;
 };
 const files=attachment?c.attachments.batch.files.map(x=>x.name):file?[file.name]:[];
 const view=(i:number,review:boolean)=>{
  if(kind&&i===0)return <Summary values={card} keys={details}/>;
  if(schedule&&i===1)return <p style={{whiteSpace:'pre-line'}}>{card.consultation_hours||'No recorded windows for this affiliation.'}</p>;
  if(schedule&&!legacy&&i===2)return review?<p style={{whiteSpace:'pre-line'}}>{summary}</p>:<WindowChanges card={card} rows={rows} change={changes=>change({changes})}/>;
  if(p==='files'&&i===1)return review?files.join(', '):<label>PDF · up to 512 KiB (reselect after reopening a draft)<input type="file" accept="application/pdf" onChange={e=>change({},e.target.files?.[0])}/>{file?.name}</label>;
  if(attachment&&i===1)return review?files.join(', ')||'No attachments':<Attachments c={c}/>;
  if(p==='doctors'&&!kind&&i===0&&v.doctor)return <p>{item.selected||v.subject||item.payload?.subject||'Selected doctor'}</p>;
  return review?<Difference before={kind?card:item.baseline||d.current} after={Object.fromEntries(keys(i).map(k=>[k,v[k]]))} caption="Current"/>:<div className="wf-grid">{keys(i).map(input)}</div>;
 };
 if(attachment&&c.attachments.batch.hidden)return <button onClick={()=>c.attachments.patch({hidden:false})}>Continue request</button>;
 return <Workflow title={kind||create[p]} reference={`${d.test?'TEST · ':''}${item.id?item.id.slice(0,8)+' · R'+item.rev:'New request'}`} state={item.state||'Draft'} steps={guide.states} index={index} go={guide.move} feedback={item.feedback} error={c.error||guide.message} dirty={c.draft.dirty} close={c.close} busy={busy}
  footer={guide.actions(busy,keep=>keep&&!c.draft.dirty&&item.id?Promise.resolve(item):c.run('save',{},keep),()=>void c.run('submit'))}>
  <p>{[scope.name||scope.organization_name||v.name,scope.branch_name||v.branch_name].filter(Boolean).join(' · ')}</p>
  {d.test?<p className="wf-alert">TEST · Practice only. No messages, bookings or live changes.</p>:<small>Do not include patient information.</small>}
  {legacy&&<p>Original text proposal · retained as submitted. No structured windows inferred.</p>}
  {guide.final?<>{groups.map(([title],i)=><div key={title} className="wf-card"><button onClick={()=>guide.move(i)}>Edit · {title}</button>{view(i,true)}</div>)}{guide.review}</>:<fieldset disabled={c.busy}>{view(index,false)}</fieldset>}
 </Workflow>;
}