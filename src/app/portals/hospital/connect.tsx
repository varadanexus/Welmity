'use client';
import SiteShell from '@/components/site-chrome';
import AccountLinks from '@/components/external-account-links';
import {pages} from '@/lib/partner';
import {gateway} from '@/lib/external-portals';
type Row=Record<string,any>;
const titles:Record<string,string>={...pages,registration:'Hospital registration'};
function download(blob:Blob,name:string,preview=false){const a=document.createElement('a');a.href=URL.createObjectURL(blob);if(preview){a.target='_blank';a.rel='noopener noreferrer'}else a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
async function upload(file:File){
 if(!file?.size||file.size>524288)throw Error('Choose a PDF up to 512 KiB.');
 const bytes=new Uint8Array(await file.arrayBuffer()),hash=await crypto.subtle.digest('SHA-256',bytes);
 let str='';for(const n of bytes)str+=String.fromCharCode(n);
 return {size:file.size,data:btoa(str),digest:Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')};
}
import dynamic from 'next/dynamic';
import Shell from '@/components/portal/shell';
import {Modal,stamp} from '@/components/portal/ui';
import {nameOf,navigation} from './navigation';
import {usePortal} from './use-portal';
const Dashboard=dynamic(()=>import('./dashboard'),{loading:()=><p role="status">Loading overview…</p>});
import {sections as institutions} from '@/lib/institution';
const Institution=dynamic(()=>import('./institution'),{loading:()=><p role="status">Opening hospital register…</p>});
const Workspace=dynamic(()=>import('./workspace'),{loading:()=><p role="status">Opening workspace…</p>});
export default function Connect({language}:{language:React.ReactNode}){
 const c=usePortal(upload,download),{data:d,active,go,run,busy,error,notice}=c;
 const status=<>{error&&<div role="alert" className="ep-notice">{error} <button disabled={busy} onClick={c.retry}>Refresh records</button></div>}{notice&&<div className="ep-notice" role="status">{notice}</div>}{busy&&<small role="status">Updating workspace…</small>}</>;
 if(!d)return <div className="ep"><div className="pc-wait">{status}{error?<a href={gateway('hospital')}>Return to login</a>:<p>Opening your secure workspace…</p>}</div></div>;
 const g=d.scope;
 const body=<>{status}{c.loading?<p role="status">Loading records…</p>:c.blocked?null:active==='dashboard'?<Dashboard d={d} go={go}/>:d.scope?.site&&Object.hasOwn(institutions,active)?<Institution key={`${d.binding}:${d.scope.id}:${active}`} c={c}/>:<Workspace key={active} c={c}/>}
 {c.paper&&<Modal title="Executed agreement" close={()=>c.view('')}><button onClick={()=>download(new Blob([c.paper],{type:'text/plain'}),'agreement.txt')}>Download text</button><pre>{c.paper}</pre></Modal>}</>;
 if(!g)return <SiteShell>{language}<AccountLinks signedIn/><div className="ep" dir="ltr" lang="en"><div className="pc-application"><div className="ep-row"><h1>{titles[d.page]}</h1><div className="ep-tools"><button onClick={()=>go(d.page==='account'?'registration':'account')}>{d.page==='account'?'Application':'Account'}</button><button onClick={()=>run('logout')}>Sign out</button></div></div>{body}</div></div></SiteShell>;
 const sections=navigation(g),locations:Row[]=d.scopes||[];
 const selector=<select value={g.id} disabled={busy} aria-label="Switch authorized workspace" onChange={e=>c.switchTo(e.target.value)}>{locations.map(s=><option key={s.id} value={s.id}>{nameOf(s)}</option>)}</select>;
 const can=(id:string)=>sections.some(s=>s.items.some(i=>i.id===id&&!i.reason));
 return <Shell product="Partner Connect" sections={sections} active={active} go={go} user={d.display||d.email} role={d.test?'TEST · Representative':'Hospital representative'} selector={selector} alerts={c.alerts}
 actions={<><button onClick={()=>go('me')}>My Profile</button><button onClick={()=>go('account')}>Account &amp; Security</button>{locations.length>1&&<label>Switch workspace{selector}</label>}<button onClick={()=>run('logout')}>Sign out</button></>}
 support={<>{can('contact')&&<button onClick={()=>go('contact')}>Requests &amp; Support</button>}<p>Never share passwords, verification codes or patient details.</p></>}
 records={term=>term&&<div className="ep-stack">{locations.filter(s=>nameOf(s).toLowerCase().includes(term.toLowerCase())).slice(0,8).map(s=><button key={s.id} onClick={()=>c.switchTo(s.id)}>{nameOf(s)}</button>)}{g.site&&<button onClick={()=>go('actions',{filter:term})}>Search my requests for “{term}”</button>}{term.length>=3&&can('invite')&&<button onClick={()=>go('invite',{q:term})}>Find eligible doctors</button>}</div>}>
 {d.test&&<div className="ep-notice"><strong>TEST ACCOUNT · Synthetic hospital</strong> · Fictional details only. No patient data, verification, publication or commercial activation. Access ends {stamp(g.expires_at)}.</div>}
 {body}</Shell>;
}
