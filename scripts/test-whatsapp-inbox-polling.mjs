import assert from 'node:assert/strict';
import {startInboxPolling} from '../src/lib/admin/inbox-polling.ts';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let enabled=true,active=0,maxActive=0,reads=0,results=0,errors=0,aborts=0;
const poll=startInboxPolling({
 interval:10,timeout:100,
 canPoll:()=>enabled,
 read:signal=>new Promise((resolve,reject)=>{
  reads++;active++;maxActive=Math.max(active,maxActive);
  const timer=setTimeout(()=>{active--;resolve(reads);},15);
  signal.addEventListener('abort',()=>{clearTimeout(timer);active--;aborts++;reject(new Error('aborted'));},{once:true});
 }),
 onResult:()=>results++,onError:()=>errors++,onSettled:()=>{}
});
for(let i=0;i<10;i++)poll.wake();
await sleep(80);
assert.equal(maxActive,1);
assert.ok(results>=1);
enabled=false;
await sleep(40);
const pausedReads=reads,pausedResults=results;
await sleep(40);
assert.equal(reads,pausedReads);
assert.equal(results,pausedResults);
enabled=true;
poll.wake();
assert.equal(reads,pausedReads+1);
poll.stop();
await sleep(40);
assert.equal(aborts,1);
assert.equal(results,pausedResults);
assert.equal(errors,0);
assert.equal(active,0);
let retryReads=0,recovered=0,failed=0;
const retry=startInboxPolling({
 interval:10,timeout:100,canPoll:()=>true,
 read:async()=>{if(++retryReads===1)throw new Error('temporary');return 'ok';},
 onResult:()=>recovered++,onError:()=>failed++,onSettled:()=>{}
});
await sleep(80);retry.stop();
assert.equal(failed,1);
assert.ok(recovered>=1);
let timedOut=0;
const timeout=startInboxPolling({interval:100,timeout:10,canPoll:()=>true,
 read:signal=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('abort')),{once:true})),
 onResult:()=>assert.fail('timed out result committed'),onError:()=>timedOut++,onSettled:()=>{}});
await sleep(30);timeout.stop();assert.equal(timedOut,1);
console.log('PASS: serial, pause, abort, retry, and timeout behaviour');
