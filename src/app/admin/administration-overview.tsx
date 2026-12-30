'use client';
import {useResumeRead} from './use-safe-refresh';
import Link from 'next/link';
import {useEffect,useState,type ReactNode} from 'react';
import type {AdministrationSnapshot} from '../../lib/admin/administration-overview';
import {budgetStatus,validBudget,type BudgetSnapshot} from '../../lib/admin/whatsapp-live-budget-model';
import {canRead,moduleHref,type CommandActor} from './command-navigation';
import Icon from './command-icons';
import './administration.css';

type Read<T>={state:'Operational';data:T}|{state:'Loading'|'Restricted'|'Unavailable'};
// Only retain previously authorized results on transient failures. Optional providers never block account KPIs.
function useObservation<T>(url:string|null,revision:number,decode:(value:unknown)=>T){
  const [result,set]=useState<{key:string;value:Read<T>}|null>(null);
  const key=String(url);
  useEffect(()=>{
    if(!url)return;
    const ac=new AbortController();
    void (async()=>{
      let value:Read<T>;
      try{
        const r=await fetch(url,{credentials:'same-origin',cache:'no-store',signal:ac.signal});
        if(r.ok)value={state:'Operational',data:decode(await r.json())};
        else value={state:r.status===401||r.status===403?'Restricted':'Unavailable'};
      }catch{value={state:'Unavailable'};}
      if(!ac.signal.aborted)set(old=>value.state==='Unavailable'&&old?.key===key&&old.value.state==='Operational'?old:{key,value});
    })();return()=>ac.abort();
  },[url,key,decode,revision]);
  return !url?{state:'Restricted'} as const:result?.key===key?result.value:{state:'Loading'} as const;
}
function snapshot(v:unknown){if(!v||typeof v!=='object'||!('asOf' in v)||typeof v.asOf!=='string')throw Error();return v as AdministrationSnapshot;}
function budget(v:unknown){if(!validBudget(v))throw Error();return v;}
function alertCount(v:unknown){if(!v||typeof v!=='object'||!('count' in v)||typeof v.count!=='number'||!Number.isSafeInteger(v.count)||v.count<0)throw Error();return v.count;}
const money=(n:number)=>(n/10000).toLocaleString('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:4});
const localTime=(v:string)=>new Date(v).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
function DomainLink({page,children}:{page:string;children:ReactNode}){return <Link href={moduleHref(page)} prefetch={false}>{children} <Icon name="arrow" size={14}/></Link>;}
function Metric({label,value,hint,icon}:{label:string;value:number|string;hint:string;icon:string}){return <div className="adm-metric"><Icon name={icon} size={19}/><dt>{label}</dt><dd>{typeof value==='number'?value.toLocaleString():value}</dd><small>{hint}</small></div>;}
function Budget({result}:{result:Read<BudgetSnapshot>}){
  if(result.state!=='Operational')return <p role="status">{result.state} · monthly WhatsApp usage and estimated spend.</p>;
  const b=result.data;
  return <><p><b>{budgetStatus(b)}</b> · {b.month.slice(0,7)} (India time)</p><dl className="adm-lines"><div><dt>Template / free-form dispatches</dt><dd>{b.templates} / {b.freeforms}</dd></div><div><dt>Estimated usage</dt><dd>{b.used===null?'Not configured':money(b.used)}</dd></div><div><dt>Monthly cap</dt><dd>{b.cap===null?'Not configured':money(b.cap)}</dd></div></dl><small>Configured rates, not a provider invoice.</small></>;
}
export default function AdministrationOverview({actor}:{actor:CommandActor}){
  const [revision,refresh]=useState(0);
  useResumeRead(()=>refresh(n=>n+1));
  const overview=useObservation('/api/welmity-admin?module=administration-overview',revision,snapshot);
  const spending=useObservation(actor.is_owner?'/api/welmity-whatsapp-live?view=budget':null,revision,budget);
  const alerts=useObservation(actor.securityPages?.includes('security/alerts')?'/api/welmity-admin-security-alerts?view=count':null,revision,alertCount);
  const data=overview.state==='Operational'?overview.data:null;

  const users=data?.users;
  const masters=[['hospitals','Hospitals'],['doctors','Doctors'],['treatments','Treatments'],['treatment-pricing','Treatment pricing']].filter(([id])=>canRead(actor,id));
  useEffect(()=>{const anchor=window.location.hash.slice(1);if(['administration-integrations','administration-masters'].includes(anchor))document.getElementById(anchor)?.scrollIntoView();},[]);
  return <main className="adm-overview">
    <header className="adm-banner"><div><span className="adm-eyebrow">Command Centre / Administration</span><h1>Administration overview</h1><p>Account readiness, security signals and provider controls.</p></div><div className="adm-asof"><small>ACCOUNT SNAPSHOT</small><strong>{data?localTime(data.asOf):overview.state}</strong></div></header>
    {!data&&<p className="adm-message" role="status">{overview.state==='Loading'?'Loading authorized account figures…':overview.state==='Restricted'?'Administration data is restricted for this session.':'Account figures could not be retrieved. Refresh to try again.'}</p>}
    <section aria-label="Account and role indicators"><dl className="adm-metrics">
      {typeof users?.total==='number'&&<Metric label="Internal users" icon="users" value={users?.total} hint="Internal accounts, excluding QA"/>}
      {typeof users?.active==='number'&&<Metric label="Active accounts" icon="account" value={users?.active} hint="Enabled for sign-in"/>}
      {typeof users?.disabled==='number'&&<Metric label="Disabled accounts" icon="security" value={users?.disabled} hint="Internal access disabled"/>}
      {typeof users?.verification==='number'&&<Metric label="Pending verification" icon="email" value={users?.verification} hint="Active, email not verified"/>}
      {typeof data?.roles==='number'&&<Metric label="Configured roles" icon="roles" value={data?.roles} hint="Includes the protected owner role"/>}
      <Metric label="Security alerts" icon="alerts" value={alerts.state==='Operational'?alerts.data:alerts.state} hint="Your eligible events · last 24 hours"/>
    </dl></section>
    <div className="adm-panels">{typeof users?.attention==='number'&&<section><span className="adm-eyebrow">Account operations</span><h2>Administrative attention</h2><p className="adm-highlight"><b>{users.attention}</b> {users.attention===1?'account needs':'accounts need'} attention</p><dl className="adm-lines"><div><dt>Awaiting email verification</dt><dd>{users.verification}</dd></div><div><dt>Temporary password change due</dt><dd>{users.password}</dd></div></dl><small>Counts each active account once in the headline. No cross-module approval queue yet.</small></section>}
    <section><span className="adm-eyebrow">Protection</span><h2>Security posture</h2><p><strong>{alerts.state==='Operational'?`${alerts.data} eligible alert events`:alerts.state}</strong> · personal security alert centre</p><p>Alert visibility follows your session and the security trial’s eligibility rules. Organization-wide MFA and device coverage are unverified.</p><Link href="/admin/security" prefetch={false}>Review personal security <Icon name="arrow" size={14}/></Link></section>
    {data?.integrations&&<section id="administration-integrations"><span className="adm-eyebrow">Configuration only</span><h2>Integration readiness</h2><dl className="adm-lines">{data.integrations.map(i=><div key={i.name}><dt>{i.name}</dt><dd>{i.state}</dd></div>)}</dl><small>No provider connection is tested by this dashboard.</small>{actor.is_owner&&<div className="adm-links"><DomainLink page="documents-settings">Drive settings</DomainLink><DomainLink page="email-settings">Email settings</DomainLink></div>}</section>}
    {actor.is_owner&&<section><span className="adm-eyebrow">Provider control</span><h2>Usage &amp; budgets</h2><Budget result={spending}/>{actor.is_owner&&<div className="adm-links"><DomainLink page="whatsapp-operations">WhatsApp controls</DomainLink><DomainLink page="amity-control">AMITY quotas</DomainLink></div>}</section>}
    {data?.events&&<section><span className="adm-eyebrow">Audit register</span><h2>Recent administrative activity</h2>{!data.events.length?<p>No administrative events recorded in the selected registers.</p>:<ol className="adm-events">{data.events.map((e,i)=><li key={i}><div><b>{e.action.replace(/_/g,' ')}</b><small>{e.module}</small></div><time dateTime={e.created_at}>{localTime(e.created_at)}</time></li>)}</ol>}{canRead(actor,'audit')&&<DomainLink page="audit">Open audit register</DomainLink>}</section>}
    <section><span className="adm-eyebrow">Authorized destinations</span><h2>Quick administrative actions</h2><div className="adm-links">{canRead(actor,'users')&&<DomainLink page="users">Review users</DomainLink>}{canRead(actor,'roles')&&<DomainLink page="roles">Inspect permissions</DomainLink>}{canRead(actor,'settings')&&<DomainLink page="settings">Review settings</DomainLink>}</div>{masters.length>0&&<div id="administration-masters"><h3>Master data registers</h3><div className="adm-links">{masters.map(([id,label])=><DomainLink key={id} page={id}>{label}</DomainLink>)}</div></div>}</section></div>
  </main>;
}