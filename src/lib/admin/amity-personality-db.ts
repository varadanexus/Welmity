import type {PoolClient} from 'pg';
import {transaction} from './db';
import {defaultPersonality,validatePersonality,type Personality} from './amity-personality';
export async function getPersonality(c:PoolClient):Promise<Personality|null>{const {rows}=await c.query('select tone,length,language,followup from welmity_admin.amity_personality where id=1');return validatePersonality(rows[0]);}
export async function readPersonality():Promise<Personality>{try{return await transaction(getPersonality)??defaultPersonality;}catch{return defaultPersonality;}}
export async function savePersonality(c:PoolClient,p:Personality){const r=await c.query('update welmity_admin.amity_personality set tone=$1,length=$2,language=$3,followup=$4,updated_at=now() where id=1',[p.tone,p.length,p.language,p.followup]);if(r.rowCount!==1)throw Error('Personality not initialized');}
export async function personalityOverview(c:PoolClient){const exists=(await c.query("select to_regclass('welmity_admin.amity_personality') is not null as ready")).rows[0].ready as boolean;const audit=(await c.query("select action,created_at from welmity_admin.audit where module='amity-personality' order by created_at desc limit 20")).rows;return {ready:exists,personality:exists?await getPersonality(c):null,audit};}
