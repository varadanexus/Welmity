// Local context decisions. Never send free text, medical terms or scope to a model.
export type NavigationTopic='treatments'|'hospitals'|'doctors'|'costs'|'travel'|'opinion'|'contact'|'services';
const allowed:readonly NavigationTopic[]=['treatments','hospitals','doctors','costs','travel','opinion','contact','services'];
export function navigationTopic(v:unknown):v is NavigationTopic{return typeof v==='string'&&(allowed as readonly string[]).includes(v);}
type Line={role:string;topic?:unknown;text:string};
export function immediateGuide(entries:ReadonlyArray<Line>):Line|undefined{
 // submit() has just appended the current visitor turn. Never jump over a topicless safety reply.
 const e=entries.at(-2);return entries.at(-1)?.role==='visitor'&&e?.role==='guide'?e:undefined;
}
export function previousNavigation(entries:ReadonlyArray<Line>):NavigationTopic|undefined{const e=immediateGuide(entries);return navigationTopic(e?.topic)?e.topic:undefined;}
type Decision={kind:'topic';topic:NavigationTopic}|{kind:'clinical'}|{kind:'clarify';text:string}|null;
const normalize=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/[?!.,]+/g,' ').replace(/\s+/g,' ').trim();
const navigationContext=(t:NavigationTopic|undefined)=>t==='treatments'||t==='hospitals'||t==='doctors'||t==='opinion';
export function followupIntent(text:string,previous:NavigationTopic|undefined):Decision{
 const q=normalize(text);if(!q||q.length>240)return null;
 // Negation is handled before intent; never interpret a declined callback as consent.
 if(/\b(?:no thanks|no thank you|not interested|do not contact|don't contact|don't call|do not call|no callback|no calls|not ready)\b/.test(q))return null;
 // Conservative safety route for prognosis and individualized treatment follow-ups, even without a condition name.
 if(/\b(?:how long (?:will|can) (?:i|he|she|they|my \w+) (?:live|survive)|(?:will|can) (?:i|he|she|they) (?:recover|survive|be cured|be okay)|(?:what are|what is) (?:his|her|my|their|the) (?:chances|life expectancy|survival rate)|(?:is|would) (?:it|that|this) (?:curable|fatal|safe for (?:me|him|her|them))|(?:should|can) (?:i|he|she|they|we) (?:stop|start|change|increase|decrease) (?:it|that|this|the treatment|the medicine))\b/.test(q))return {kind:'clinical'};
 if(navigationContext(previous)&&/^(?:is (?:it|that) (?:dangerous|serious|safe)|(?:will|would) (?:it|that) work|what (?:should|can) (?:he|she|they|i) do|which (?:one|option) is medically best)(?: please)?$/.test(q))return {kind:'clinical'};
 // Explicit requests for help are independent of prior context. Only route, never submit a form automatically.
 if(/^(?:(?:please|yes) )?(?:(?:can|could) (?:you|someone) )?(?:call me back|call me|contact me|request a callback|request assistance|speak to (?:a |your )?(?:human|representative|coordinator)|talk to (?:a |your )?(?:human|representative|coordinator))(?: please)?$/.test(q))return {kind:'topic',topic:'contact'};
 // Explicit business-navigation phrasing, not free-form medical inference.
 if(/^(?:please )?(?:how (?:can|do|does) (?:i|we|welmity) (?:get started|begin|help|assist)(?: with (?:medical travel|care planning|international patients|treatment planning))?|what (?:services|assistance) (?:do|does) (?:you|welmity) (?:offer|provide))(?: please)?$/.test(q))return {kind:'topic',topic:'services'};
 if(/^(?:please )?(?:i (?:would like|want|need) (?:a callback|to speak to a coordinator)|can (?:i|we) request (?:a callback|assistance)|how (?:can|do) (?:i|we) contact (?:you|welmity))(?: please)?$/.test(q))return {kind:'topic',topic:'contact'};
 if(previous&&/^(?:can (?:you|we) explain (?:that|this) again|could you explain (?:that|this) again|more about (?:that|this))(?: please)?$/.test(q))return {kind:'topic',topic:previous};
 // Clear, short referential requests. Other utterances continue through the existing classifier.
 if(previous){
  if(/^(?:(?:and|also) )?(?:how much (?:will|would|does) (?:it|that|this) cost|how much|what about (?:the )?(?:cost|costs|price|budget|charges)|what is the estimate|can i get an estimate)(?: please)?$/.test(q))return {kind:'topic',topic:'costs'};
  if(/^(?:(?:and|also) )?(?:what about (?:the )?(?:visa|travel|flight|accommodation)|how (?:do|can) (?:i|we) (?:travel|get there)|do (?:i|we) need a visa)(?: please)?$/.test(q))return {kind:'topic',topic:'travel'};
  if(/^(?:can (?:i|we) get (?:a )?second opinion|what about (?:a )?second opinion|how (?:do|can) (?:i|we) get (?:a )?second opinion)(?: please)?$/.test(q))return {kind:'topic',topic:'opinion'};
  if(/^(?:yes|yes please|sure|okay|ok|please do|go ahead)$/.test(q)&&navigationContext(previous))return {kind:'clarify',text:'Of course. Would you like to explore hospital or specialist profiles, plan an estimate, or request help from a WELMITY coordinator? Tell me which you prefer.'};
 }
 if(!previous&&/^(?:what about that|and then|what next|how much|more options|same city|same specialty)$/.test(q))return {kind:'clarify',text:'What would you like to explore? I can help with hospitals, specialists, cost planning or medical travel.'};
 return null;
}
// Only enum values cross the category-only AI boundary. No prior guide or visitor text is included.
export function categoryTransition(current:unknown,previous:unknown):string{
 if(!navigationTopic(current)||!navigationTopic(previous))return '';
 return previous===current?' This is a follow-up on the same approved navigation topic. Avoid repeating an introduction.':' The previous navigation category was '+previous+'. Transition naturally to the current category, '+current+', without adding information about the previous category.';
}
