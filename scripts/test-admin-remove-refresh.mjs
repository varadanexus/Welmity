import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
const root='src/app/admin';
function walk(p){return readdirSync(p,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(p,e.name)):[join(p,e.name)]);}
// Temporary, explicit exceptions for the frozen AMITY local trial. No other page may add a manual refresh control.
const amityDeferred=new Set(['amity-analytics-panel.tsx','amity-command.tsx','amity-conversion-panel.tsx','amity-enterprise-panel.tsx','amity-knowledge-panel.tsx','amity-language-panel.tsx','amity-leads-panel.tsx','amity-performance-panel.tsx','amity-safety-panel.tsx'].map(p=>join(root,p)));
const deferred=[];
for(const path of walk(root).filter(p=>p.endsWith('.tsx'))){const s=readFileSync(path,'utf8');const buttons=[...s.matchAll(/<button\b(?:(?!<\/button>)[\s\S])*?<\/button>/g)].filter(m=>/Refresh|Refreshing|↻/.test(m[0]));if(amityDeferred.has(path)){assert(buttons.length<=1,'Additional manual refresh control in '+path);if(buttons.length)deferred.push(path);continue;}assert.equal(buttons.length,0,'Manual refresh button remains in '+path);}
console.log('DEFERRED: '+deferred.length+' AMITY trial refresh controls; safe automatic synchronization still needs AMITY-specific integration.');
const read=p=>readFileSync(join(root,p),'utf8');
assert(read('workspace.tsx').includes('const syncState=useSafeRefresh'));
assert(read('workspace.tsx').includes('saved={()=>{setEditor(undefined);void load(module)}}'));
assert(read('workspace.tsx').includes('refresh={()=>void load(module)}'));
assert(read('department-overview.tsx').includes('useSafeRefresh(async(mayApply,signal)'));
assert(read('department-overview.tsx').includes('Automatic synchronization will retry'));
assert(read('security/sessions/page.tsx').includes('setRefresh(n=>n+1)'));
assert(read('security/devices/page.tsx').includes('setRefresh(v=>v+1)'));
assert(read('security/alert-policy/page.tsx').includes('Save policy and evaluate'));
console.log('PASS: No manual refresh buttons outside the documented AMITY trial exceptions; background synchronization, post-save reads and simulation save/evaluate retained.');
