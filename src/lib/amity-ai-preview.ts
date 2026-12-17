// Local-only AI preview; no visitor text or patient data is accepted here.
export const MODEL='@cf/google/gemma-4-26b-a4b-it';
export const LIMIT=30;
const approvedTopics=['treatments','hospitals','doctors','costs','travel','opinion','contact','services'] as const;
export type PreviewTopic=typeof approvedTopics[number];
export function previewTopic(v:unknown):v is PreviewTopic{return typeof v==='string'&&(approvedTopics as readonly string[]).includes(v);}
export function parseInput(value:unknown):{topic:PreviewTopic;previous?:PreviewTopic}|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const v=value as Record<string,unknown>;
 if(Object.keys(v).some(k=>k!=='topic'&&k!=='previous')||!previewTopic(v.topic)||(v.previous!==undefined&&!previewTopic(v.previous)))return null;
 return {topic:v.topic,...(previewTopic(v.previous)?{previous:v.previous}:{})};
}
export function localRequest(request:Request):boolean{
 const host=request.headers.get('host');const origin=request.headers.get('origin');
 if(!host||!/^(localhost|127\.0\.0\.1):[0-9]{1,5}$/.test(host)||origin!==`http://${host}`||request.headers.has('forwarded'))return false;
 const forwardedHost=request.headers.get('x-forwarded-host');
 const forwardedProto=request.headers.get('x-forwarded-proto');
 const forwardedFor=request.headers.get('x-forwarded-for');
 return (forwardedHost===null||forwardedHost===host)&&(forwardedProto===null||forwardedProto==='http')&&(forwardedFor===null||['127.0.0.1','::1','::ffff:127.0.0.1'].includes(forwardedFor));
}
// Bound attempts per running process; this is not a global billing cap.
export function createBudget(limit=LIMIT){let day='',used=0;return (now=new Date())=>{const key=now.toISOString().slice(0,10);if(day!==key){day=key;used=0;}if(used>=limit)return false;used++;return true;};}
export function cleanDraft(value:unknown):string|null{
 if(typeof value!=='string')return null;const s=value.trim();
 // Defense in depth, not a guarantee of clinical correctness.
 if(!s||s.length>500||/[<>`@]|https?:|www\.|\d|\b(guarantee\w*|cure\w*|prescri\w*|dosage|dose|diagnos\w*|medication\w*|emergency|symptom\w*|book now)\b/i.test(s))return null;
 return s.replace(/\s+/g,' ');
}
