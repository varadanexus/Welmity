import type {PoolClient} from 'pg';
import {transaction} from './db';
import {validateEngagement,type Engagement} from '../amity-engagement';
export async function getEngagement(c:PoolClient){return validateEngagement((await c.query('select welcome,invitation,button,directory from welmity_admin.amity_engagement where id=1')).rows[0]);}
export async function saveEngagement(c:PoolClient,p:Engagement){const r=await c.query('update welmity_admin.amity_engagement set welcome=$1,invitation=$2,button=$3,directory=$4,updated_at=now() where id=1',[p.welcome,p.invitation,p.button,p.directory]);if(r.rowCount!==1)throw Error('Engagement settings not initialized');}
export async function engagementOverview(c:PoolClient){const ready=(await c.query("select to_regclass('welmity_admin.amity_engagement') is not null as ready")).rows[0].ready===true;const audit=(await c.query("select action,created_at from welmity_admin.audit where module='amity-engagement' order by created_at desc limit 20")).rows;return {ready,engagement:ready?await getEngagement(c):null,audit};}
// Public-safe enumerated settings only. Coalesce requests, cache for 30 seconds; no visitor identifiers.
let cache:{expires:number;value:Engagement|null}|null=null;let pending:Promise<Engagement|null>|null=null;
export async function readPublicEngagement(){if(cache&&cache.expires>Date.now())return cache.value;if(pending)return pending;pending=transaction(getEngagement).catch(()=>null).then(value=>{cache={expires:Date.now()+30000,value};return value;}).finally(()=>{pending=null;});return pending;}
