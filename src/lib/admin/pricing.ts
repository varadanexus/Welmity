import type {PoolClient} from 'pg';
import {pricingFields,isPricingModule} from './pricing-fields';
type Actor={id:string;is_owner:boolean;permissions:string[]};type Row=Record<string,unknown>;
const tables:Record<string,string>={'treatment-pricing':'treatment_pricing',packages:'service_packages'};
const can=(a:Actor,p:string)=>a.is_owner||a.permissions.includes(p);
const reject=(status:number,error:string)=>({status,error});
const invalid=()=>{throw new Error('pricing_validation')};
function txt(v:unknown,max:number,required=false){if(v==null&&!required)return '';if(typeof v!=='string'||v.trim().length>max||required&&!v.trim())return invalid();return v.trim()}
function date(v:unknown){if(v==null||v==='')return null;if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)return invalid();return v}
function slug(v:unknown,required=false){const s=txt(v,100,required);if(!s)return null;if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s))return invalid();return s}
function amount(v:unknown,required=false){if(v==null||v===''){if(required)return invalid();return null;}if(typeof v!=='string'||!/^\d{1,10}(\.\d{1,2})?$/.test(v))return invalid();return v}
export async function listPricing(c:PoolClient,m:string){if(!isPricingModule(m))throw new Error('Unknown module');const table=tables[m];const {rows}=await c.query(`select r.*,t.name as treatment_name${m==='treatment-pricing'?',h.name as hospital_name':''},(r.expires_on is not null and r.expires_on<current_date) as expired from welmity_admin.${table} r left join public.welmity_care_guides t on t.slug=r.treatment_slug ${m==='treatment-pricing'?'join welmity_admin.hospital_master h on h.slug=r.hospital_slug':''} order by r.updated_at desc limit 500`);const {rows:treatments}=await c.query('select slug as id,name from public.welmity_care_guides order by name limit 500');const hospitals=m==='treatment-pricing'?(await c.query('select slug as id,name from welmity_admin.hospital_master order by name limit 500')).rows:[];return {rows,roles:[...treatments.map(r=>({...r,kind:'treatment'})),...hospitals.map(r=>({...r,kind:'hospital'}))]}}
export async function changePricing(c:PoolClient,a:Actor,m:string,b:Row){if(!isPricingModule(m)||!can(a,`${m}.read`)||!can(a,`${m}.write`))return reject(403,'Access denied.');if(b.operation!=='save')return reject(400,'Unknown operation.');try{
 const d:Row={};for(const f of pricingFields[m]){const v=b[f.key];if(f.kind==='amount')d[f.key]=amount(v,f.required);else if(f.kind==='date')d[f.key]=date(v);else if(f.kind==='hospital'||f.kind==='treatment')d[f.key]=slug(v,f.required);else if(f.kind==='select'){if(typeof v!=='string'||!f.options?.includes(v))return invalid();d[f.key]=v;}else d[f.key]=txt(v,f.max??150,f.required)}
 for(const prefix of ['cost','estimate']){const min=d[`${prefix}_min`],max=d[`${prefix}_max`];if((min==null)!==(max==null)||min!=null&&max!=null&&Number(min)>Number(max))return reject(400,'Enter both range values, low not exceeding high.');}
 if(d.starts_on&&d.expires_on&&String(d.starts_on)>String(d.expires_on))return reject(400,'Expiry cannot precede effective date.');
 if(d.status==='active'&&m==='treatment-pricing'&&(!d.source_ref||!d.starts_on||!d.expires_on))return reject(400,'Active pricing requires a written quote reference and validity dates.');
 if(d.treatment_slug&&!(await c.query('select 1 from public.welmity_care_guides where slug=$1',[d.treatment_slug])).rowCount)return reject(400,'Select an existing treatment.');
 if(d.hospital_slug&&!(await c.query('select 1 from welmity_admin.hospital_master where slug=$1',[d.hospital_slug])).rowCount)return reject(400,'Select an existing hospital.');
 const table=tables[m],keys=Object.keys(d),vals=Object.values(d);let target:string;
 if(b.edit===true){if(typeof b.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.id)||typeof b.version!=='number'||!Number.isSafeInteger(b.version)||b.version<1)return invalid();target=b.id;const r=await c.query(`update welmity_admin.${table} set ${keys.map((k,i)=>`${k}=$${i+3}`).join(',')},version=version+1,updated_at=now(),updated_by=$${keys.length+3} where id=$1 and version=$2`,[target,b.version,...vals,a.id]);if(!r.rowCount)return reject(409,'Record changed or not found. Refresh and try again.');}
 else{target=(await c.query(`insert into welmity_admin.${table}(${keys.join(',')},updated_by) values(${Array.from({length:keys.length+1},(_,i)=>`$${i+1}`).join(',')}) returning id`,[...vals,a.id])).rows[0].id;}
 return {status:200,action:m==='packages'?'package_saved':'treatment_price_saved',target};
 }catch(e){if(e instanceof Error&&e.message==='pricing_validation')return reject(400,'Check required fields, amount precision and dates.');throw e;}}
