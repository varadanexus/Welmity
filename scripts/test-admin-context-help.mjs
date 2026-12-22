import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolvePageHelp,overviewHelp,registerHelp,routeHelp} from '../src/app/admin/command-help.ts';
const read=p=>readFileSync('src/app/admin/'+p,'utf8');
const nav=read('command-navigation.ts');
import {departments, departmentHref} from '../src/app/admin/command-navigation.ts';
assert.deepEqual(departments.map(d=>d.id),'hospitals doctors treatments leads patients referrals pricing amity-ai website portals email whatsapp call-management contact-directory meetings notification-studio follow-up-centre whatsapp-assigned administration security document-management governance'.split(' '));
const mapped=[];
for(const {id,pages} of departments){
 if(id==='security')continue;
 const path=departmentHref(id);
 if(id==='whatsapp-assigned'){
  assert.equal(path,'/admin/whatsapp-assigned');
  assert.equal(resolvePageHelp(id,'','/admin/workspaces/'+id).title,'Page unavailable');
 }else assert.equal(resolvePageHelp(id,'',path),overviewHelp[id],id);
 for(const page of pages){assert.ok(Object.hasOwn(registerHelp,page),page);assert.equal(resolvePageHelp(id,page,path),registerHelp[page],page);mapped.push(page);}
}
assert.equal(mapped.length,76);assert.equal(new Set(mapped).size,76);
assert.deepEqual(Object.keys(registerHelp).sort(),mapped.sort());
const routes=[...nav.matchAll(/href:'(\/admin\/(?:security|account|email-verification|mobile-verification)[^']*)'/g)].map(m=>m[1]);
assert.equal(new Set(routes).size,14);for(const path of routes)assert.equal(resolvePageHelp(path.startsWith('/admin/security')?'security':'account','',path),routeHelp[path]);
assert.equal(resolvePageHelp('command','','/admin'),overviewHelp.command);
assert.equal(resolvePageHelp('account','password','/admin').title,'Change password');
assert.equal(resolvePageHelp('command','__unavailable__','/admin/workspaces/hospitals').title,'Page unavailable');
assert.equal(resolvePageHelp('security','__unavailable__','/admin/security/role-policies').title,'Page unavailable');
assert.equal(resolvePageHelp('hospitals','unknown','/admin/workspaces/hospitals').title,'Page unavailable');
assert.equal(resolvePageHelp('hospitals','constructor','/admin/workspaces/hospitals').title,'Page unavailable');
const all=[...Object.values(overviewHelp),...Object.values(registerHelp),...Object.values(routeHelp),resolvePageHelp('account','password','/admin')];
assert.equal(all.length,112);assert.equal(new Set(all.map(x=>x.title)).size,all.length);for(const x of all){assert(x.purpose.length>20,x.title);assert(x.actions.length>=3,x.title);}
const shell=read('command-shell.tsx');assert(shell.includes('resolvePageHelp(workspace,page,pathname)'));assert(shell.includes('pageHelp.actions.map'));assert(shell.includes('aria-expanded={helpOpen}'));assert(shell.includes('setHelpOpen(false);if(mainRef.current)'));assert(!shell.includes('<strong>Workspace navigation</strong>'));assert(read('workspace.tsx').includes('page="password"'));assert(read('command-protected.tsx').includes("?'__unavailable__':undefined"));
console.log('PASS: 112 distinct help guides (21 overviews, 76 registers, 14 account/security routes and password change).');
console.log('Static and resolver validation only; verify actual popover navigation in browser.');
