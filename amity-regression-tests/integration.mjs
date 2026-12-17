import assert from 'node:assert/strict';
import fs from 'node:fs';
import {modules,permissions} from '../src/lib/admin/modules.ts';
import {canRead,departmentFor,visibleDepartments,departmentItems} from '../src/app/admin/command-navigation.ts';
const ids=['amity-control','amity-personality','amity-sandbox','amity-knowledge','amity-languages','amity-engagement','amity-leads','amity-analytics','amity-conversion','amity-performance','amity-safety'];
const actor={display_name:'Test operator',role_name:'Test',permissions:ids.flatMap(id=>[id+'.read',id+'.write']),is_owner:false,must_change_password:false};
const owner={...actor,is_owner:true,permissions:[]};
for(const id of ids){assert.equal(modules.filter(m=>m[0]===id).length,1,id);assert.ok(departmentFor(id),id+' is not in navigation');assert.equal(canRead(actor,id),false,id+' unexpectedly visible');assert.equal(canRead(owner,id),true,id+' not available to owner');assert.ok(!permissions.includes(id+'.write'),id+' generic write must not be assignable');}
assert.ok(!visibleDepartments(actor).some(d=>d.pages.some(p=>ids.includes(p))));const d=departmentFor(ids[0]);assert.equal(departmentItems(owner,d.id).filter(i=>ids.includes(i.id)).length,ids.length);
const read=p=>fs.readFileSync(p,'utf8');const a=read('src/app/api/welmity-admin/route.ts'),c=read('src/components/welmity-concierge.tsx'),r=read('src/app/api/welmity-concierge/route.ts'),form=read('src/components/amity-lead-form.tsx');
for(const id of ['amity-control','amity-personality','amity-knowledge','amity-languages','amity-engagement','amity-leads','amity-analytics','amity-conversion','amity-performance'])assert.ok(a.includes("if(m==='"+id+"'){if(!a.is_owner)"),id+' API owner guard not located');
assert.ok(c.includes('AMITY_LEAD_CAPTURE_V1'));assert.ok(c.includes('trackAmity('));assert.ok(form.includes('trackAmityForm('));assert.ok(form.includes('validateLead(draft)'));
assert.ok(r.includes('cloudPreviewAllowed('));assert.ok(r.includes('reserveAmityAttempt(visitor,p)'));assert.ok(r.includes('recordPerformance'));assert.ok(!r.includes('social-preview'));
console.log('PASS: integrated navigation, owner-only access, form/analytics and cloud privacy wiring (source checks).');
