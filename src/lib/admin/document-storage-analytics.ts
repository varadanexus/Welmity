// G10.1. Read-only, private registry accounting. Never queries the provider or file contents.
// Count a provider object once even if the current registry row also has a version row.
export const storageAnalyticsSQL=`with objects as (
 select d.folder_id, d.drive_id, d.sha256, d.size_bytes, d.status,
   'current' as kind, coalesce(v.created_at,d.created_at) as recorded_at,
   case when v.drive_id is not null and (v.document_id<>d.id or v.version_no<>d.version_no
      or v.sha256<>d.sha256 or v.size_bytes<>d.size_bytes or v.folder_id<>d.folder_id
      or v.subfolder_id is distinct from d.subfolder_id or v.subfolder_name is distinct from d.subfolder_name
      or v.status<>'ready') then 1
     when d.version_no>1 and v.drive_id is null then 1 else 0 end as mismatch
 from welmity_admin.drive_document_registry d
 left join welmity_admin.drive_document_versions v on v.drive_id=d.drive_id
 union all
 select v.folder_id,v.drive_id,v.sha256,v.size_bytes,v.status,'historical',v.created_at,
   case when v.version_no=d.version_no or v.folder_id<>d.folder_id
      or v.subfolder_id is distinct from d.subfolder_id or v.subfolder_name is distinct from d.subfolder_name
      then 1 else 0 end
 from welmity_admin.drive_document_versions v
 join welmity_admin.drive_document_registry d on d.id=v.document_id
 where not exists (select 1 from welmity_admin.drive_document_registry x where x.drive_id=v.drive_id)
), classified as (
 select *, case when status in ('ready','archived','recycled') then 1 else 0 end as confirmed
 from objects
), ranked as (
 select *, row_number() over(partition by sha256,size_bytes,confirmed order by drive_id) as copy_rank
 from classified
)
select folder_id,
 cast(count(*) filter(where kind='current') as text) as documents,
 cast(count(*) filter(where confirmed=1) as text) as recorded_objects,
 cast(coalesce(sum(size_bytes) filter(where kind='current' and status='ready'),0) as text) as active_bytes,
 cast(coalesce(sum(size_bytes) filter(where kind='current' and status='archived'),0) as text) as archived_bytes,
 cast(coalesce(sum(size_bytes) filter(where kind='current' and status='recycled'),0) as text) as recycled_bytes,
 cast(coalesce(sum(size_bytes) filter(where kind='historical' and confirmed=1),0) as text) as historical_bytes,
 cast(count(*) filter(where confirmed=0) as text) as unresolved_objects,
 cast(coalesce(sum(size_bytes) filter(where confirmed=0),0) as text) as unresolved_bytes,
 cast(coalesce(sum(size_bytes) filter(where confirmed=1 and recorded_at >= $1 and recorded_at <= $2),0) as text) as recent_bytes,
 cast(count(*) filter(where confirmed=1 and copy_rank>1) as text) as duplicate_objects,
 cast(coalesce(sum(size_bytes) filter(where confirmed=1 and copy_rank>1),0) as text) as duplicate_bytes,
 cast(coalesce(sum(mismatch),0) as text) as mismatch_objects
from ranked group by folder_id`;
const keys=['documents','recorded_objects','active_bytes','archived_bytes','recycled_bytes','historical_bytes','unresolved_objects','unresolved_bytes','recent_bytes','duplicate_objects','duplicate_bytes','mismatch_objects'] as const;
type Metric=typeof keys[number];
type Metrics=Record<Metric,number>;
const safe=(n:unknown)=>{if(typeof n!=='string'||!/^\d+$/.test(n)||!Number.isSafeInteger(Number(n)))throw Error('Invalid registry aggregate.');return Number(n);};
const zeros=():Metrics=>Object.fromEntries(keys.map(k=>[k,0])) as Metrics;
const retained=(m:Metrics)=>m.active_bytes+m.archived_bytes+m.recycled_bytes+m.historical_bytes;
function add(a:number,b:number){const n=a+b;if(!Number.isSafeInteger(n))throw Error('Registry total exceeds supported range.');return n;}
export function storageBudget(raw:unknown,warning:unknown){
 if(raw===undefined||raw==='')return {budgetBytes:null,warningPercent:80,configurationValid:true};
 if(typeof raw!=='string'||!/^\d{1,9}$/.test(raw)||Number(raw)<1|| (warning!==undefined&&warning!==''&&(typeof warning!=='string'||!/^\d{1,3}$/.test(warning)||Number(warning)<1||Number(warning)>100)))return {budgetBytes:null,warningPercent:80,configurationValid:false};
 return {budgetBytes:Number(raw)*1048576,warningPercent:warning===undefined||warning===''?80:Number(warning),configurationValid:true};
}
export function storageAnalytics(rows:Record<string,unknown>[],folders:{id:string;name:string}[],now:Date,budget:ReturnType<typeof storageBudget>){
 const known=new Map(folders.map(f=>[f.id,{name:f.name,...zeros()}]));const seen=new Set<string>();const total=zeros();
 for(const row of rows){if(typeof row.folder_id!=='string'||seen.has(row.folder_id)||!known.has(row.folder_id))throw Error('Unknown or duplicate registry department.');seen.add(row.folder_id);const entry=known.get(row.folder_id)!;
  for(const k of keys){entry[k]=safe(row[k]);total[k]=add(total[k],entry[k]);}}
 const retainedBytes=retained(total);if(!Number.isSafeInteger(retainedBytes))throw Error('Registry total exceeds supported range.');
 const projected90Bytes=total.mismatch_objects||!total.recent_bytes?null:add(retainedBytes,add(total.recent_bytes,add(total.recent_bytes,total.recent_bytes)));
 const percent=budget.budgetBytes===null?null:100*retainedBytes/budget.budgetBytes;
 return {checkedAt:now.toISOString(),basis:'registry-metadata' as const,departments:[...known.values()].map(m=>({...m,retainedBytes:retained(m)})),total:{...total,retainedBytes},projected90Bytes,...budget,budgetPercent:percent,budgetState:percent===null?'unconfigured':percent>=100?'exceeded':percent>=budget.warningPercent?'warning':'normal'};
}
export type StorageAnalytics=ReturnType<typeof storageAnalytics>;
