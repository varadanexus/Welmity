'use client';
import {useMemo,useState} from 'react';
import {addDays,daysBetween,type Point} from '../../lib/admin/intelligence';

export function totals(points:Point[]){
 let clicks=0,impressions=0,rank=0,weight=0;
 for(const p of points){
  clicks+=p.clicks;impressions+=p.impressions;
  if(p.position!==null){rank+=p.position*p.impressions;weight+=p.impressions}
 }
 return {clicks:points.length?clicks:null,impressions:points.length?impressions:null,
  ctr:impressions?100*clicks/impressions:null,position:weight&&weight===impressions?rank/weight:null};
}
const measures=['clicks','impressions','ctr','position'] as const;
export type Measure=typeof measures[number];
export const names={clicks:'Clicks',impressions:'Impressions',ctr:'CTR',position:'Avg. position'};
const colors=['#00746d','#3459ba','#8552a7','#ac5414'];
const number=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
export function display(n:number|null,key:Measure){return n===null?'—':number.format(n)+(key==='ctr'?'%':'')}
export function change(now:number|null,prior:number|null,key:Measure){
 if(now===null||prior===null)return '—';
 const delta=now-prior;
 return (delta>0?'+':'')+number.format(delta)+(key==='ctr'?' pp':'');
}
function series(points:Point[],from:string,to:string){
 const days=daysBetween(from,to),start=addDays(from,-days);
 const map=new Map<string,Point[]>();
 for(const p of points){const rows=map.get(p.day)??[];rows.push(p);map.set(p.day,rows)}
 function period(first:string){
  const dates=Array.from({length:days},(_,i)=>addDays(first,i));
  const rows=dates.map(date=>map.get(date)??[]);
  return {dates,values:rows.map(totals),sum:totals(rows.flat()),count:rows.filter(r=>r.length).length};
 }
 return {current:period(from),prior:period(start),days};
}
export default function Trend({points,from,to}:{points:Point[];from:string;to:string}){
 const {current,prior,days}=useMemo(()=>series(points,from,to),[points,from,to]);
 const [metric,pick]=useState<Measure>('clicks'),[cursor,focus]=useState<number|null>(null);
 const index=cursor??Math.max(0,current.values.map(v=>v[metric]!==null).lastIndexOf(true));
 const values=current.values.concat(prior.values).map(v=>v[metric]).filter((v):v is number=>v!==null);
 const top=Math.max(1,...values),x=(i:number)=>days===1?400:10+780*i/(days-1);
 const y=(v:number)=>metric==='position'?12+v/top*168:180-v/top*168;
 function line(period:typeof current,color:string,dashed=false){
  const coords=period.values.map((v,i)=>v[metric]===null?null:`${x(i)},${y(v[metric])}`);
  return <g stroke={color} fill={color}>
   <path d={coords.map((p,i)=>p?(coords[i-1]?'L':'M')+p:'').join(' ')} strokeWidth={dashed?2:3} fill="none" strokeDasharray={dashed?'6 5':undefined} vectorEffect="non-scaling-stroke"/>
   {period.values.map((v,i)=>v[metric]!==null&&(index===i||days<16||(!coords[i-1]&&!coords[i+1]))&&<circle key={i} cx={x(i)} cy={y(v[metric])} r={index===i?5:3}/>)}
  </g>;
 }
 const color=colors[measures.indexOf(metric)];
 const tooltip=`${current.dates[index]}: ${display(current.values[index][metric],metric)} · ${prior.dates[index]}: ${display(prior.values[index][metric],metric)}`;
 return <>
  <div className="sp-kpis">{measures.map((m,i)=>{
   const n=current.sum[m],old=prior.sum[m],complete=current.count===days&&prior.count===days;
   return <button key={m} style={{borderTopColor:colors[i]}} aria-pressed={metric===m} onClick={()=>{pick(m);focus(null)}} title={'Plot '+names[m]+(m==='position'?' · impression weighted, lower is better':'')}>
    <span>{names[m]}</span><strong>{display(n,m)}</strong>
    <small>{n===null?'Unavailable':old===null?'No prior value':complete?`${change(n,old,m)} vs prior`:`Prior · ${display(old,m)} (partial)`}</small>
   </button>;
  })}</div>
  <article><div className="sp-line"><h2>{names[metric]} over time</h2><small>Daily coverage · {current.count}/{days} dates</small></div>
   <div className="sp-row"><b style={{color}}>━ {from} – {to}</b><span>┄ {prior.dates[0]} – {prior.dates[days-1]} · {prior.count}/{days} dates</span></div>
   {!current.count&&prior.count>0&&<p>No daily observations for this period. Only the previous period is plotted.</p>}
   {values.length?<><div className="sp-plot">
    <div>{[top,top/2,0].map(v=><span key={v}>{display(metric==='position'?top-v:v,metric)}</span>)}</div>
    <div className="sp-canvas" onPointerMove={e=>{const rect=e.currentTarget.getBoundingClientRect();focus(Math.round(Math.max(0,Math.min(1,((e.clientX-rect.left)/rect.width*800-10)/780))*(days-1)))}}>
     <svg viewBox="0 0 800 192" preserveAspectRatio="none" aria-hidden="true">
      {[12,54,96,138,180].map(v=><path key={v} d={`M0 ${v}H800`} stroke="#dce9ea"/>)}
      <path d={`M${x(index)} 0V192`} stroke="#a7bfc2"/>{line(prior,'#869ba6',true)}{line(current,color)}
     </svg>
     <input type="range" min={0} max={days-1} value={index} aria-label={`Inspect ${names[metric]} by date`} aria-valuetext={tooltip} onChange={e=>focus(Number(e.target.value))}/>
    </div></div>
    <div className="sp-line"><small>{from}</small><output>{tooltip}</output><small>{to}</small></div></>:
    <div className="sp-empty"><b>No daily {names[metric].toLowerCase()} observations</b><br/>Choose another metric or date range. Daily totals require a date report.</div>}
   <small>Gaps and dashes mean unavailable, not zero. CTR changes use percentage points. Lower position is better.</small>
  </article>
 </>;
}