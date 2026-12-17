import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolvePageHelp,overviewHelp,registerHelp,routeHelp} from '../src/app/admin/command-help.ts';
const read=p=>readFileSync('src/app/admin/'+p,'utf8');
const nav=read('command-navigation.ts');
const departments=[...nav.matchAll(/\{id:'([^']+)',title:'[^']+'[^\n]*?pages:\[([^\]]*)\]/g)];
assert.equal(departments.length,12);
const mapped=[];
for(const [,id,pages] of departments){if(id==='security')continue;const path='/admin/workspaces/'+id;assert.equal(resolvePageHelp(id,'',path),overviewHelp[id]);for(const [,page] of pages.matchAll(/'([^']+)'/g)){assert.equal(resolvePageHelp(id,page,path),registerHelp[page]);mapped.push(page);}}
assert.equal(mapped.length,34);assert.equal(new Set(mapped).size,34);
const routes=[...nav.matchAll(/href:'(\/admin\/(?:security|account|email-verification|mobile-verification)[^']*)'/g)].map(m=>m[1]);
assert.equal(new Set(routes).size,14);for(const path of routes)assert.equal(resolvePageHelp(path.startsWith('/admin/security')?'security':'account','',path),routeHelp[path]);
assert.equal(resolvePageHelp('command','','/admin'),overviewHelp.command);
assert.equal(resolvePageHelp('account','password','/admin').title,'Change password');
assert.equal(resolvePageHelp('command','__unavailable__','/admin/workspaces/hospitals').title,'Page unavailable');
assert.equal(resolvePageHelp('security','__unavailable__','/admin/security/role-policies').title,'Page unavailable');
assert.equal(resolvePageHelp('hospitals','unknown','/admin/workspaces/hospitals').title,'Page unavailable');
assert.equal(resolvePageHelp('hospitals','constructor','/admin/workspaces/hospitals').title,'Page unavailable');
const all=[...Object.values(overviewHelp),...Object.values(registerHelp),...Object.values(routeHelp),resolvePageHelp('account','password','/admin')];
assert.equal(all.length,61);assert.equal(new Set(all.map(x=>x.title)).size,all.length);for(const x of all){assert(x.purpose.length>20);assert(x.actions.length>=3);}
const shell=read('command-shell.tsx');assert(shell.includes('resolvePageHelp(workspace,page,pathname)'));assert(shell.includes('pageHelp.actions.map'));assert(shell.includes('aria-expanded={helpOpen}'));assert(shell.includes('setHelpOpen(false);if(mainRef.current)'));assert(!shell.includes('<strong>Workspace navigation</strong>'));assert(read('workspace.tsx').includes('page="password"'));assert(read('command-protected.tsx').includes("?'__unavailable__':undefined"));
console.log('PASS: 61 distinct help guides (12 launcher/department overviews, 34 registers, 14 account/security routes, password change); route changes and unavailable states covered.');
console.log('Static and resolver validation only; verify actual popover navigation in browser.');
