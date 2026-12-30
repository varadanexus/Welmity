'use client';
import {useSnapshotRead} from './use-safe-refresh';
import {useEffect,useState} from 'react';
import type {OrganizationResource} from '../../lib/admin/organization-pages';
type Data={configured:boolean;rows?:Record<string,unknown>[];next?:string|null};
const title=(key:string)=>key.replace(/^org_/,'').replaceAll('_',' ');
export default function OrganizationRegister({resource}:{resource:OrganizationResource}){
 const [section,select]=useState(resource.sections[0]),[after,seek]=useState<string|null>(null),[revision,reload]=useState(0);
 const [data,show]=useState<Data>(),[error,report]=useState('');
 useSnapshotRead(silent=>{const controller=new AbortController();let live=true;
  const timer=setTimeout(()=>controller.abort(),12000);if(!silent)show(undefined);report('');
  void(async()=>{try{const r=await fetch('/api/welmity-admin',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'organization-read',page:resource.id,section,after}),signal:controller.signal});
   if(r.status===401||r.status===403)window.dispatchEvent(new Event('ems:denied'));if(!r.ok)throw Error(r.status===403?'Owner authorization required.':r.status===401?'Your session has expired.':'Unable to read this organization register.');
   const result=await r.json();if(live)show(result);
  }catch(e){if(live)report(controller.signal.aborted?'Organization request timed out.':(e as Error).message)}finally{clearTimeout(timer)}})();
  return()=>{live=false;clearTimeout(timer);controller.abort()};
 },[resource.id,section,after,revision],'organization',true);
 const rows=data?.rows??[],keys=[...new Set(rows.flatMap(Object.keys))].filter(k=>!['id','org_id'].includes(k)&&rows.some(r=>r[k]!=null&&typeof r[k]!=='object'));
 return <section className="wc-home"><header className="wc-page-heading"><div><small>ADMINISTRATION · ORGANIZATION STRUCTURE</small><h1>{resource.label}</h1><p>Owner-only projection · read only</p></div></header><div className="wa-panel"><div className="wa-toolbar">{resource.sections.map(s=><button type="button" className="wa-secondary" key={s} aria-pressed={s===section} onClick={()=>{seek(null);select(s)}}>{title(s)}</button>)}</div>{error?<p role="alert">{error} <button onClick={()=>reload(revision+1)}>Retry</button></p>:!data?<p role="status">Loading organization…</p>:!data.configured?<p>No organization is configured.</p>:!rows.length?<p>No records in this section.</p>:<div className="wa-table-scroll"><table><thead><tr>{keys.map(k=><th scope="col" key={k}>{title(k)}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={String(r.id??i)}>{keys.map(k=><td key={k}>{String(r[k]??'—')}</td>)}</tr>)}</tbody></table></div>}{after&&<button onClick={()=>seek(null)}>First page</button>}{data?.next&&<button onClick={()=>seek(data.next!)}>Next page</button>}</div></section>;
}