import type {PoolClient} from 'pg';
import {allowedPage} from './page-policy';
import {driveStatus} from './drive-connectivity';
import {zohoConfig,zohoEnabled} from './zoho-connectivity';

type Actor={is_owner:boolean;permissions:string[];must_change_password:boolean;qa_account?:boolean};
type Accounts={total:number;active:number;disabled:number;verification:number;password:number;attention:number};
type Event={action:string;module:string;created_at:Date};
export async function administrationOverview(c:PoolClient,a:Actor){
  const can=(p:string)=>(a.is_owner||a.permissions.includes(p))&&allowedPage(a,p==='audit.read'?'governance/audit':p==='roles.read'?'administration/roles':'administration/users');
  if(a.qa_account||a.must_change_password||!(can('users.read')||can('roles.read')))throw new Error('Unauthorized overview');
  const users=can('users.read')?(await c.query<Accounts>(`select count(*)::int as total,
    count(*) filter(where active)::int as active,count(*) filter(where not active)::int as disabled,
    count(*) filter(where active and email_verified_at is null)::int as verification,
    count(*) filter(where active and must_change_password)::int as password,
    count(*) filter(where active and (email_verified_at is null or must_change_password))::int as attention
    from welmity_admin.users where not qa_account`)).rows[0]:null;
  const roles=can('roles.read')?(await c.query<{n:number}>('select count(*)::int as n from welmity_admin.roles')).rows[0].n:null;
  const events=can('audit.read')?(await c.query<Event>(`select action,module,created_at from welmity_admin.audit
    where module in ('users','roles','settings','portal-accounts') order by created_at desc,id desc limit 8`)).rows.map(e=>({...e,created_at:e.created_at.toISOString()})):null;
  let integrations:null|{name:string;state:string}[]=null;
  if(a.is_owner){
    const drive=driveStatus();
    const state=(enabled:boolean,configured:boolean)=>!enabled?'Disabled':configured?'Configured · unverified':'Configuration incomplete';
    integrations=[{name:'Google Drive',state:state(drive.enabled,drive.configured)},
      {name:'Zoho Mail',state:state(zohoEnabled(),zohoConfig().size>0)}];
  }
  return {users,roles,events,integrations,asOf:new Date().toISOString()};
}
export type AdministrationSnapshot=Awaited<ReturnType<typeof administrationOverview>>;