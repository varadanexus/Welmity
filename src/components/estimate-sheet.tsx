'use client';
import {useState} from 'react';
import {saveText} from './planning-tools';

const fields=[
 ['label','Anonymous hospital label'],['currency','Currency'],['base','Treatment estimate','amount'],
 ['extra','Confirmed extras','amount'],['room','Room category'],['stay','Included stay'],
 ['night','Additional night rate','amount'],
 ...['Consultations','Investigations','Medicines','Implants','ICU','Follow-up','Companion expenses'].map(name=>[name,name,'status']),
 ['exclusions','Exclusions'],['charges','Other possible charges'],['notes','Notes (optional)']
];
type Quote=Record<string,string>;
const blank=():Quote[]=>[{},{}];
const labels=['A','B'];

export default function EstimateSheet({currencies}:{currencies:string[]}){
 const [quotes,setQuotes]=useState(blank);
 const [scope,setScope]=useState(false);
 const currency=quotes[0].currency;
 const format=new Intl.NumberFormat('en',{style:'currency',currency:currency||'USD',currencyDisplay:'code'});
 const digits=format.resolvedOptions().maximumFractionDigits??2;
 const valid=(value:string)=>/^\d{1,10}(\.\d+)?$/.test(value)&&(value.split('.')[1]?.length??0)<=digits;
 const message=!quotes.every(q=>q.currency)?'Select both currencies.':currency!==quotes[1].currency?'Currencies differ. Compare the indicative conversion below with the first estimate.':
 !quotes.every(q=>valid(q.base)&&valid(q.extra))?`Enter both amounts and confirmed extras (0 if none). Use up to 10 whole digits and ${digits} decimal places.`:
 !scope?'Confirm the same scope to see totals.':'';
 const totals=quotes.map(q=>message?'—':format.format(Number(q.base)+Number(q.extra)));
 function change(i:number,key:string,value:string){
  setScope(false);
  setQuotes(old=>old.map((q,j)=>i===j?{...q,[key]:value}:q));
 }
 function download(){
  saveText('welmity-estimates.txt',['WELMITY | Personal estimates · unverified',message,
   ...quotes.flatMap((q,i)=>['',`Estimate ${labels[i]}`,...fields.map(([key,label])=>`${label}: ${q[key]?.trim()||'—'}`),`Treatment + confirmed extras: ${totals[i]}`]),
   '', 'Which exclusions could change the price? How long is each estimate valid?'].join('\n'));
 }
 return <div className="worksheet">
  <p className="eyebrow">Private worksheet</p><h2>What does each estimate cover?</h2>
  <p>Use anonymous labels. Entries stay on this page.</p>
  <p>Enter confirmed extras only once, outside the quoted amount. </p>
  <div className="quote-row quote-head"><span>Compare</span>{labels.map((label,i)=><strong key={label}>{label}</strong>)}</div>
  {fields.map(([key,label,type])=><div key={key} className="quote-row"><span>{label}</span>{quotes.map((q,i)=>{
   const props={'aria-label':`${label} ${labels[i]}`,value:q[key]||'',autoComplete:'off','data-state':type==='status'?q[key]:undefined};
   const options=key==='currency'?currencies:type==='status'?['Included','Excluded','Partial','N/A']:null;
   if(key==='currency')return <Choice key={i} label={props['aria-label']} options={currencyChoices()} value={props.value} onChange={v=>change(i,key,v)}/>;
   return options?<select key={i} {...props} onChange={e=>change(i,key,e.target.value)}><option value="">Check</option>{options.map(v=><option key={v}>{v}</option>)}</select>:
    <input key={i} {...props} spellCheck={false} maxLength={150} inputMode={type==='amount'?'decimal':'text'}  onChange={e=>change(i,key,e.target.value)}/>;
  })}</div>)}
  <label><input type="checkbox" checked={scope} onChange={e=>setScope(e.target.checked)}/> I checked that the treatment, stay and included services match.</label>
  <div role="status">{message?<p>{message}</p>:<div className="quote-row"><span>Estimate + extras</span>{totals.map((t,i)=><strong key={i}>{t}</strong>)}</div>}</div>
  <p>Which exclusions could change the price? How long is each estimate valid? WELMITY does not verify figures or rank providers.</p>
  {scope&&currency&&quotes[1].currency&&quotes[1].currency!==currency&&valid(quotes[1].base)&&valid(quotes[1].extra)&&<Converter source={quotes[1].currency} target={currency} amount={String(+quotes[1].base + +quotes[1].extra)}/>}<div className="form-actions"><button className="btn btn-primary" onClick={download}>Download comparison ↓</button><button className="btn btn-outline" onClick={()=>{setScope(false);setQuotes(blank())}}>Reset worksheet</button></div>
 </div>;
}
import {Converter,currencyChoices} from './converter';
import {Choice} from './choice';
