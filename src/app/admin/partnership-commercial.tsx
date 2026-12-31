'use client';
import {useState} from 'react';
import {Hint} from './partnership-validation';
import {currencies,models,scopes,states,type Fields} from '../../lib/admin/partnership';
import {text,type Row} from './hospital-partnerships';

const sections=[
 ['Model & currency','state','model','currency'],['Scope & applicability','scope','applies','priority','override'],
 ['Calculation rules','basis','fixed','rate','tiers','minimum','maximum'],['Validity','starts','expires'],
 ['Payment & settlement','cycle','deadline'],['Tax & withholding','tax','taxRate','withholding'],
 ['Services','included','excluded'],['Cancellation & refunds','cancellation','refund'],
 ['Incentives & exceptions','incentives','adjustments','hospitalExceptions','scopeExceptions'],
 ['Confidential notes & review','privateNotes','reviewNote','legal','ethics','taxReview']
];
const titles:Fields={state:'Version status',model:'Commercial model',currency:'Contract currency',scope:'Scope level',applies:'Applies to',priority:'Precedence · 0–999',override:'Replacement rule',basis:'Eligible calculation basis',fixed:'Fixed amount',rate:'Percentage rate (%)',tiers:'Marginal tiers',minimum:'Minimum fee',maximum:'Maximum fee',starts:'Effective from',expires:'Valid through',cycle:'Payment cycle',deadline:'Settlement deadline / conditions',tax:'Tax treatment',taxRate:'Additive tax (%)',withholding:'Withholding details',included:'Included services',excluded:'Excluded services',cancellation:'Cancellation conditions',refund:'Refund conditions',incentives:'Conditional incentives',adjustments:'Contractual adjustments',hospitalExceptions:'Hospital exceptions',scopeExceptions:'Scope exceptions',privateNotes:'Private commercial notes',reviewNote:'Review reference / reason',legal:'Legal',ethics:'Professional ethics',taxReview:'Tax review'};
const lists:Record<string,string[]>={state:states.filter(s=>!['Agreed','Awaiting execution'].includes(s)),model:models,scope:scopes,currency:currencies,cycle:['Per transaction','Weekly','Monthly','Quarterly','Annual','Custom']};
const bands=(s:string)=>(s||'*:').split(/[,\n]/).map(v=>v.split(':').map(x=>x.trim()));
export const dateText=(v:unknown)=>v?new Date(text(v)+'T00:00:00').toLocaleDateString('en-GB',{dateStyle:'medium'}):'—';
const money=(v:string,c:string)=>{const [a,b]=v.split('.');return c+' '+a.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(b?'.'+b:'')};
function display(f:Fields,k:string){
 const v=f[k];if(!v)return '—';
 if(['fixed','minimum','maximum'].includes(k))return money(v,f.currency);
 if(['rate','taxRate'].includes(k))return v+'%';
 if(['starts','expires'].includes(k))return dateText(v);
 if(k==='tiers')return bands(v).map(([limit,r])=>`${r}% ${limit==='*'?'on remainder':'up to '+money(limit,f.currency)}`).join(' · ');
 return v;
}
export function CommercialForm({f,change,hospital,organization}:{f:Fields;change:(x:Fields)=>void;hospital:string;organization:string}){
 const [queries,search]=useState<Fields>({});
 const [tierMode,toggle]=useState(!!f.tiers),hybrid=f.model==='Hybrid',tiered=f.model==='Tiered'||hybrid&&tierMode,percent=f.model==='Percentage'||hybrid&&!tierMode;
 const rows=bands(f.tiers),write=(v:string[][])=>change({tiers:v.map(x=>x.join(':')).join(',')});
 const required=['state','model','currency','scope','applies','priority','basis','fixed','rate','starts','tiers'];
 function input(k:string){
  if(['legal','ethics','taxReview'].includes(k)||k==='fixed'&&['Percentage','Tiered'].includes(f.model)||k==='rate'&&!percent||k==='tiers'&&!tiered)return null;
   if(k==='tiers')return <div className="pt-wide" data-pt-field key={k}><strong>Marginal tiers *</strong><Hint name="tiers"/><p>Each rate applies only to the portion above its lower bound. The final band is unlimited.</p>
   {rows.map(([end,rate],i)=><div className="pt-band" key={i}><label>From<input readOnly value={i?rows[i-1][0]:'0'}/></label><label>Up to<input type={end==='*'?'text':'number'} readOnly={end==='*'} value={end==='*'?'No ceiling':end} onChange={e=>{rows[i][0]=e.target.value;write(rows)}}/></label><label>Rate %<input type="number" min="0" max="100" step="0.0001" value={rate||''} onChange={e=>{rows[i][1]=e.target.value;write(rows)}}/></label><button disabled={rows.length===1} onClick={()=>{rows.splice(i,1);rows[rows.length-1][0]='*';write(rows)}}>Remove</button></div>)}
   <button disabled={rows.length>=20} onClick={()=>{rows[rows.length-1][0]='';write([...rows,['*','']])}}>＋ Add band</button></div>;
  const numeric=['priority','fixed','rate','minimum','maximum','taxRate'].includes(k);
  const set=(v:string)=>{
   if(k==='model'&&v!==f.model){if((f.fixed||f.rate||f.tiers)&&!confirm('Clear the calculation components in this edit? Saved versions remain unchanged.'))return;toggle(false);change({model:v,fixed:'',rate:'',tiers:''});return}
   if(k==='scope'){change({scope:v,applies:v==='Campus'?hospital:['Group','Legal entity'].includes(v)?organization:''});return}
   change({[k]:v});
  };
  return <label key={k}>{titles[k]}{required.includes(k)?' *':' (optional)'}
   {['model','scope','currency'].includes(k)&&<input type="search" placeholder={'Find '+titles[k].toLowerCase()} value={queries[k]||''} onChange={e=>search({...queries,[k]:e.target.value})}/>}
   {lists[k]?<select value={f[k]||''} onChange={e=>set(e.target.value)}><option value="">Choose…</option>{lists[k].filter(v=>v===f[k]||v.toLowerCase().includes((queries[k]||'').toLowerCase())).map(v=><option key={v}>{v}</option>)}</select>:
   ['privateNotes','included','excluded','hospitalExceptions','scopeExceptions'].includes(k)?<textarea value={f[k]||''} onChange={e=>set(e.target.value)}/>:
   <input type={numeric?'number':['starts','expires'].includes(k)?'date':'text'} min={numeric?0:undefined} step={numeric?'any':undefined} readOnly={k==='applies'&&['Campus','Group','Legal entity'].includes(f.scope)} value={f[k]||''} onChange={e=>set(e.target.value)}/>}
   <Hint name={k}/>
   {k==='basis'&&<small>Describe the eligible base, e.g. net treatment charges, or per consultation for a fixed fee.</small>}
   {k==='applies'&&<small>{['Group','Legal entity'].includes(f.scope)?'Link the corresponding organization in step 02.':f.scope==='Campus'?'Linked hospital':'Draft scope reference, not a new master record.'}</small>}
   {k==='priority'&&<small>Higher priority replaces lower. No stacking.</small>}
   {numeric&&['minimum','maximum','fixed'].includes(k)&&!!f[k]&&<small>{money(f[k],f.currency)}</small>}
  </label>;
 }
 return <><p>* Required. A saved version is a proposal, not an executed agreement.</p>{sections.map(([title,...keys],i)=>{
  const body=<>{i===2&&hybrid&&<div className="pt-bar">Variable component {['Percentage','Marginal tiers'].map((v,n)=><button key={v} aria-pressed={tierMode===!!n} onClick={()=>{if(tierMode!==!!n&&(!(f.rate||f.tiers&&f.tiers!=='*:')||confirm('Reset the variable component in this edit?'))){toggle(!!n);change({rate:'',tiers:n?'*:':''})}}}>{v}</button>)}</div>}<div className="pt-grid">{keys.map(input)}</div></>;
  const heading=String.fromCharCode(65+i)+' · '+title;
  return i>=7?<details key={title}><summary>{heading}</summary>{body}</details>:<section className="pt-box" key={title}><h3>{heading}</h3>{body}</section>
 })}</>;
}
export function TermsSummary({row,compare=false}:{row:Row;compare?:boolean}){
 const now:Fields={...row.terms as Fields,state:text(row.state)},old:Fields={...row.previous as Fields,state:text(row.before)},diff=compare&&!!row.previous;
 return <>{sections.map(([title,...keys])=>{const shown=keys.filter(k=>now[k]||diff&&old[k]);return shown.length?<section key={title}><h4>{title}</h4>{shown.map(k=><div className="pt-diff" key={k}><strong>{titles[k]}</strong>{diff&&old[k]!==now[k]&&<span>Changed · previously {display(old,k)}</span>}<span>{display(now,k)}</span></div>)}</section>:null})}</>;
}
export function VersionTitle({row}:{row:Row}){
 const f=row.terms as Fields;
 return <><strong>V{text(row.version)} · {f.model} · {f.currency} · {text(row.state)}{!row.latest&&' · Superseded'}</strong><p>{f.scope} · {f.applies} · {['fixed','rate','tiers','minimum','maximum'].filter(k=>f[k]).map(k=>titles[k]+' '+display(f,k)).join(' · ')}</p><small>{dateText(f.starts)} → {f.expires?dateText(f.expires):'Open end'} · Legal {f.legal} · Ethics {f.ethics} · Tax {f.taxReview}</small></>;
}