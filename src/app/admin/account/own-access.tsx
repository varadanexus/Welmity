'use client';
import {useState} from 'react';
export default function OwnAccess(){
 const [grants,setGrants]=useState<string[]>(),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function load(){setBusy(true);setError('');setGrants(undefined);try{
  const response=await fetch('/api/welmity-admin',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'own-access'})});
  if(!response.ok)throw Error(response.status===403?'Access not assigned.':'Unable to verify your access.');
  const result=await response.json();setGrants(result.permissions);
 }catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 return <section><h3>My access</h3><button className="wa-secondary" disabled={busy} onClick={load}>{busy?'Checking…':'Review my grants'}</button>{error&&<p role="alert">{error}</p>}{grants&&<details open><summary>{grants.length} permission identifiers</summary><p>Other domain policies, record restrictions and release controls still apply.</p><ul>{grants.map(p=><li key={p}>{p}</li>)}</ul></details>}</section>;
}