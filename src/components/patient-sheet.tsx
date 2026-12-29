'use client';
import {useCopy,useEdition} from './edition-context';
import {useState} from 'react';
import './patient-sheet.css';

const estimates=[
 'Hospital branch, proposed procedure and scope', 'Quotation date, expiry and currency',
 'Hospital charges: room class, theatre and included nights', 'Professional fees: surgeon, anaesthetist and consultations',
 'Investigations, imaging and repeat tests', 'Medicines and supplies during admission and at discharge',
 'Implants or devices: model and allowance', 'Extra hospital nights and intensive care rates',
 'Complications, readmission and exclusions', 'Accommodation, companion and extra nights outside hospital',
 'Flights, transfers, interpreter and coordination fees', 'Follow-up, rehabilitation and local care',
 'Deposit, cancellation, refunds, taxes and exchange fees', 'Quoted total in original currency and outstanding questions',
];
const lists:Record<string,string[]>={
 'prepare-for-specialist-review':[
  'Write a short timeline with the current recommendation and the decision you need help with.',
  'Gather dated referrals, consultation letters, operation notes and discharge summaries where relevant.',
  'Match lab reports with dates, units and reference ranges. Flag results still pending.',
  'Ask whether the team needs original scan files as well as reports, or pathology material sent by the laboratory.',
  'Prepare a current list of medicines, doses, allergies and previous reactions for the clinician.',
  'Confirm accepted languages and translation certification. Keep originals beside translations.',
  'Verify the recipient independently. Ask who can view and retain records. Confirm consent and use the provider’s secure route only.',
  'Confirm consultation time zone, interpreter, companion permission, fees and how to receive a written summary.',
 ],
 'second-opinion-checklist':[
  'What evidence supports the diagnosis? What remains uncertain without examining me?',
  'Would another test change the proposed plan? Can it be done locally?',
  'How do the benefits, risks and alternatives compare? How urgent is the decision?',
  'Where does this opinion differ from the first and why?',
  'Which visits require travel? What help might I need during recovery?',
  'Who will send the written opinion and discuss it with my local clinician?',
 ],
 'continuity-of-care':[
  'Collect a discharge summary, procedure notes, investigation results and any device information in a language you understand.',
  'Review the written medicine list with the team: changes, dose, timing, duration, supply and refill arrangements.',
  'Ask for written recovery instructions, activity limits, wound care if relevant and equipment needs.',
  'Confirm rehabilitation referrals, first session and who will monitor progress.',
  'Record appointments, time zones, required tests and who will communicate pending results.',
  'Confirm the local clinician accepts the handover. Agree secure delivery of records and check receipt.',
  'Ask your treating clinician about travel suitability, reassessment and assistance. Check carrier requirements separately.',
  'Ask which warning signs need immediate help. Record daytime, after-hours and emergency arrangements here and at home.',
 ],
};

export default function PatientSheet({slug,title}:{slug:string;title:string}){
 const tr=useCopy(),locale=useEdition()?.lang??'en';

 const compare=slug==='understand-written-estimates';
 const rows=(compare?estimates:lists[slug])?.map(tr);
 const [entries,set]=useState<Record<string,string>>({});
 if(!rows)return null;
 const columns=(compare?['Estimate A','Estimate B']:['Confirmed']).map(tr);
 const missing=rows.flatMap((row,i)=>columns.filter((_,j)=>!entries[i+":"+j]?.trim()).map(c=>compare?`${c}: ${row}`:row));
 return <section className="wrap section patient-sheet" data-nosnippet="">
  <p className="eyebrow">{tr("WELMITY · International patient resources")}</p><h2>{title}</h2>
  <p>{compare?tr("Use two written proposals for the same care. Note amounts, units and limits, or mark included, excluded or unclear. A blank is not zero. Request missing terms in writing before comparing totals."):tr("Tick each point as you discuss it. Use the printed copy for notes and contact details.")}</p>
  <p className="sheet-screen">{tr("No sign-in. Entries stay on this page and are not submitted. Omit names and medical details. Keep printed or PDF copies private.")}</p>
  <div className="sheet-grid">{rows.map((row,i)=><div key={row} className="sheet-row">
   {compare&&<strong>{row}</strong>}
   {columns.map((c,j)=>{const key=i+":"+j,value=entries[key]||'';
    return <label key={key}>{compare?<>{c}<textarea dir="auto" rows={2} maxLength={180} autoComplete="off" spellCheck={false} aria-label={`${c}: ${row}`} value={value} onChange={e=>set({...entries,[key]:e.target.value})}/><span dir="auto" className="sheet-paper">{value}</span></>:<><input type="checkbox" checked={!!value} onChange={e=>set({...entries,[key]:e.target.checked?'yes':''})}/>{row}</>}</label>})}
  </div>)}</div>
  <p>{tr("Planning aid only, not a quotation or medical advice. Do not delay urgent care. In an emergency seek local help immediately.")}</p>
  <div className="sheet-screen"><details className="fold"><summary>{tr("Still to confirm (")}{missing.length.toLocaleString(locale)})</summary><ul>{missing.map(item=><li key={item}>{item}</li>)}</ul></details>
   <button className="btn btn-primary" type="button" onClick={e=>{const sheet=e.currentTarget.closest('.patient-sheet');sheet?.setAttribute('data-printing','');try{window.print()}finally{sheet?.removeAttribute('data-printing')}}}>{tr("Print or save as PDF")}</button>{Object.values(entries).some(Boolean)&&<button className="btn" type="button" onClick={()=>{if(window.confirm(tr('Clear this worksheet?')))set({})}}>{tr("Clear entries")}</button>}
  </div>
 </section>;
}