'use client';
import {useState} from 'react';
import type {Box} from '../lib/contacts';
export function Email({box}:{box:Box}){
 const [status,set]=useState('');const address=box+'@welmity.com';
 return <div className="letter"><a href={'mailto:'+address}><svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M3 6l9 7 9-7"/></svg>{address}</a><button type="button" aria-label={'Copy '+address} onClick={async()=>{try{await navigator.clipboard.writeText(address);set('Copied')}catch{set('Select the address to copy')}setTimeout(()=>set(''),2600)}}><svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="8" y="8" width="13" height="14" rx="2"/><path d="M5 16H3V2h13v3"/></svg></button><span role="status">{status}</span></div>
}
