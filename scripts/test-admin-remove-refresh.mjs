import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
const root='src/app/admin';
function walk(p){return readdirSync(p,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(p,e.name)):[join(p,e.name)]);}
for(const path of walk(root).filter(p=>p.endsWith('.tsx'))){const s=readFileSync(path,'utf8');for(const m of s.matchAll(/<button\b(?:(?!<\/button>)[\s\S])*?<\/button>/g))assert(!/Refresh|Refreshing|↻/.test(m[0]),'Manual refresh button remains in '+path);}
const read=p=>readFileSync(join(root,p),'utf8');
assert(read('workspace.tsx').includes('const syncState=useSafeRefresh'));
assert(read('workspace.tsx').includes('saved={()=>{setEditor(undefined);void load(module)}}'));
assert(read('workspace.tsx').includes('refresh={()=>void load(module)}'));
assert(read('department-overview.tsx').includes('useSafeRefresh(async(mayApply,signal)'));
assert(read('department-overview.tsx').includes('Automatic synchronization will retry'));
assert(read('security/sessions/page.tsx').includes('setRefresh(n=>n+1)'));
assert(read('security/devices/page.tsx').includes('setRefresh(v=>v+1)'));
assert(read('security/alert-policy/page.tsx').includes('Save policy and evaluate'));
console.log('PASS: No manual refresh buttons in admin TSX; background synchronization, post-save reads and simulation save/evaluate retained.');
