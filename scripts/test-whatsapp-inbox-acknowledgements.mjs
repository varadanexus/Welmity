import assert from 'node:assert/strict';
import {createInboxAcknowledgements} from '../src/lib/admin/inbox-acknowledgements.ts';

const forConversation=createInboxAcknowledgements();
const a=forConversation('a'),b=forConversation('b');
let visible=true,selected='a',finish;
const events=[];
const gate=id=>()=>visible&&selected===id;
const write=async(id,ids)=>{
 events.push([id,ids]);
 if(id==='a')await new Promise(resolve=>{finish=resolve;});
};
assert.equal(a.observe('displayed'),true);
assert.equal(a.observe('displayed'),false);
visible=false;
await a.flush(gate('a'),write);
assert.deepEqual(events,[],'hidden tab does not acknowledge a pending observation');
visible=true;
const first=a.flush(gate('a'),write);
a.observe('newly displayed');
selected='b';
b.observe('b displayed');
const next=b.flush(gate('b'),write).then(()=>events.push('read fresh snapshot'));
assert.deepEqual(events,[['a',['displayed']]],'switch waits for the submitted write; late arrivals are not included');
finish();
await Promise.all([first,next]);
await a.flush(gate('a'),write);
assert.deepEqual(events,[['a',['displayed']],['b',['b displayed']],'read fresh snapshot'],'no write for old/eclipsed conversation or stale count before acknowledgement');

b.observe('possibly committed');
await b.flush(gate('b'),async()=>{throw Error('lost response');});
await b.flush(gate('b'),write);
await b.flush(gate('b'),write);
assert.deepEqual(events.at(-1),['b',['possibly committed']]);
assert.equal(events.length,4,'failed writes retry only the same IDs, never duplicate a confirmed batch');
console.log('PASS: visible-tab gate, conversation switch, serialized poll/write, bounded exact IDs, idempotent retry');