import 'server-only';
import type {PoolClient} from 'pg';
import {assignableIds,explicitCampaignActions} from './access-registry';

// Caller has bound the validated session to this transaction. Never derive
// ownership from an appointment, or accept a permission list from the client.
export async function resolveAdministrator(c:PoolClient,a:{id:string;permissions:string[];is_owner:boolean;must_change_password:boolean}){
 if(a.is_owner||a.must_change_password)return;
 if(!(await c.query("select to_regprocedure('welmity_admin.delegated_access_v1()') is not null ready")).rows[0]?.ready)return;
 const state=(await c.query('select * from welmity_admin.delegated_access_v1()')).rows[0];
 if(!state)return;
 if(state.employee!==a.id||!state.revision||!Array.isArray(state.denied)||!Array.isArray(state.resources)||!Array.isArray(state.effective))throw Error('Administrator authority unavailable.');
 // SQL owns appointment denials, page restrictions and technical prerequisites.
 // Validate vocabulary without recomputing a second, potentially different set.
 const rights=new Set<string>(state.effective);
 if([...rights].some(k=>!assignableIds.includes(k)||explicitCampaignActions.includes(k)))throw Error('Administrator permission registry mismatch.');
 Object.defineProperty(a,'administratorResources',{value:new Set<string>(state.resources)});
 Object.assign(a,{administratorRevision:state.revision,permissions:[...rights].sort()});
}