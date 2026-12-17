import type {PoolClient} from 'pg';
import {nextStages,type PipelineEdit,type Stage} from '../amity-pipeline';
export async function listAmityTestLeads(c:PoolClient){
 const ready=(await c.query("select exists(select 1 from information_schema.columns where table_schema='welmity_admin' and table_name='amity_test_leads' and column_name='revision') as ready")).rows[0].ready===true;
 if(!ready)return {ready,rows:[],today:null};
 const {rows}=await c.query("select reference,name,country,method,contact,relationship,language,source,consent_version,created_at,stage,followup_on::text,revision,stage_updated_at from welmity_admin.amity_test_leads order by created_at desc limit 100");
 const today=(await c.query("select (now() at time zone 'Asia/Kolkata')::date::text as today")).rows[0].today;
 return {ready,rows,today};
}
export async function saveAmityTestLead(c:PoolClient,p:PipelineEdit):Promise<'ok'|'missing'|'conflict'|'transition'>{
 const row=(await c.query<{stage:Stage;revision:number}>('select stage,revision from welmity_admin.amity_test_leads where reference=$1 for update',[p.reference])).rows[0];
 if(!row)return 'missing';if(row.revision!==p.revision)return 'conflict';if(!nextStages[row.stage]?.includes(p.stage))return 'transition';
 const r=await c.query('update welmity_admin.amity_test_leads set stage=$2,followup_on=$3::date,revision=revision+1,stage_updated_at=now() where reference=$1 and revision=$4',[p.reference,p.stage,p.followupOn,p.revision]);
 return r.rowCount===1?'ok':'conflict';
}
