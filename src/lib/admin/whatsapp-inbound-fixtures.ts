export const inboundFixtures=[
 {key:'acknowledged',label:'Acknowledgement',text:'Thank you for the information. I have received your update.'},
 {key:'callback_requested',label:'Callback requested',text:'Please arrange a callback when the coordination team is available.'},
 {key:'follow_up_requested',label:'Follow-up requested',text:'Could you share the next coordination step?'},
 {key:'closing_acknowledged',label:'Closure acknowledgement',text:'Thank you for your assistance. I have noted the update.'}
] as const;
export type InboundFixtureKey=typeof inboundFixtures[number]['key'];
export function inboundFixture(key:unknown){return inboundFixtures.find(f=>f.key===key);}
export type TestInboundEvent={id:string;conversation_id:string;fixture_key:InboundFixtureKey;received_at:string;read_at:string|null};
export type InboundSnapshot={available:boolean;events:TestInboundEvent[];total:number|null;unread:number|null;liveWebhookEnabled:false};
