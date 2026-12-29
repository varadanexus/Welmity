// Local navigation only. No clinical details, contact information or lead payloads are transmitted.
import type {Engagement} from './amity-engagement';
type ChatLine={role:string;text:string;topic?:string};
const norm=(s:string)=>s.toLowerCase().replace(/[’']/g,"'");
export function declinedContact(text:string){return /عدم الاتصال بي|لا تتصل|لا اريد التواصل|لا أريد التواصل|ne me contactez pas|pas d.appel|যোগাযোগ করবেন না|ফোন করবেন না|не звоните|не связывайтесь|no me llam|no me contact|não me contacte|não me ligue|não entre em contato|usinipigie|usiwasiliane|संपर्क न करें|कॉल न करें|رابطہ نہ کریں|فون نہ کریں/iu.test(text.normalize('NFKC'))||/\b(?:not interested|just browsing|no thanks|no thank you|don't contact|do not contact|don't want to contact|not ready|no calls|no contact|no need to contact)\b/i.test(norm(text));}
export function clinicalNavigation(text:string){
 const family=/\b(?:my|our)\s+(?:mother|father|mom|mum|dad|parent|wife|husband|partner|child|son|daughter|sister|brother|family member)\b/i.test(text);
 const intro=family?'I’m sorry your loved one is going through this.':'I understand why you’d want some clarity about the next steps.';
 return `${intro} A qualified treating clinician needs to assess the individual case and explain the treatment plan. I can help you prepare for a specialist review or second opinion, including questions about the proposed plan, alternatives, expected costs and follow-up. If you’d like help navigating those steps, you can explore WELMITY’s contact and assistance options below. Please avoid sharing medical records or identifying details here.`;
}
export function contactInvitation(entries:ReadonlyArray<ChatLine>,index:number,engagement?:Engagement):string|null{
 const e=entries[index],u=entries[index-1];
 if(!e||e.role!=='guide'||u?.role!=='visitor'||!e.topic||declinedContact(u.text))return null;
 if(!['hospitals','doctors','treatments','costs','travel','opinion','services'].includes(e.topic))return null;
 // Respect a decline for the rest of the session; direct contact links remain available.
 if(entries.slice(0,index).some(x=>x.role==='visitor'&&declinedContact(x.text)))return null;
 // No separate upsell on urgent responses or clinical navigation, whose own contact option is handled by the caller.
 if(/contact and assistance options below/.test(e.text))return engagement?.button==='contact'?'Contact WELMITY':'Explore contact & assistance';
 if(engagement?.invitation==='off')return null;
 const highIntent=/\b(?:help me|looking for|i need|we need|arrange|appointment|second opinion|quote|quotation|estimate|cost|price|budget|book|booking|coordinate|coordination|find|planning|travel)\b/i.test(u.text);
 if(!highIntent)return null;
 // At most one invitation in any four recent guide turns; no spam on every reply.
 const earlier=entries.slice(0,index).map((x,i)=>({x,i})).filter(v=>v.x.role==='guide').slice(-(engagement?.invitation==='minimal'?5:3));
 if(earlier.some(({x,i})=>!!x.topic&&['hospitals','doctors','treatments','costs','travel','opinion','services'].includes(x.topic)&&(/contact and assistance options below/.test(x.text)||/\b(?:help me|looking for|i need|we need|arrange|appointment|second opinion|quote|quotation|estimate|cost|price|budget|book|booking|coordinate|coordination|find|planning|travel)\b/i.test(entries[i-1]?.text??''))))return null;
 return engagement?.button==='contact'?'Contact WELMITY':'Explore contact & assistance';
}

// AMITY_FORM_METRICS_V1: analytics exports coexist with patient engagement.
export type ConversionSource='sandbox'|'preview';
export type FormEvent='open'|'step_two'|'cancel';
export type FormMetric={requestId:string;source:ConversionSource;event:FormEvent};
export function validateFormMetric(v:unknown):FormMetric|null {
 if(!v||typeof v!=='object'||Array.isArray(v))return null;
 const p=v as Record<string,unknown>;
 if(Object.keys(p).length!==3||!['requestId','source','event'].every(k=>Object.hasOwn(p,k)))return null;
 if(typeof p.requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(p.requestId))return null;
 if(p.source!=='sandbox'&&p.source!=='preview')return null;
 if(p.event!=='open'&&p.event!=='step_two'&&p.event!=='cancel')return null;
 return {requestId:p.requestId.toLowerCase(),source:p.source,event:p.event};
}
export type ConversionRow={day:string;source:ConversionSource;opened:number;step_two:number;submitted:number;cancelled:number;pending:number;qualified:number};
export type UnlinkedRow={source:ConversionSource;count:number};
export function conversionTotals(rows:ConversionRow[],source:ConversionSource){
 const total={opened:0,step_two:0,submitted:0,cancelled:0,pending:0,qualified:0};
 for(const r of rows)if(r.source===source)for(const k of Object.keys(total) as (keyof typeof total)[])total[k]+=r[k];
 return {...total,completion:total.opened?total.submitted/total.opened*100:null};
}
