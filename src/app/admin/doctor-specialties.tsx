'use client';
import {useState} from 'react';
import {normal,specialities} from '../../lib/specialities';
import {matchSpecialty,reconcile} from '../../lib/admin/doctor-specialties';

export default function DoctorSpecialties({value,change}:{value:{primary?:string;additional?:string};change:(v:{primary:string;additional:string})=>void}){
 const [target,select]=useState<number|null>(null),[query,search]=useState('');
 const {primary,additional,ids}=reconcile(value);
 const open=(index:number|null)=>{select(index);search('')};
 const update=(index:number,name:string)=>{
  const list=additional.slice();
  if(index>=0)list.splice(index,1,...(name?[name]:[]));
  change({primary:index<0?name:primary,additional:list.join(', ')});open(null);
 };
 const entry=(name:string,index:number)=><article key={index}>
  <strong>{name}</strong>{!matchSpecialty(name)&&<p>Unmatched declaration · match or remove before verification.</p>}
  <div className="dr-tools"><button type="button" onClick={()=>open(index)}>{matchSpecialty(name)?'Replace':'Match to catalogue'}</button>
  <button type="button" aria-label={'Remove '+name} onClick={()=>update(index,'')}>Remove</button></div></article>;
 const results=specialities.filter(s=>normal(s.name+' '+s.areas).includes(normal(query))||matchSpecialty(query)?.slug===s.slug);
 return <section><h4>Primary specialty *</h4>{primary?entry(primary,-1):<button type="button" onClick={()=>open(-1)}>Choose primary specialty</button>}
  <h4>Additional specialties</h4>{additional.map(entry)}<button type="button" onClick={()=>open(additional.length)}>Add specialty</button>
  {target!==null&&<article><label>Search catalogue · {target<0?'primary specialty':additional[target]?'replace '+additional[target]:'additional specialty'}
   <input type="search" value={query} onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault()}}/></label>
   <button type="button" onClick={()=>open(null)}>Cancel search</button>
   <div style={{maxHeight:'15rem',overflowY:'auto',display:'grid',gap:4}}>{!results.length&&'No matches. Try another name.'}{results.map(s=><button type="button" key={s.slug} disabled={ids.includes(s.slug)} onClick={()=>update(target,s.name)}>{s.name}{ids.includes(s.slug)?s.name===primary?' · already primary':' · already selected':''}</button>)}</div></article>}
 </section>;
}