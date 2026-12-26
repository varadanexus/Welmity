import type {PoolClient} from 'pg';
type Policy={restricted:boolean;revision:string;name:number|null;contact:number|null;verification:number|null;security:number|null};
export async function employeeProjection(c:PoolClient,writing=false):Promise<Policy|null>{
 if(!(await c.query("select to_regprocedure('welmity_admin.employee_projection_state(boolean)') is not null ready")).rows[0].ready)return null;
 return (await c.query('select welmity_admin.employee_projection_state($1) p',[writing])).rows[0].p;
}
export async function scopedMutationReady(c:PoolClient):Promise<boolean>{return (await c.query("select to_regprocedure('welmity_admin.employee_role_allowed(uuid)') is not null ready")).rows[0].ready;}
