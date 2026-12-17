import type {PoolClient} from 'pg';
import {transaction} from './db';
import {validatePublicControl,type PublicControl} from '../amity-production';
export async function getPublicControl(c:PoolClient):Promise<PublicControl|null>{
 const {rows}=await c.query('select public_enabled as enabled,public_revision as revision from welmity_admin.amity_policy where id=1');return validatePublicControl(rows[0]);
}
export async function readPublicControl(){try{return await transaction(getPublicControl)}catch{return null;}}
export async function savePublicControl(c:PoolClient,value:PublicControl){
 await c.query('select pg_advisory_xact_lock(784392621)');
 const r=await c.query('update welmity_admin.amity_policy set public_enabled=$1,public_revision=public_revision+1 where id=1 and public_revision=$2 returning public_enabled as enabled,public_revision as revision',[value.enabled,value.revision]);return validatePublicControl(r.rows[0]);
}
// Short read cache for public launcher polling only; provider attempts always recheck the database.
let cached:{expires:number;value:boolean}|null=null;let pending:Promise<boolean>|null=null;
export function publicWidgetEnabled(){if(cached&&cached.expires>Date.now())return Promise.resolve(cached.value);if(pending)return pending;pending=readPublicControl().then(v=>{const value=v?.enabled===true;cached={expires:Date.now()+10000,value};return value;}).finally(()=>{pending=null});return pending;}
