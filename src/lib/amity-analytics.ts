export const analyticsEvents=['first_turn','next_turn','reply_completed','form_opened'] as const;
export type AnalyticsEvent=typeof analyticsEvents[number];
export type AnalyticsSource='sandbox'|'preview';
export type AnalyticsInput={source:AnalyticsSource;event:AnalyticsEvent};
export function validateAnalytics(value:unknown):AnalyticsInput|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const v=value as Record<string,unknown>;
 if(Object.keys(v).length!==2||!Object.hasOwn(v,'source')||!Object.hasOwn(v,'event'))return null;
 if(v.source!=='sandbox'&&v.source!=='preview')return null;
 if(!analyticsEvents.some(e=>e===v.event))return null;
 return {source:v.source,event:v.event as AnalyticsEvent};
}
export type AnalyticsRow={day:string;source:AnalyticsSource;event:AnalyticsEvent|'test_enquiry';count:number};
export function aggregate(rows:AnalyticsRow[],source:AnalyticsSource){
 const counts={conversations:0,turns:0,replies:0,forms:0,enquiries:0};
 for(const r of rows){if(r.source!==source)continue;const n=r.count;if(r.event==='first_turn'){counts.conversations+=n;counts.turns+=n;}else if(r.event==='next_turn')counts.turns+=n;else if(r.event==='reply_completed')counts.replies+=n;else if(r.event==='form_opened')counts.forms+=n;else if(r.event==='test_enquiry')counts.enquiries+=n;}
 return counts;
}
