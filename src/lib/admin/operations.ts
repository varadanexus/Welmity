import type {PoolClient} from 'pg';
import {isOperationsModule,operationsTables,operationsStatuses,operationsSources,operationsPriorities} from './operations-fields';
type Actor={id:string;is_owner:boolean;permissions:string[]};type Row=Record<string,unknown>;
const can=(a:Actor,p:string)=>a.is_owner||a.permissions.includes(p);
const reject=(status:number,error:string)=>({status,error});
const isUuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const isDate=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v&&v>='2000-01-01'&&v<='2100-12-31';
export async function listOperations(c:PoolClient,a:Actor,m:string){
 if(!isOperationsModule(m)||!can(a,`${m}.read`))throw new Error('Access denied');
 const table=operationsTables[m], link=m!=='enquiries'&&can(a,'enquiries.read');
 // Explicit projection. Do not expose linked enquiry details unless separately authorized.
 const {rows}=await c.query(`select r.id,r.test_code,r.status,r.source,r.priority,r.follow_up_on,r.version,r.updated_at,${link?'r.enquiry_id,e.test_code as enquiry_code':"null::uuid as enquiry_id,null::text as enquiry_code"},(r.follow_up_on<current_date and r.status not in ('closed','completed','cancelled','declined','converted','archived')) as overdue from welmity_admin.${table} r ${link?'left join welmity_admin.ops_enquiries e on e.id=r.enquiry_id':''} order by r.updated_at desc limit 500`);
 const options=link?(await c.query('select id,test_code as name from welmity_admin.ops_enquiries order by test_code limit 500')).rows:[];
 return {rows,roles:link?[{kind:'link-access'},...options]:[]};
}
export async function changeOperations(c:PoolClient,a:Actor,m:string,b:Row){
 if(!isOperationsModule(m)||!can(a,`${m}.read`)||!can(a,`${m}.write`))return reject(403,'Access denied.');
 if(b.operation!=='save'||b.synthetic!==true)return reject(400,'Confirm synthetic testing only.');
 const code=b.test_code,status=b.status,source=b.source,priority=b.priority,due=b.follow_up_on??'';
 if(typeof status!=='string'||!operationsStatuses[m].includes(status)||typeof source!=='string'||!operationsSources.includes(source)||typeof priority!=='string'||!operationsPriorities.includes(priority)||due!==''&&!isDate(due))return reject(400,'Check the supplied options and follow-up date.');
 const table=operationsTables[m],linked=m!=='enquiries',edit=b.edit===true;
 let id:string, previous:Row|undefined;
 if(edit){if(!isUuid(b.id)||typeof b.version!=='number'||!Number.isSafeInteger(b.version)||b.version<1)return reject(400,'Invalid record version.');id=b.id;previous=(await c.query(`select * from welmity_admin.${table} where id=$1 for update`,[id])).rows[0];if(!previous||previous.version!==b.version)return reject(409,'Record changed or missing. Refresh first.');if(code!==undefined&&previous.test_code!==code)return reject(400,'Test code is immutable.');}
 let enquiry:unknown=null;
 if(linked){if(can(a,'enquiries.read')){enquiry=b.enquiry_id||null;if(enquiry!==null&&(!isUuid(enquiry)||!(await c.query('select 1 from welmity_admin.ops_enquiries where id=$1',[enquiry])).rowCount))return reject(400,'Select an existing test enquiry.');}else{if(b.enquiry_id)return reject(403,'Enquiry access required to link records.');enquiry=previous?.enquiry_id??null;}}
 if(edit){id=b.id as string;const args=[id,b.version,status,source,priority,due||null,a.id,...(linked?[enquiry]:[])];const r=await c.query(`update welmity_admin.${table} set status=$3,source=$4,priority=$5,follow_up_on=$6,updated_by=$7,updated_at=now(),version=version+1${linked?',enquiry_id=$8':''} where id=$1 and version=$2`,args);if(!r.rowCount)return reject(409,'Refresh and try again.');}
 else {if(code!==undefined&&code!=='')return reject(400,'The test reference is assigned automatically.');const args=[status,source,priority,due||null,a.id,...(linked?[enquiry]:[])];id=(await c.query(`insert into welmity_admin.${table}(status,source,priority,follow_up_on,updated_by${linked?',enquiry_id':''}) values(${args.map((_,i)=>'$'+(i+1)).join(',')}) returning id`,args)).rows[0].id;}
 return {status:200,action:`ops_${m}_saved`,target:id!};
}
