'use client';
import {useEffect,useRef,useState} from 'react';
import Icon from './command-icons';
import {editable,fixedUtility,issues,kinds,languages,variableIds,fieldsForBody,validSample,workflow,type ButtonSpec,type Draft,type Form} from '../../lib/admin/whatsapp-template-builder';

export function Preview({body,header,footer,buttons,media,fields,raw}:{body:string;header:string;footer:string;buttons:{title:string;type:string}[];media?:string;fields?:Form['fields'];raw?:boolean}){
 function substitute(text:string){
  return text.split(/(\{\{[1-9]\d*\}\})/).map((token,i)=>{
   if(!(i%2)||!fields)return token;
   const value=fields[Number(token.slice(2,-2))-1]?.sample;
   return !value||!validSample(value)?<mark key={i} title="Sample required">{token}</mark>:raw?token:value;
  });
 }
 return <div className="wlt-chat"><small><Icon name="whatsapp" size={18}/> Simulated WhatsApp preview</small><article dir="auto">
  {media&&<div className="wlt-media"><Icon name="media"/> {media} · not loaded</div>}
  {header&&<strong>{header}</strong>}<p>{body?body.split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/).map((v,i)=>{
   if(i%2===0)return substitute(v);
   const Tag=v.startsWith('*')?'b':v.startsWith('_')?'em':'s';
   return <Tag key={i}>{substitute(v.slice(1,-1))}</Tag>;
  }):'Message preview'}</p>
  {footer&&<small>{footer}</small>}{buttons.map((b,i)=><div key={i}><Icon name={b.type==='URL'?'external':b.type.startsWith('PHONE')?'call-management':'wa-reply'} size={15}/>{b.title||b.type}</div>)}
 </article></div>;
}
export type Change=(body:Record<string,unknown>)=>Promise<Draft>;
const types={QUICK_REPLY:'Quick reply',URL:'Website URL',PHONE:'Telephone call'};
export type Gate={enabled?:boolean;infrastructure?:boolean|null};
export function WriteNotice({enabled,infrastructure}:Gate){
 const on=infrastructure===true&&enabled===true;
 const title=typeof infrastructure!=='boolean'||typeof enabled!=='boolean'?'Configuration could not be verified':!infrastructure?'Infrastructure capability disabled':on?'Template submissions are enabled':'Template submissions are disabled';
 return <div className="wlt-notice" role="status"><Icon name={on?'wa-select':'wa-info'} size={19}/><div><b>{title}</b>
  <small>{on?'Only final confirmation submits to Twilio. Approval does not authorize sending.':infrastructure&&enabled===false?'Submissions are disabled in Operations Control. You can still save drafts and preview templates.':'You can still edit and review drafts. Provider submissions are unavailable.'}</small></div>
  <a href="/admin/workspaces/whatsapp?page=whatsapp-operations&section=templates" target="_blank" rel="noopener noreferrer">Manage settings <Icon name="external" size={14}/></a></div>;
}
export default function Editor({initial,draft,close,change,enabled,infrastructure,copy,localCopy,utilityOnly=false}:Gate&{initial:Form;draft?:Draft;close:()=>void;change:(body:Record<string,unknown>)=>Promise<Draft|null>;copy?:boolean;localCopy?:boolean;utilityOnly?:boolean}){
 const dialog=useRef<HTMLDialogElement>(null),area=useRef<HTMLTextAreaElement>(null);
 const [f,set]=useState(()=>{
  const fields=fieldsForBody(initial.body,initial.fields);
  return (!draft||editable(draft))&&JSON.stringify(fields)!==JSON.stringify(initial.fields)?{...initial,fields}:initial;
 }),[saved,store]=useState(draft),[review,check]=useState(false),[preview,show]=useState(false);
 const [raw,toggle]=useState(false),[attempted,validate]=useState(false),[touched,touch]=useState<Record<string,boolean>>({});
 const ids=variableIds(f.body),completed=ids.filter(id=>validSample(f.fields[id-1]?.sample||'')).length;
 const summary=useRef<HTMLDivElement>(null);
 const mark=(key:string)=>touch(prev=>({...prev,[key]:true}));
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
 function patch(v:Partial<Form>){
  if(utilityOnly&&v.body!==undefined&&/[{}]/.test(v.body)){fail('Use fixed Utility text without variables.');return}
  if(v.body!==undefined)v.fields=fieldsForBody(v.body,f.fields);
  set({...f,...v});fail('');
 }
 function insert(marker?:string){
  const el=area.current!,a=el.selectionStart,b=el.selectionEnd;
  let next=1;while(ids.includes(next))next++;
  const token=marker?marker+(f.body.slice(a,b)||'text')+marker:`{{${next}}}`;
  const body=f.body.slice(0,a)+token+f.body.slice(b);
  if(body.length>1024){fail('Not enough space in the message body.');return}
  patch({body});mark('body');
  requestAnimationFrame(()=>{el.focus();el.setSelectionRange(marker&&a===b?a+1:a+token.length,a+token.length-(marker&&a===b?1:0))});
 }
 async function openReview(){
  validate(true);show(false);toggle(false);
  if(errors.length){requestAnimationFrame(()=>summary.current?.focus());return}
  if(!saved||dirty){if(!await perform('save'))return}
  check(true);
 }
 async function perform(action:'save'|'submit'){
  if(utilityOnly&&!fixedUtility(f)){fail('Use fixed Utility text without variables.');return false}
  wait(true);fail('');
  try{
   const d=await change({action,id:saved?.id,revision:saved?.revision,...(action==='save'?{form:f}:{confirm:true,name:f.name})});
   if(action==='submit'||d===null){close();return false}
   store(d);set(d.form);return true;
  }catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 function update(i:number,value:Partial<ButtonSpec>){patch({buttons:f.buttons.map((b,j)=>i===j?{...b,...value}:b)})}
 return <dialog className="wlt-editor" aria-label="Template builder" ref={dialog} onCancel={e=>{e.preventDefault();leave()}}>
  <header><Icon name="cms" size={23}/><div><h2>{review?'Review submission':locked?'Resume approval':saved?'Edit draft':'Create Template'}</h2><small>Create and preview WhatsApp business templates.</small></div>
   <small role="status">{busy?'Working…':dirty?'Unsaved changes':saved?`${workflow[saved.state]} · v${saved.revision}`:'New draft'}</small>
   {!review&&<button className="wlt-toggle" onClick={()=>show(!preview)}>{preview?'Editor':'Preview'}</button>}<button aria-label="Close editor" disabled={busy} onClick={leave}><Icon name="wa-close"/></button></header>
  <div className="wlt-work" key={String(review)+preview} data-preview={review?'both':String(preview)}>
   <div>{utilityOnly?<p className="wlt-notice">Utility text only. Do not include variables or private information.</p>:<WriteNotice enabled={enabled} infrastructure={infrastructure}/>}{review||locked?<div className="wlt-sheet"><h3>{f.name}</h3><p>{f.category} · {languages[f.language as keyof typeof languages]} · {kinds[f.kind]}</p>
    <p>Revision {saved?.revision} · {saved?.sid?`Reuse ${saved.sid}`:'Create new Twilio content'}</p>
    <h4>Sample values for review</h4>{f.fields.map((v,i)=><p key={i}>{`{{${i+1}}}`} {v.label}: {v.sample}</p>)}{!f.fields.length&&'No variables'}
    <p>Media: none · {f.buttons.length} buttons</p>{f.buttons.map((b,i)=><p key={i}>{types[b.type]} · {b.title} {b.target}</p>)}
    <p>Local validation passed. Confirm that all examples are synthetic. Twilio and WhatsApp determine final classification and approval.</p><strong>Submitting does not send a message or authorize dispatch.</strong></div>:
   <fieldset disabled={busy}>
    {copy&&!saved&&<p className="wlt-warning">New copy. Verify the name, content and category. {localCopy?'Check the copied sample values before review.':'Provider media, destinations and original samples are not copied.'}</p>}
    <div className="wlt-sheet"><h3><span>01</span> Template information</h3>
     <label>Template name<input value={f.name} maxLength={64} placeholder="appointment_reminder" onBlur={()=>mark('name')} onChange={e=>{mark('name');patch({name:e.target.value})}}/></label>
     {(attempted||touched.name)&&errors[0]?.includes('for the name')&&<small className="wlt-error">{errors[0]}</small>}
     <div className="wlt-pair"><label>Category<select disabled={utilityOnly} value={f.category} onChange={e=>patch({category:e.target.value as Form['category']})}><option>UTILITY</option>{!utilityOnly&&<option>MARKETING</option>}</select></label>
      <label>Language<select value={f.language} onChange={e=>patch({language:e.target.value})}>{Object.entries(languages).map(([k,v])=><option key={k} value={k}>{v} · {k}</option>)}</select></label></div>
     <small>{f.category==='UTILITY'?'Use for specific requested updates, not promotions.':'Use for promotions and engagement.'} WhatsApp and Twilio determine the final category. No authentication content.</small>
     {!utilityOnly&&<><label>Content type<select value={f.kind} onChange={e=>{const kind=e.target.value as Form['kind'];if(kind==='twilio/text'&&(f.buttons.length||f.header||f.footer)&&!confirm('Remove the header, footer and buttons?'))return;patch({kind,header:'',footer:'',buttons:[]})}}>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}<option disabled>Image / video / document — unavailable</option></select></label>
     <small>{!card&&'Choose Interactive card for a header, footer and buttons. '}Media requires approved public sample hosting. Private files cannot be used.</small></>}
    </div>
    <div className="wlt-sheet"><h3><span>02</span> Message content</h3>
     {card&&<label>Text header (optional)<input value={f.header} maxLength={60} onChange={e=>patch({header:e.target.value})}/></label>}
     <label htmlFor="wlt-body">Message body</label>
     <div className="wlt-format">{['*','_','~'].map((m,i)=>{
      const title=['Bold','Italic','Strikethrough'][i];
      return <button key={m} aria-label={title} title={title} onMouseDown={e=>e.preventDefault()} onClick={()=>insert(m)}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={i===0?3:2} aria-hidden="true"><path d={['M7 4h6a4 4 0 0 1 0 8H7zm0 8h7a4 4 0 0 1 0 8H7z','M10 4h10M4 20h10M15 4 9 20','M18 7C17 2 6 2 6 8q0 3 6 4t6 4c0 6-11 5-12 1M2 12h20'][i]}/></svg></button>;
     })}{!utilityOnly&&<button disabled={card||ids.length>=20} onClick={()=>insert()}>Insert Variable</button>}<small>{f.body.length}/1024</small></div>
     <textarea id="wlt-body" dir="auto" ref={area} rows={7} value={f.body} maxLength={1024} onBlur={()=>mark('body')} onChange={e=>{mark('body');patch({body:e.target.value})}}/>
     {(attempted||touched.body)&&errors.filter(e=>/^(Include|Check placeholder|Place a word|Use each|Separate|This editor)/.test(e)).map(e=><small key={e} className="wlt-error">{e}</small>)}
     {card&&<small>Use Text for dynamic variables. Card submissions currently support static content only.</small>}
     {card&&<label>Footer (optional)<input value={f.footer} maxLength={60} onChange={e=>patch({footer:e.target.value})}/></label>}
     {card&&errors.filter(e=>e.startsWith('Header and footer')).map(e=><small key={e} className="wlt-error">{e}</small>)}
    </div>
    {!utilityOnly&&<div className="wlt-sheet wlt-variables"><h3><span>03</span> Variables &amp; Sample Values</h3>
     <small>Sample values are shared with Twilio for template review. Use fictional examples only. Never enter patient, contact, passport or medical information.</small>
     {!ids.length?<div className="wlt-actions"><small>No variables in this message.</small>{!card&&<button onClick={()=>insert()}>Insert Variable</button>}</div>:<>
      <p aria-live="polite">{ids.length} variable{ids.length===1?'':'s'} · {completed} samples completed</p>
      {ids.map(id=>{
       const i=id-1,field=f.fields[i],token=`{{${id}}}`;
       const duplicate=f.fields.some((x,j)=>j!==i&&x.label.trim().toLowerCase()===field.label.trim().toLowerCase());
       const valid=validSample(field.sample),named=field.label.trim()&&!duplicate;
       return <div className="wlt-mapping" key={id}>
        <code>{token}</code>
        {(['label','sample'] as const).map(k=>{
         const key=k+id,invalid=(attempted||touched[key])&&!(k==='label'?named:valid);
         return <label key={k}>{k==='label'?'Local label':'Sample value *'}
          <input value={field[k]} aria-invalid={!!invalid} autoComplete="off" placeholder={k==='label'?'Purpose':'Fictional example'} maxLength={k==='label'?60:120}
           onBlur={()=>mark(key)} onChange={e=>{mark(key);patch({fields:f.fields.map((x,j)=>i===j?{...x,[k]:e.target.value}:x)})}}/>
          {invalid&&<small className="wlt-error">{k==='label'?'Use a unique label.':'Enter a single-line example.'}</small>}</label>;
        })}
        <span className="wlt-state" aria-label={valid&&named?'Complete':'Incomplete'}><Icon name={valid&&named?'wa-select':'wa-info'} size={16}/></span>
        <button aria-label={`Remove ${token}`} title="Remove placeholder and sample" onClick={()=>patch({body:f.body.replaceAll(token,'')})}><Icon name="wa-bin" size={16}/></button>
       </div>;
      })}
      <small>Labels stay in WELMITY. Removing a placeholder clears its sample without renumbering the others.</small>
     </>}
    </div>}
    {card&&<div className="wlt-sheet"><h3><span>04</span> Interactive buttons</h3><small>Up to three replies, or one website and one telephone number.</small>
     {f.buttons.map((b,i)=><div key={i} onBlur={()=>mark('buttons')}><label>{types[b.type]} title<input maxLength={20} value={b.title} onChange={e=>update(i,{title:e.target.value})}/></label>
      {b.type!=='QUICK_REPLY'&&<label>{b.type==='PHONE'?'International phone':'HTTPS destination'}<input value={b.target} maxLength={512} onChange={e=>update(i,{target:e.target.value})}/></label>}
      <button onClick={()=>patch({buttons:f.buttons.filter((_,j)=>j!==i)})}>Remove button</button></div>)}
      {(attempted||touched.buttons)&&errors.filter(e=>/^(Button|Use unique|Use a phone|Use a public|Add at least)/.test(e)).map(e=><small key={e} className="wlt-error">{e}</small>)}
     <div className="wlt-actions">{(Object.keys(types) as ButtonSpec['type'][]).map(type=><button key={type} disabled={type==='QUICK_REPLY'?f.buttons.length>=3||f.buttons.some(b=>b.type!==type):f.buttons.some(b=>b.type==='QUICK_REPLY'||b.type===type)} onClick={()=>patch({buttons:[...f.buttons,{type,title:'',target:''}]})}>{types[type]}</button>)}</div></div>}
    <div className="wlt-sheet" tabIndex={-1} ref={summary}><h3><span>05</span> Validation and review</h3>
     <small>{errors.length?'Save incomplete drafts at any time. Review checks required fields.':'Local checks passed. Review saves a draft before confirmation.'}</small>
     {attempted&&!!errors.length&&<div className="wlt-warning" role="alert"><b>Validation required</b>{errors.map(e=><p key={e}>{e}</p>)}</div>}
    </div>
   </fieldset>}</div>
   <aside>{!review&&!!ids.length&&<div className="wlt-modes"><button aria-pressed={!raw} onClick={()=>toggle(false)}>Sample values</button><button aria-pressed={raw} onClick={()=>toggle(true)}>Placeholders</button></div>}
    <Preview {...f} raw={raw&&!review}/><small>Simulation only · No message will be sent.</small></aside>
  </div>
  <footer>{error&&<span role="alert">{error}</span>}
   {review?<><button disabled={busy} onClick={leave}>Back</button><button className="wlt-primary" disabled={!enabled||!infrastructure||busy||!ready} onClick={()=>perform('submit')}>Submit for WhatsApp Approval</button></>:<>
    {!locked&&<button disabled={busy} onClick={()=>perform('save')}>Save Draft</button>}{(!utilityOnly||enabled)&&<button className="wlt-primary" disabled={busy} onClick={openReview}>Review &amp; Submit</button>}</>}
  </footer>
 </dialog>;
}