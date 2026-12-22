import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {installSourceResolver} from '../g113b-loader.mjs';

installSourceResolver(fileURLToPath(new URL('../src',import.meta.url)));
const nav=await import('../src/app/admin/command-navigation.ts');
const {permissions}=await import('../src/lib/admin/modules.ts');
const {leadRequest,csvCell}=await import('../src/lib/admin/leads.ts');
const owner={id:'owner',is_owner:true,must_change_password:false,permissions:[]};
const staff={...owner,is_owner:false,permissions:['leads.read','leads.write']};
const ids=nav.visibleDepartments(owner).map(d=>d.id);
assert.equal(ids[ids.indexOf('patients')-1],'leads');
assert.equal(nav.departmentHref('leads'),'/admin/workspaces/leads');
assert.equal(nav.departmentItems(owner,'leads')[0].href,nav.moduleHref('leads'));
assert(!permissions.some(p=>p.startsWith('leads.')));
const db={query(){assert.fail('Access guard must run before any lead queries')}};
for(const denied of [staff,{...owner,must_change_password:true}]){
 assert(!nav.visibleDepartments(denied).some(d=>d.id==='leads'));
 assert.deepEqual(nav.departmentItems(denied,'leads'),[]);
 for(const op of ['list','detail','export','assign','note','status','schedule','complete','proposal','convert','archive','restore','priority','policy','publish-policy','adopt','review','case']){
  await assert.rejects(leadRequest(db,denied,{op},status=>{throw Error(String(status))}),/^Error: 403$/);
 }
}
assert.equal(csvCell(' \t=1+1'),`"'  =1+1"`);
assert.equal(csvCell('A"B'),`"A""B"`);
console.log('PASS: Leads navigation order, owner-only visibility, API denial before database access, CSV escaping. No session or browser test.');