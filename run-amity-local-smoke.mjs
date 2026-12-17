import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// Only local HTTP. No credentials, no environment file reads, no cloud AI calls.
const args = process.argv.slice(2);
if (args.length > 1 || (args.length && !/^--port=\d{1,5}$/.test(args[0]))) {
  console.error('Usage: node run-amity-local-smoke.mjs [--port=3000]'); process.exit(2);
}
const port = args.length ? Number(args[0].split('=')[1]) : 3000;
if (port < 1 || port > 65535) throw Error('Invalid local port.');
const base = `http://localhost:${port}`;
const failures = [];
let passed = 0;
async function request(path, options = {}) {
  return fetch(base + path, { ...options, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(20000) });
}
async function check(label, fn) {
  try { await fn(); passed++; console.log(`PASS: ${label}`); }
  catch (e) { failures.push(label); console.log(`FAIL: ${label} — ${e.message}`); }
}
function status(r, allowed) { assert(allowed.includes(r.status), `HTTP ${r.status}; expected ${allowed.join(' / ')}`); }
function noStore(r) { assert(/(?:^|[,\s])no-store(?:$|[,\s])/i.test(r.headers.get('cache-control') || ''), 'Missing no-store header'); }
console.log(`AMITY local HTTP smoke checks (${base})`);
console.log('No cookies, credentials, valid submissions, policy changes, or provider requests.');
try { const r = await request('/'); status(r,[200]); await r.body?.cancel(); }
catch(e) { console.error(`STOP: local website not reachable or not healthy (${e.message}). Start npm run dev -- --hostname 127.0.0.1 and verify the port.`); process.exit(2); }
await check('public homepage returns HTML', async()=>{const r=await request('/');status(r,[200]);assert((r.headers.get('content-type')||'').includes('text/html'),'Expected HTML');await r.body?.cancel();});
await check('admin login entry returns HTML', async()=>{const r=await request('/admin');status(r,[200]);assert((r.headers.get('content-type')||'').includes('text/html'),'Expected HTML');await r.body?.cancel();});
await check('public catalog shape and no-store', async()=>{
  const r=await request('/api/amity-public-knowledge');status(r,[200]);noStore(r);
  const v=await r.json();
  for(const key of ['guides','hospitals','doctors']) assert(Array.isArray(v[key]),`Missing catalog array ${key}`);
  for(const key of ['hospitalsAvailable','doctorsAvailable']) assert.equal(typeof v[key],'boolean',`Missing availability flag ${key}`);
  assert(['supabase','local-preview','unavailable'].includes(v.guideSource),'Unexpected guide source');
  console.log(`  Catalog: ${v.guides.length} guides (${v.guideSource}), ${v.hospitals.length} hospitals, ${v.doctors.length} doctors; hospital source available=${v.hospitalsAvailable}, doctor source available=${v.doctorsAvailable}.`);
  if(v.guideSource==='unavailable'||!v.hospitalsAvailable||!v.doctorsAvailable) console.log('  REVIEW: one or more directory sources are unavailable; shape check alone is not proof of retrieval health.');
});
for (const module of ['amity-control','amity-personality','amity-knowledge','amity-languages','amity-engagement','amity-leads','amity-analytics','amity-conversion','amity-performance']) {
  await check(`anonymous access denied: ${module}`,async()=>{const r=await request('/api/welmity-admin?module='+module);status(r,[401,403]);await r.body?.cancel();});
}
await check('cross-origin invalid test enquiry rejected', async()=>{
  const r=await request('/api/amity-test-leads',{method:'POST',headers:{'Origin':'http://invalid.example','Content-Type':'application/json'},body:JSON.stringify({probe:randomUUID()})});
  // Invalid payload has no usable lead fields; 404 is accepted when test capture disabled.
  status(r,[403,404]);await r.body?.cancel();
});
console.log(`\nHTTP SMOKE: ${passed}/${passed+failures.length} passed.`);
console.log('These checks do not establish authenticated RBAC, browser behaviour, data persistence, clinical accuracy or production security.');
if(failures.length){console.log('Failed checks: '+failures.join(', '));process.exitCode=1;}
