'use client';
import {useEffect,useState} from 'react';
import {Icon} from './public-home';
export function Reading({sections,legal=false}:{sections:readonly (readonly string[])[];legal?:boolean}){
 const [active,set]=useState(0);
 useEffect(()=>{
  const titles=Array.from(document.querySelectorAll('.reading .chapter'));
  let frame=0;
  function update(){frame=0;let index=0;for(let i=0;i<titles.length;i++){if(titles[i].getBoundingClientRect().top>innerHeight*.4)break;index=i}set(index)}
  function schedule(){if(!frame)frame=requestAnimationFrame(update)}
  update();window.addEventListener('scroll',schedule,{passive:true});return()=>{window.removeEventListener('scroll',schedule);cancelAnimationFrame(frame)};
 },[]);
 return <section className={legal?"wrap section reading policy":"wrap section reading"}><nav aria-label="Contents" className="toc"><progress aria-label="Reading progress" value={active+1} max={sections.length}/>{sections.map(([t],i)=><a key={t} aria-current={i===active} href={'#part-'+i}>{i+1}. {t}</a>)}</nav><article>{sections.map(([title,...lines],i)=><section className="chapter" key={title} id={'part-'+i}><p className="eyebrow"><Icon name={(['message','search','shield','heart','calendar'] as const)[i%5]}/> {String(i+1).padStart(2,'0')}</p><h2>{title}</h2>{lines.map((line,j)=><p key={line}>{legal&&<b>{i+1}.{j+1} </b>}{line}</p>)}</section>)}</article></section>
}
export function Checklist({items=[]}:{items?:readonly string[]}){
 const [list,set]=useState<string[]>([]);
 return <section className="wrap section">{items.length>0&&<><h2>Your private checklist</h2><p role="status">{list.length} of {items.length} prepared</p><progress max={items.length} value={list.length} aria-label="Checklist completion"/><div className="tiles">{items.map(x=><label key={x} className="line"><input type="checkbox" checked={list.includes(x)} onChange={e=>set(e.target.checked?[...list,x]:list.filter(v=>v!==x))}/>{x}</label>)}</div><button className="edit" onClick={()=>set([])}>Reset checklist</button></>} <button className="btn btn-outline" onClick={()=>window.print()}>Print / Save as PDF</button></section>
}
