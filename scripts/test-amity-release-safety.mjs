import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {overviewHelp,registerHelp,routeHelp,resolvePageHelp} from '../src/app/admin/command-help.ts';
import {cloudPreviewAllowed} from '../src/lib/amity-safety-request.ts';
const read=p=>readFileSync(p,'utf8');
const site=read('src/components/site-chrome.tsx');
assert.equal((site.match(/<WelmityConcierge\/>/g)||[]).length,1);
assert(site.includes("{process.env.NODE_ENV==='development'?<WelmityConcierge/>:<AmityPublicLauncher/>}"));
assert.equal(cloudPreviewAllowed('production','true','true'),false);
const help=[...Object.values(overviewHelp),...Object.values(registerHelp),...Object.values(routeHelp),resolvePageHelp('account','password','/admin')];
assert.equal(help.length,61);assert.equal(new Set(help.map(h=>h.title)).size,61);for(const h of help){assert(h.actions.length>=3,h.title);}
assert.equal(resolvePageHelp('amity-ai','','/admin/workspaces/amity-ai'),overviewHelp['amity-ai']);
const nav=read('src/app/admin/command-navigation.ts');const match=nav.match(/\{id:'amity-ai'.*?pages:\[([^\]]+)\]/);assert(match);const ids=[...match[1].matchAll(/'([^']+)'/g)].map(x=>x[1]);assert.equal(ids.length,12);for(const id of ids)assert.equal(resolvePageHelp('amity-ai',id,'/admin/workspaces/amity-ai'),registerHelp[id]);
assert(read('.gitignore').includes('/.amity-*-backup/'));
console.log('PASS: gated public widget, local preview gate, 61 help guides and backup exclusion. Source checks, not browser or production tests.');
