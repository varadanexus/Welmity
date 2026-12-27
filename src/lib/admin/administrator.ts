import 'server-only';
import type {PoolClient} from 'pg';
import {assignableIds,roleDependencies} from './access-registry';

// Caller has bound the validated session to this transaction. Never derive
// ownership from an appointment, or accept a permission list from the client.
export async function resolveAdministrator(c:PoolClient,a:{id:string;permissions:string[];is_owner:boolean;must_change_password:boolean}){
 if(a.is_owner||a.must_change_password)return;
 if(!(await c.query("select to_regprocedure('welmity_admin.delegated_access_v1()') is not null ready")).rows[0]?.ready)return;
 const state=(await c.query('select * from welmity_admin.delegated_access_v1()')).rows[0];
 if(!state)return;
 if(state.employee!==a.id||!state.revision||!Array.isArray(state.denied)||!Array.isArray(state.resources)||!Array.isArray(state.effective))throw Error('Administrator authority unavailable.');
 const blocked=new Set<string>(state.denied);
 // Restriction markers are not capabilities. Removing them enables legacy defaults.
 const rights=new Set(assignableIds.filter(k=>!blocked.has(k)||k.endsWith('.explicit')||k.endsWith('.selected')));
 rights.delete('cases.update');
 if(blocked.has('cases.update'))for(const k of ['cases.stage','cases.review','cases.close'])rights.delete(k);
 if(blocked.has('leads.phone')||blocked.has('leads.email'))rights.delete('leads.contact');
 if(blocked.has('leads.contact')){rights.delete('leads.phone');rights.delete('leads.email')}
 let size;
 do{
  size=rights.size;
  for(const k of rights){
   if(k.endsWith('.explicit')||k.endsWith('.selected'))continue;
   if(roleDependencies(k,rights).some(p=>!rights.has(p)))rights.delete(k);
  }
 }while(size!==rights.size);
 const sql=new Set<string>(state.effective);
 if(sql.size!==rights.size||[...rights].some(k=>!sql.has(k)))throw Error('Administrator permission registry mismatch.');
 Object.defineProperty(a,'administratorResources',{value:new Set<string>(state.resources)});
 Object.assign(a,{administratorRevision:state.revision,permissions:[...rights].sort()});
}