import assert from 'node:assert/strict';import fs from 'node:fs';
import {defaultEngagement,validateEngagement,welcomeText,contactLabel,directoryMessage,invitationGap} from '../src/lib/amity-engagement.ts';
import {contactInvitation} from '../src/lib/amity-conversion.ts';
assert.deepEqual(validateEngagement(defaultEngagement),defaultEngagement);assert.equal(validateEngagement({...defaultEngagement,custom:'unsafe'}),null);assert.equal(validateEngagement({...defaultEngagement,invitation:'always'}),null);assert.equal(validateEngagement({...defaultEngagement,button:['contact']}),null);
assert.match(welcomeText(defaultEngagement),/AMITY AI/);assert.match(directoryMessage(defaultEngagement),/help/);assert.equal(contactLabel(defaultEngagement),'Contact WELMITY');assert.equal(invitationGap({...defaultEngagement,invitation:'minimal'}),6);
const pair=[{role:'visitor',text:'I need help finding a specialist'},{role:'guide',text:'Explore specialists',topic:'doctors'}];
assert.equal(contactInvitation(pair,1,defaultEngagement), 'Contact WELMITY');assert.equal(contactInvitation(pair,1,{...defaultEngagement,invitation:'off'}),null);assert.equal(contactInvitation([{role:'visitor',text:'no thanks'},...pair],2),null);assert.equal(contactInvitation([...pair.slice(0,1),{role:'guide',text:'Seek emergency care'}],1),null);assert.equal(contactInvitation([...pair,{role:'visitor',text:'find a doctor'},pair[1]],3),null);
const later=[...pair,...Array.from({length:4},()=>[{role:'visitor',text:'hello'},{role:'guide',text:'Hello'}]).flat(),...pair];assert.equal(contactInvitation(later,later.length-1,defaultEngagement), 'Contact WELMITY');assert.equal(contactInvitation(later,later.length-1,{...defaultEngagement,invitation:'minimal'}),null);

console.log('PASS: engagement and invitation cadence functional checks.');
