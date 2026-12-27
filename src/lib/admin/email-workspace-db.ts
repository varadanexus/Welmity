import type {PoolClient} from 'pg';
import type {EmailMode,EmailItem,EmailAccount,EmailCounts,EmailDraft,AccountDraft} from './email-workspace';
const base='welmity_admin.email_preparations',accounts='welmity_admin.email_mailboxes';
// The shared template projection must not load mailbox labels or other record kinds.
export async function emailSnapshot(c:PoolClient,mode:EmailMode,query='',offset=0,templatesOnly=false){
 if(templatesOnly&&mode!=='templates')throw Error('Template scope required');
 const empty={counts:null,rows:[],accounts:[],total:0};
 if(['inbox','sent','delivery'].includes(mode))return {...empty,available:false};
 if(mode==='overview'||mode==='settings'){
 const {rows}=await c.query<EmailCounts>(`select count(*) filter(where kind='draft' and state='draft')::int as drafts,count(*) filter(where kind='draft' and state='planned')::int as planned,count(*) filter(where kind='draft' and state<>'archived' and starred)::int as starred,count(*) filter(where state='archived' and not trashed)::int as archived,count(*) filter(where kind='template' and state='draft')::int as templates,(select count(*)::int from ${accounts}) as accounts,(select count(*)::int from ${accounts} where active) as "activeAccounts" from ${base} where expires_at>now()`);
 return {...empty,counts:rows[0],available:true};}
 const mailboxes=templatesOnly?[]:(await c.query<EmailAccount>(`select id,address,label,signature,active,revision from ${accounts} order by label,address limit 30`)).rows;
 if(mode==='accounts')return {...empty,accounts:mailboxes,total:mailboxes.length,available:true};
 const {rows}=await c.query<{total:number;rows:EmailItem[]}>(`with filtered as (select id,kind,mailbox_id,recipient,subject,body,state,planned_at::text,starred,revision,updated_at::text,expires_at::text from ${base} where expires_at>now() and (($1 in ('compose','drafts') and kind='draft' and state='draft') or ($1='scheduled' and kind='draft' and state='planned') or ($1='starred' and kind='draft' and state<>'archived' and starred) or ($1='archive' and state='archived' and not trashed) or ($1='trash' and state='archived' and trashed) or ($1='templates' and kind='template' and state='draft')) and ($2='' or strpos(lower(concat_ws(' ',subject,recipient)),lower($2))>0)), page as (select * from filtered order by updated_at desc,id limit 50 offset $3) select (select count(*)::int from filtered) as total,coalesce((select jsonb_agg(to_jsonb(page) order by updated_at desc,id) from page),'[]'::jsonb) as rows`,[mode,query,offset]);
 const templates=mode==='compose'? (await c.query<Pick<EmailItem,'id'|'subject'|'body'>>(`select id,subject,body from ${base} where kind='template' and state='draft' and expires_at>now() order by subject limit 100`)).rows:[];
 return {...empty,rows:rows[0].rows,total:rows[0].total,accounts:mailboxes,templates,available:true};
}
export async function eraseActiveTemplate(c:PoolClient,id:string,revision:number){
 return (await c.query(`delete from ${base} where id=$1 and revision=$2 and kind='template' and state='draft' and expires_at>now()`,[id,revision])).rowCount===1;
}
async function lock(c:PoolClient){await c.query('select pg_advisory_xact_lock(784392635)');}
export async function saveEmailAccount(c:PoolClient,d:AccountDraft){
 await lock(c);
 if(d.revision===null){const r=await c.query(`insert into ${accounts}(id,address,label,signature,active) select $1,$2,$3,$4,$5 where (select count(*) from ${accounts})<30 on conflict do nothing`,[d.id,d.address,d.label,d.signature,d.active]);return r.rowCount===1;}
 const r=await c.query(`update ${accounts} set label=$3,signature=$4,active=$5,revision=revision+1,updated_at=now() where id=$1 and address=$2 and revision=$6`,[d.id,d.address,d.label,d.signature,d.active,d.revision]);return r.rowCount===1;
}
export async function purgeEmailItems(c:PoolClient){return (await c.query(`delete from ${base} where expires_at<=now()`)).rowCount??0;}
export async function saveEmailItem(c:PoolClient,d:EmailDraft,cleanExpired=true){
 await lock(c);if(cleanExpired)await purgeEmailItems(c);
 if(d.state==='planned'&&(!d.plannedAt||Date.parse(d.plannedAt)<=Date.now()||Date.parse(d.plannedAt)>Date.now()+30*86400000))return false;
 if(d.kind==='draft'&&d.state!=='archived'&&!(await c.query(`select 1 from ${accounts} where id=$1 and active`,[d.mailboxId])).rowCount)return false;
 const args=[d.id,d.kind,d.mailboxId,d.recipient,d.subject,d.body,d.state,d.plannedAt,d.starred];
 if(d.revision===null){const r=await c.query(`insert into ${base}(id,kind,mailbox_id,recipient,subject,body,state,planned_at,starred,expires_at) select $1::uuid,$2::text,$3::uuid,$4::text,$5::text,$6::text,$7::text,$8::timestamptz,$9::boolean,now()+case when $2::text='template' then interval '365 days' else interval '30 days' end where (select count(*) from ${base})<500 and ($8::timestamptz is null or ($8::timestamptz>now() and $8::timestamptz<now()+interval '30 days')) on conflict(id) do nothing`,args);return r.rowCount===1;}
 const r=await c.query(`update ${base} set mailbox_id=$3,recipient=$4,subject=$5,body=$6,state=$7,planned_at=$8,starred=$9,revision=revision+1,updated_at=now(),expires_at=case when $7='archived' then least(expires_at,now()+interval '7 days') else expires_at end where id=$1 and kind=$2 and revision=$10 and expires_at>now() and state<>'archived' and ($8::timestamptz is null or ($8::timestamptz>now() and $8::timestamptz<expires_at))`,[...args,d.revision]);return r.rowCount===1;
}
export async function eraseEmailItem(c:PoolClient,id:string,revision:number){return (await c.query(`delete from ${base} where id=$1 and revision=$2`,[id,revision])).rowCount===1;}
