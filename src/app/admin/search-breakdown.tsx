'use client';
import {useMemo,useState} from 'react';
import {localeOf} from '../../lib/locales';
import type {Samples,Point} from '../../lib/admin/intelligence';
import {useReport,type Source} from './search-report-cache';
import {change,display,names,totals,type Measure} from './search-trend';

function group(points:Point[],kind:string){
 const map=new Map<string,Point[]>();
 for(const p of points){
  const label=kind==='brand'?(/welmity/i.test(p.label)?'Branded':'Non-branded'):kind==='language'?localeOf(p.label.split('/')[1]):p.label;
  const rows=map.get(label)??[];rows.push(p);map.set(label,rows);
 }
 return new Map(Array.from(map,([label,rows])=>[label,totals(rows)] as const));
}
const columns:Measure[]=['clicks','impressions','ctr','position'];
export default function Breakdown({source,kind,title}:{source:Source;kind:string;title:string}){
 const {from}=source.period;
 const {data,error,loading}=useReport<Samples>(source,kind==='language'?'page':kind==='brand'?'query':kind);
 const [filter,search]=useState(''),[page,go]=useState(0),[view,show]=useState('All');
 const [sort,order]=useState<{key:Measure;direction:number}>({key:'clicks',direction:-1});
 const rows=useMemo(()=>{
  if(!data||kind==='details')return [];
  const prior=group(data.points.filter(p=>p.day<from),kind);
  return Array.from(group(data.points.filter(p=>p.day>=from),kind),([label,now])=>({label,now,old:prior.get(label)}));
 },[data,kind,from]);
 const matches=(label:string)=>label.toLowerCase().includes(filter.trim().toLowerCase());
 const sorted=rows.filter(({label,now,old})=>matches(label)&&(view==='All'||(view==='Low CTR'?!!now.impressions&&now.ctr!==null&&now.ctr<2:
  old?.clicks!=null&&now.clicks!=null&&(view==='Rising'?now.clicks>old.clicks:now.clicks<old.clicks)))).sort((a,b)=>{
   const x=a.now[sort.key],y=b.now[sort.key];
   return x===null?Number(y!==null):y===null?-1:sort.direction*(x-y);
  });
 const details=data?.details.filter(d=>matches(Object.values(d).join(' ')))??[],extra=kind==='details';
 const count=extra?details.length:sorted.length,pages=Math.max(1,Math.ceil(count/15)),current=Math.min(page,pages-1),start=current*15;
 if(!data)return error?<p role="alert">{error}</p>:<div className="sp-loader" role="status">Loading {title}…</div>;
 return <div aria-busy={loading}>
  <div className="sp-line"><label>Filter {title.toLowerCase()}<input type="search" value={filter} onChange={e=>{search(e.target.value);go(0)}}/></label>
   {kind==='page'&&<label>Page movement<select value={view} onChange={e=>{show(e.target.value);go(0)}}>{['All','Rising','Falling','Low CTR'].map(v=><option key={v}>{v}</option>)}</select></label>}
   <small>{count} rows · {extra?'Retained captures, independent of date filter':'Observed rows only · top results may be incomplete'}</small>
  </div>
  {error&&<p role="alert">{error}</p>}{data.limited&&<p role="alert">Partial results. Narrow the range or use the provider dashboard.</p>}
  {!count?<div className="sp-empty">{filter||view!=='All'?'No matching rows.':`No cached ${title.toLowerCase()} yet. This report is separate from daily totals.`}</div>:
   <div className="sp-scroll" tabIndex={0} role="region" aria-label={title}>
    {extra?<table><thead><tr><th>Report</th><th>Captured</th><th>Provider fields</th></tr></thead><tbody>
     {details.slice(start,start+15).map(({report,captured,...fields},i)=><tr key={i}><td>{report}</td><td>{captured}</td><td>{Object.entries(fields).map(([k,v])=><div key={k}><b>{k}</b> · {v}</div>)}</td></tr>)}
    </tbody></table>:<table><thead><tr><th>{title}</th>{columns.map(key=><th key={key} aria-sort={sort.key===key?(sort.direction===1?'ascending':'descending'):'none'}>
     <button onClick={()=>{order({key,direction:sort.key===key?-sort.direction:-1});go(0)}}>{names[key]} {sort.key===key?(sort.direction===1?'↑':'↓'):'↕'}</button></th>)}<th>Δ clicks</th></tr></thead>
     <tbody>{sorted.slice(start,start+15).map(({label,now,old})=><tr key={label}><td>{label}</td>{columns.map(key=><td key={key}>{display(now[key],key)}</td>)}<td>{change(now.clicks,old?.clicks??null,'clicks')}</td></tr>)}</tbody></table>}
   </div>}
  <div className="sp-line"><small>{kind==='page'?'Low CTR: below 2% with impressions. ':''}{!extra&&'Δ compares observed clicks with the preceding period. Missing values are not zero.'}</small>
   {pages>1&&<div className="sp-row"><button disabled={!current} onClick={()=>go(current-1)}>Previous</button>{current+1} / {pages}<button disabled={current+1>=pages} onClick={()=>go(current+1)}>Next</button></div>}</div>
 </div>;
}