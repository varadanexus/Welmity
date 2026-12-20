'use client';
import {useEffect,useRef,useState} from 'react';
import Icon from './command-icons';
import {editable,issues,kinds,languages,renderSample,workflow,type ButtonSpec,type Draft,type Form} from '../../lib/admin/whatsapp-template-builder';

export function Preview({body,header,footer,buttons,media}:{body:string;header:string;footer:string;buttons:{title:string;type:string}[];media?:string}){
 return <div className="wlt-chat"><small><Icon name="whatsapp" size={18}/> Simulated WhatsApp preview</small><article dir="auto">
  {media&&<div className="wlt-media"><Icon name="media"/> {media} · not loaded</div>}
  {header&&<strong>{header}</strong>}<p>{body?body.split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/).map((v,i)=>i%2===0?v:v.startsWith('*')?<b key={i}>{v.slice(1,-1)}</b>:v.startsWith('_')?<em key={i}>{v.slice(1,-1)}</em>:<s key={i}>{v.slice(1,-1)}</s>):'Message preview'}</p>
  {footer&&<small>{footer}</small>}{buttons.map((b,i)=><div key={i}><Icon name={b.type==='URL'?'external':b.type.startsWith('PHONE')?'call-management':'wa-reply'} size={15}/>{b.title||b.type}</div>)}
 </article></div>;
}
export type Change=(body:Record<string,unknown>)=>Promise<Draft>;
const types={QUICK_REPLY:'Quick reply',URL:'Website URL',PHONE:'Telephone call'};
export type Gate={enabled?:boolean;infrastructure?:boolean|null};
export function WriteNotice({enabled,infrastructure}:Gate){
 if(infrastructure===true&&enabled===true)return null;
 return <small role="status">{typeof infrastructure!=='boolean'?'Unavailable — configuration could not be verified.':infrastructure?'Template creation and approval submissions are disabled in Operations Control.':'Unavailable — infrastructure capability disabled.'} <a href="/admin/workspaces/whatsapp?page=whatsapp-operations&section=templates" target="_blank" rel="noopener noreferrer">Operations Control ↗</a></small>;
}
export default function Editor({initial,draft,close,change,enabled,infrastructure,copy}:Gate&{initial:Form;draft?:Draft;close:()=>void;change:Change;copy?:boolean}){
 const dialog=useRef<HTMLDialogElement>(null),area=useRef<HTMLTextAreaElement>(null);
 const [f,set]=useState(initial),[saved,store]=useState(draft),[review,check]=useState(false),[preview,show]=useState(false);
 const [busy,wait]=useState(false),[error,fail]=useState('');
 const dirty=saved?JSON.stringify(f)!==JSON.stringify(saved.form):copy||initial!==f;
 const errors=issues(f),card=f.kind==='whatsapp/card',locked=!!saved&&!editable(saved);
 const ready=!errors.length&&saved&&!dirty&&(!locked||['created','approval_failed'].includes(saved.state));
 useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close()},[]);
 useEffect(()=>{
  if(!dirty&&!busy)return;
  function protect(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true}
  window.addEventListener('beforeunload',protect);return ()=>window.removeEventListener('beforeunload',protect);
 },[dirty,busy]);
 function leave(){if(busy)return;if(review){check(false);return}if(!dirty||confirm('Discard unsaved template changes?'))close()}
 function patch(v:Partial<Form>){set({...f,...v});fail('')}
 function insert(marker?:string){
  const el=area.current!,a=el.selectionStart,b=el.selectionEnd;
  const token=marker?marker+(f.body.slice(a,b)||'text')+marker:`{{${f.fields.length+1}}}`;
  patch({body:f.body.slice(0,a)+token+f.body.slice(b),...(!marker&&{fields:[...f.fields,{label:'',sample:''}]})});
  requestAnimationFrame(()=>{el.focus();el.setSelectionRange(a+token.length,a+token.length)});
 }
 async function perform(action:'save'|'submit'){
  wait(true);fail('');
  try{
   const d=await change({action,id:saved?.id,revision:saved?.revision,...(action==='save'?{form:f}:{confirm:true,name:f.name})});
   if(action==='submit'){close();return}
   store(d);set(d.form);
  }catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 function update(i:number,value:Partial<ButtonSpec>){patch({buttons:f.buttons.map((b,j)=>i===j?{...b,...value}:b)})}
 return <dialog className="wlt-editor" aria-label="Template builder" ref={dialog} onCancel={e=>{e.preventDefault();leave()}}>
  <header><div><small>WhatsApp Content / Templates</small><h2>{review?'Review submission':locked?'Resume approval':saved?'Edit draft':'Create Template'}</h2></div>
   {!review&&<button className="wlt-toggle" onClick={()=>show(!preview)}>{preview?'Editor':'Preview'}</button>}<button aria-label="Close editor" disabled={busy} onClick={leave}><Icon name="wa-close"/></button></header>
  <div className="wlt-work" key={String(review)+preview} data-preview={review?'both':String(preview)}>
   <div>{review||locked?<div className="wlt-sheet"><h3>{f.name}</h3><p>{f.category} · {f.language} · {kinds[f.kind]}</p>
    <p>Revision {saved?.revision} · {saved?.sid?`Reuse ${saved.sid}`:'Create new Twilio content'}</p>
    <h4>Sample values for review</h4>{f.fields.map((v,i)=><p key={i}>{`{{${i+1}}}`} {v.label}: {v.sample}</p>)}{!f.fields.length&&'No variables'}
    <p>Media: none · {f.buttons.length} buttons</p>{f.buttons.map((b,i)=><p key={i}>{types[b.type]} · {b.title} {b.target}</p>)}
    <p>Local validation passed. Confirm that all examples are synthetic. Twilio and WhatsApp determine final classification and approval.</p><strong>Submitting does not send a message or authorize dispatch.</strong></div>:
   <fieldset disabled={busy}>
    {copy&&<p className="wlt-warning">New copy. Change the name and content. Verify language and category. Provider media, destinations, unsupported components and original samples are not copied.</p>}
    <div className="wlt-sheet"><h3>Template settings</h3>
     <label>Template name<input value={f.name} maxLength={64} placeholder="appointment_reminder" onChange={e=>patch({name:e.target.value})}/></label>
     <div className="wlt-pair"><label>Category<select value={f.category} onChange={e=>patch({category:e.target.value as Form['category']})}><option>UTILITY</option><option>MARKETING</option></select></label>
      <label>Language<select value={f.language} onChange={e=>patch({language:e.target.value})}>{Object.entries(languages).map(([k,v])=><option key={k} value={k}>{v} · {k}</option>)}</select></label></div>
     <small>{f.category==='UTILITY'?'Use for specific requested updates, not promotions.':'Use for promotions and engagement.'} WhatsApp and Twilio determine the final category. No authentication content.</small>
     <label>Content type<select value={f.kind} onChange={e=>{const kind=e.target.value as Form['kind'];if(kind==='twilio/text'&&(f.buttons.length||f.header||f.footer)&&!confirm('Remove the header, footer and buttons?'))return;patch({kind,header:'',footer:'',buttons:[]})}}>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}<option disabled>Image / video / document — unavailable</option></select></label>
     <small>{!card&&'Choose Interactive card for a header, footer and buttons. '}Media requires approved public sample hosting. Private files cannot be used.</small>
    </div>
    <div className="wlt-sheet"><h3>Message</h3>
     {card&&<label>Text header (optional)<input value={f.header} maxLength={60} onChange={e=>patch({header:e.target.value})}/></label>}
     <label>Message body<textarea dir="auto" ref={area} rows={5} value={f.body} maxLength={1024} onChange={e=>patch({body:e.target.value})}/></label>
     <div className="wlt-actions">{['*','_','~'].map((m,i)=><button key={m} onClick={()=>insert(m)}>{['Bold','Italic','Strike'][i]}</button>)}<button disabled={card||f.fields.length>=20} onClick={()=>insert()}>Insert Variable</button><small>{f.body.length}/1024</small></div>
     {card&&<small>Use Text for dynamic variables. Card submissions currently support static content only.</small>}
     {card&&<label>Footer (optional)<input value={f.footer} maxLength={60} onChange={e=>patch({footer:e.target.value})}/></label>}
    </div>
    <div className="wlt-sheet"><h3>Variables · {f.fields.length}</h3><small>Use synthetic examples only. Samples go to Twilio. Never use patient or contact information.</small>
     {f.fields.map((v,i)=><div key={i}><b>{`{{${i+1}}}`}</b><div className="wlt-pair">{(['label','sample'] as const).map(k=><label key={k}>{k==='label'?'Local label':'Sample value'}<input maxLength={k==='label'?60:120} value={v[k]} onChange={e=>patch({fields:f.fields.map((x,j)=>i===j?{...x,[k]:e.target.value}:x)})}/></label>)}</div></div>)}
     {!!f.fields.length&&<button onClick={()=>patch({fields:f.fields.slice(0,-1),body:f.body.replaceAll(`{{${f.fields.length}}}`,'')})}>Remove last variable</button>}
    </div>
    {card&&<div className="wlt-sheet"><h3>Interactive buttons</h3><small>Up to three replies, or one website and one telephone number.</small>
     {f.buttons.map((b,i)=><div key={i}><label>{types[b.type]} title<input maxLength={20} value={b.title} onChange={e=>update(i,{title:e.target.value})}/></label>
      {b.type!=='QUICK_REPLY'&&<label>{b.type==='PHONE'?'International phone':'HTTPS destination'}<input value={b.target} maxLength={512} onChange={e=>update(i,{target:e.target.value})}/></label>}
      <button onClick={()=>patch({buttons:f.buttons.filter((_,j)=>j!==i)})}>Remove button</button></div>)}
     <div className="wlt-actions">{(Object.keys(types) as ButtonSpec['type'][]).map(type=><button key={type} disabled={type==='QUICK_REPLY'?f.buttons.length>=3||f.buttons.some(b=>b.type!==type):f.buttons.some(b=>b.type==='QUICK_REPLY'||b.type===type)} onClick={()=>patch({buttons:[...f.buttons,{type,title:'',target:''}]})}>{types[type]}</button>)}</div></div>}
   </fieldset>}
   {!!errors.length&&<div className="wlt-warning"><b>Validation required</b>{errors.map(e=><p key={e}>{e}</p>)}</div>}</div>
   <aside><Preview {...f} body={renderSample(f)}/><small>Simulation only · No message will be sent.</small></aside>
  </div>
  <footer>{error&&<span role="alert">{error}</span>}<WriteNotice enabled={enabled} infrastructure={infrastructure}/><small role="status">{busy?'Working…':dirty?'Unsaved changes':saved?`${workflow[saved.state]} · v${saved.revision}`:'New draft'}</small>
   {review?<><button disabled={busy} onClick={leave}>Back</button><button className="wlt-primary" disabled={!enabled||busy||!ready} onClick={()=>perform('submit')}>Confirm submission</button></>:<>
    {!locked&&<button disabled={busy} onClick={()=>perform('save')}>Save Draft</button>}<button className="wlt-primary" title="Save a valid revision first" disabled={!ready||busy} onClick={()=>check(true)}>Submit for Approval</button></>}
  </footer>
 </dialog>;
}