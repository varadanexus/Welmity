'use client';
import {useCopy,useEdition} from './edition-context';
import {useEffect,useId,useRef,useState,type CSSProperties} from 'react';
import {createPortal} from 'react-dom';
import {countryDialCodes} from './country-dial-codes';
import './choice.css';
export const countries=countryDialCodes.map(c=>c[1]);
type Option=string|{value:string;label:string;search?:string};
type Props={id?:string;options:readonly Option[];value?:string;onChange?:(v:string)=>void;name?:string;label:string;required?:boolean;initial?:string;free?:boolean};
export function Choice({id:inputId,options,value,onChange,name,label,required,initial='',free}:Props){
 const tr=useCopy();

 const id=useId(),input=useRef<HTMLInputElement>(null),menu=useRef<HTMLDivElement>(null);
 const [saved,save]=useState(initial),[query,set]=useState(''),[active,move]=useState(0),[portal,open]=useState<Element|null>(null),[pos,place]=useState<CSSProperties>({});
 const edition=useEdition(),regions=edition?new Intl.DisplayNames([edition.lang],{type:'region'}):null;
 const selected=value??saved,list=options.map(o=>{if(typeof o!=='string')return o;const code=regions&&countryDialCodes.find(c=>c[1]===o)?.[0];return {value:o,label:code&&/^[A-Z]{2}$/.test(code)?regions?.of(code)??tr(o):tr(o),search:''}});
 const shown=list.find(o=>o.value===selected)?.label??selected;
 const rows=list.filter(o=>(o.value+' '+o.label+' '+(o.search??'')).toLowerCase().includes(query.toLowerCase().trim()));
 function choose(v:string){input.current?.focus();save(v);onChange?.(v);set('');open(null)}
 function start(){if(portal)return;set('');move(0);open(input.current?.closest('dialog')??document.body)}
 useEffect(()=>{const el=input.current!,form=el.form;const reset=()=>{save(initial);open(null)};form?.addEventListener('reset',reset);return()=>form?.removeEventListener('reset',reset)},[initial]);
 useEffect(()=>{
  if(!portal)return;
  function position(){const rect=input.current!.getBoundingClientRect(),width=Math.min(innerWidth-16,Math.max(280,rect.width));
   const below=innerHeight-rect.bottom-12,above=rect.top-12,flip=below<220&&above>below;
   place({width,left:Math.max(8,Math.min(rect.left,innerWidth-width-8)),maxHeight:Math.min(300,flip?above:below),...(flip?{bottom:innerHeight-rect.top+4}:{top:rect.bottom+4})})}
  position();window.addEventListener('scroll',position,true);window.addEventListener('resize',position);
  return()=>{window.removeEventListener('scroll',position,true);window.removeEventListener('resize',position)}
 },[portal]);
 useEffect(()=>{if(portal)menu.current?.children[active]?.scrollIntoView({block:'nearest'})},[active,portal,query]);
 return <><input id={inputId} type="text" ref={input} role="combobox" aria-label={tr(label)} aria-controls={portal?id:undefined} aria-expanded={!!portal} aria-autocomplete="list" aria-activedescendant={portal&&rows[active]?id+'-'+active:undefined} className="w-choice" autoComplete="off" placeholder={portal?'Search…':'Select or search'} required={required} value={portal?query:shown} onClick={start} onFocus={start} onPointerDown={()=>{if(!portal)start()}} onBlur={e=>{if(!menu.current?.contains(e.relatedTarget))open(null)}} onChange={e=>{start();set(e.target.value);move(0);if(free)onChange?.(e.target.value)}} onKeyDown={e=>{
  if(e.key==='Escape'&&portal){e.preventDefault();e.stopPropagation();open(null)}
  if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();if(!portal)start();else move(Math.max(0,Math.min(rows.length-1,active+(e.key==='ArrowDown'?1:-1))))}
  if(e.key==='Enter'&&portal){e.preventDefault();if(rows[active])choose(rows[active].value)}
 }}/>{name&&<input type="hidden" name={name} value={selected}/>}
 {portal&&createPortal(<div ref={menu} role="listbox" aria-label={tr(label)} className="w-choices" id={id} style={pos} onPointerDown={e=>{if(e.pointerType==='mouse'||e.pointerType==='pen')e.preventDefault()}} onMouseDown={e=>e.preventDefault()} onClick={e=>e.stopPropagation()}>
 {rows.map((o,i)=><div key={o.value} role="option" aria-selected={o.value===selected} id={id+'-'+i} data-active={i===active} onClick={()=>choose(o.value)}>{o.label}{o.value===selected?' ✓':''}</div>)}
 {!rows.length&&<div>{tr("No matching options")}</div>}{!required&&<div role="option" aria-selected={!selected} onClick={()=>choose('')}>{tr("Clear selection")}</div>}
 </div>,portal)}</>
}
export function zoneLabel(zone:string,at:Date){
 const offset=new Intl.DateTimeFormat('en-GB',{timeZone:zone,timeZoneName:'longOffset'}).formatToParts(at).find(p=>p.type==='timeZoneName')?.value.replace('GMT','')||'+00:00';
 const city=zone.split('/').pop()!.replaceAll('_',' ').replace('Calcutta','Kolkata').replace('Katmandu','Kathmandu');
 return 'UTC'+offset+' — '+(city==='Kolkata'?'India / ':'')+city;
}
export function Zone({name='Time zone',initial='',date,value,onChange}:{name?:string;initial?:string;date?:string;value?:string;onChange?:(v:string)=>void}){
 const zoneLocale=useEdition()?.lang;
 const [options,load]=useState<Option[]>([]);
 const [scheduled,schedule]=useState('');const host=useRef<HTMLSpanElement>(null);
 useEffect(()=>{const form=host.current?.closest('form');if(!form)return;const sync=()=>schedule(form.querySelector<HTMLInputElement>('input[type=date][name=date],input[type=date][name="Expected arrival date"]')?.value??'');sync();form.addEventListener('change',sync);return()=>form.removeEventListener('change',sync)},[]);
 useEffect(()=>{const when=date||scheduled;const at=when&&Number.isFinite(Date.parse(when))?new Date(when):new Date();
 load(['UTC',...Intl.supportedValuesOf('timeZone')].map(value=>({value,label:zoneLabel(value,at)+(zoneLocale?' · '+new Intl.DateTimeFormat(zoneLocale,{timeZone:value,timeZoneName:'long'}).formatToParts(at).find(p=>p.type==='timeZoneName')?.value:''),search:value.replaceAll('_',' ')})).sort((a,b)=>a.label.localeCompare(b.label)))},[date,scheduled,zoneLocale]);
 return <><span hidden ref={host}/><Choice label="Time zone" value={value} onChange={onChange} name={name} initial={initial} options={options}/></>;
}
