// G10.2: recommendations only. Never a disposal authorization.
export const retentionKinds=['archived','recycled','historical'] as const;
export type RetentionKind=typeof retentionKinds[number];
export type Periods=Record<RetentionKind,number|null>;
export type Rule={scope:'global'|'department'|'document';id:string;periods:Periods};
export type Hold={id:string;reason:string;placedAt:string;placedBy:string};
export type RetentionState={rules:Rule[];holds:Hold[]};
export type Change={type:'rule-set';rule:Rule}|{type:'rule-remove';scope:Rule['scope'];id:string}|{type:'hold-place'|'hold-release';id:string};
export type RetentionRow={id:string;name:string;folder_id:string;subfolder_name:string|null;status:string;inactive_at:string|Date|null;historical_count:number;oldest_historical:string|Date|null;unresolved_count:number};
export const retentionEmpty:Periods={archived:null,recycled:null,historical:null};
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:string)=>Object.keys(v).sort().join(',')===keys;
export const retentionUUID=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
export const retentionRevision=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<2147483647;
export const retentionReason=(v:unknown):v is string=>typeof v==='string'&&v===v.trim()&&v.length>=10&&v.length<=250&&!/[\u0000-\u001f\u007f]/.test(v);
const validDate=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function scopeValid(scope:unknown,id:unknown,departments:readonly string[]):boolean{return scope==='global'?id==='global':scope==='department'?typeof id==='string'&&departments.includes(id):scope==='document'&&retentionUUID(id);}
function periods(v:unknown):Periods|null{if(!obj(v)||!exact(v,'archived,historical,recycled'))return null;for(const k of retentionKinds){const n=v[k];if(n!==null&&!(typeof n==='number'&&Number.isInteger(n)&&n>=1&&n<=36500))return null;}return {archived:v.archived as number|null,recycled:v.recycled as number|null,historical:v.historical as number|null};}
function rule(v:unknown,departments:readonly string[]):Rule|null{if(!obj(v)||!exact(v,'id,periods,scope')||!scopeValid(v.scope,v.id,departments))return null;const p=periods(v.periods);if(!p||retentionKinds.every(k=>p[k]===null))return null;return {scope:v.scope as Rule['scope'],id:v.id as string,periods:p};}
const key=(r:{scope:Rule['scope'];id:string})=>r.scope+':'+r.id;
export function retentionState(rules:unknown,holds:unknown,departments:readonly string[]):RetentionState|null{
 if(!Array.isArray(rules)||rules.length>501||!Array.isArray(holds)||holds.length>500)return null;
 const rr:Rule[]=[],hh:Hold[]=[];const keys=new Set<string>(),ids=new Set<string>();
 for(const x of rules){const r=rule(x,departments);if(!r||keys.has(key(r)))return null;keys.add(key(r));rr.push(r);}
 for(const x of holds){if(!obj(x)||!exact(x,'id,placedAt,placedBy,reason')||!retentionUUID(x.id)||!retentionUUID(x.placedBy)||!retentionReason(x.reason)||!validDate(x.placedAt)||ids.has(x.id))return null;ids.add(x.id);hh.push({id:x.id,placedBy:x.placedBy,placedAt:x.placedAt,reason:x.reason});}
 return {rules:rr,holds:hh};
}
export function retentionChange(v:unknown,departments:readonly string[]):Change|null{
 if(!obj(v))return null;
 if(v.type==='rule-set'&&exact(v,'rule,type')){const r=rule(v.rule,departments);return r?{type:v.type,rule:r}:null;}
 if(v.type==='rule-remove'&&exact(v,'id,scope,type')&&scopeValid(v.scope,v.id,departments))return {type:v.type,scope:v.scope as Rule['scope'],id:v.id as string};
 if((v.type==='hold-place'||v.type==='hold-release')&&exact(v,'id,type')&&retentionUUID(v.id))return {type:v.type,id:v.id};return null;
}
export function applyRetentionChange(s:RetentionState,c:Change,reason:string,actor:string,now:Date,departments:readonly string[]):RetentionState|null{
 if(!retentionUUID(actor)||!retentionReason(reason))return null;
 let rules=s.rules.slice(),holds=s.holds.slice();
 if(c.type==='rule-set'){rules=rules.filter(x=>key(x)!==key(c.rule));rules.push(c.rule);}
 else if(c.type==='rule-remove'){if(!rules.some(x=>key(x)===key(c)))return null;rules=rules.filter(x=>key(x)!==key(c));}
 else if(c.type==='hold-place'){if(holds.some(x=>x.id===c.id))return null;holds.push({id:c.id,reason,placedAt:now.toISOString(),placedBy:actor});}
 else{if(!holds.some(x=>x.id===c.id))return null;holds=holds.filter(x=>x.id!==c.id);}
 return retentionState(rules,holds,departments);
}
// The longest applicable configured period wins. Unset fields inherit; no period means no recommendation.
export function effectiveRetention(s:RetentionState,id:string,folder:string):Periods{
 const r={...retentionEmpty};for(const p of s.rules){if(p.scope==='global'||p.scope==='department'&&p.id===folder||p.scope==='document'&&p.id===id){for(const k of retentionKinds){const n=p.periods[k];if(n!==null)r[k]=Math.max(r[k]??0,n);}}}return r;
}
function reviewDate(base:Date|string|null,days:number|null,now:Date){if(base===null||days===null)return null;const ms=new Date(base).getTime();if(!Number.isFinite(ms)||ms>now.getTime())return null;const due=ms+days*86400000;return Number.isFinite(due)&&due<=8640000000000000?new Date(due).toISOString():null;}
export function retentionReview(s:RetentionState,row:RetentionRow,now:Date,enabled:boolean){
 const p=effectiveRetention(s,row.id,row.folder_id),hold=s.holds.find(h=>h.id===row.id)??null;
 const currentDue=row.status==='archived'||row.status==='recycled'?reviewDate(row.inactive_at,p[row.status],now):null;
 const historicalDue=row.historical_count>0?reviewDate(row.oldest_historical,p.historical,now):null;
 const blocked=!enabled||!!hold||row.unresolved_count>0||!['ready','archived','recycled'].includes(row.status);
 const classify=(d:string|null)=>blocked?'blocked':!d?'not-configured':Date.parse(d)<=now.getTime()?'review-due':Date.parse(d)<=now.getTime()+30*86400000?'due-within-30-days':'retained';
 return {periods:p,hold,currentDue,historicalDue,currentReview:classify(currentDue),historicalReview:classify(historicalDue),blocked};
}
