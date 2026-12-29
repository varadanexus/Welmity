import {createContext,useContext,useMemo,useState,type ReactNode} from 'react';

export const Drafts=createContext(new Map<string,unknown>());
export function useDraft<T>(key:string,initial:T){
 const store=useContext(Drafts);
 const [value,set]=useState<T>(()=>store.has(key)?store.get(key) as T:initial);
 function write(next:T){store.set(key,next);set(next)}
 return [value,write] as const;
}

export function Loading(){return <div className="si-loading" role="status" aria-label="Loading workspace"><i/><i/><i/><i/></div>}
export function Summary({values}:{values:Record<string,string|number|undefined>}){
 return <div className="si-summary">{Object.entries(values).map(([label,value])=><div key={label}><small>{label}</small><strong>{value??'Unavailable'}</strong></div>)}</div>;
}
export function Distribution({items}:{items:string[]}){
 const counts=new Map<string,number>();
 for(const item of items)counts.set(item,(counts.get(item)??0)+1);
 if(!items.length)return <p>No observations available.</p>;
 return <div className="si-bars">{[...counts].sort((a,b)=>b[1]-a[1]).map(([label,count])=><div key={label}><span>{label}</span><meter min={0} max={items.length} value={count}/><b>{count}</b></div>)}</div>;
}
export function Expand({title,children}:{title:string;children:ReactNode}){
 const [shown,show]=useState(false);
 return <details onToggle={e=>show(e.currentTarget.open)}><summary>{title}</summary>{shown&&children}</details>;
}
export function RegisterView<T>({rows,columns,render,query,limit=15,facet,title}:{rows:T[];columns:Record<string,(row:T)=>string>;render:(row:T,n:number)=>ReactNode;query?:string;limit?:number;facet?:(row:T)=>string;title:string}){
 const [term,search]=useState(''),[sort,order]=useState(''),[desc,reverse]=useState(false),[status,choose]=useState(''),[cursor,go]=useState({key:'',page:0});
 const filter=(query??term).trim().toLowerCase(),labels=Object.keys(columns);
 const choices=facet?[...new Set(rows.map(facet))].sort():[];
 const active=choices.includes(status)?status:'';
 const data=useMemo(()=>{
  const list=rows.filter(r=>(!active||facet?.(r)===active)&&(!filter||Object.values(columns).map(get=>get(r)).join(' ').toLowerCase().includes(filter)));
  if(sort&&columns[sort])list.sort((a,b)=>columns[sort](a).localeCompare(columns[sort](b),undefined,{numeric:true})*(desc?-1:1));
  return list;
 },[rows,filter,columns,active,facet,sort,desc]);
 const key=JSON.stringify([filter,sort,desc,active]),last=Math.max(0,Math.ceil(data.length/limit)-1),page=cursor.key===key?Math.min(last,cursor.page):0,start=page*limit;
 return <section className="si-register" aria-label={title}><div className="si-controls">
  {query===undefined&&<input aria-label={'Search '+title} type="search" placeholder={'Search '+title} value={term} onChange={e=>search(e.target.value)}/>}
  {!!choices.length&&<select aria-label={'Filter '+title} value={active} onChange={e=>choose(e.target.value)}><option value="">All states</option>{choices.map(s=><option key={s}>{s}</option>)}</select>}
  <select aria-label={'Sort '+title} value={sort} onChange={e=>order(e.target.value)}><option value="">Default order</option>{labels.map(label=><option key={label}>{label}</option>)}</select>
  {sort&&<button type="button" aria-label="Reverse order" onClick={()=>reverse(!desc)}>{desc?'↓':'↑'}</button>}
 </div>
 {title==='findings'&&data.length>0&&<div className="ws-row si-head"><b>Source</b><b>Finding</b><b>Recommended action</b></div>}
 {data.length?data.slice(start,start+limit).map((r,n)=>render(r,start+n)):<p className="si-empty">{rows.length?'No matches. Clear the filter or change the search.':'No records available.'}</p>}
 <div className="si-pager"><span>{data.length?`${start+1}–${Math.min(start+limit,data.length)} of ${data.length}`:'No results'}</span>{last>0&&<><button disabled={!page} onClick={()=>go({key,page:page-1})}>Previous</button><button disabled={page===last} onClick={()=>go({key,page:page+1})}>Next</button></>}</div></section>;
}