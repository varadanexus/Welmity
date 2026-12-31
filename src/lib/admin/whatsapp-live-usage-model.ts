export const countKeys=['total','template','otp','freeform','reserved','accepted','failed','uncertain','provider_linked','delivered_read'] as const;
export type Counts=Record<typeof countKeys[number],number>;
export type UsageDay=Counts&{date:string};
export type Period='7'|'30'|'month';
export type UsageSnapshot={
 ok:true;today:string;asOf:string;dailyLimit:number;recipientDailyLimit:number;dailyLimitEnabled:boolean;recipientLimitEnabled:boolean;outboundEnabled:boolean;realContactsEnabled:boolean;days:UsageDay[];
};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const dayDate=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&
 Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const natural=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
export function shiftDay(day:string,n:number){return new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);}
function validDay(v:unknown):v is UsageDay{
 if(!record(v)||!dayDate(v.date)||!countKeys.every(k=>natural(v[k])))return false;
 const d=v as unknown as UsageDay;
 return d.otp<=d.template&&d.template+d.freeform===d.total&&d.reserved+d.accepted+d.failed+d.uncertain===d.total&&
 d.provider_linked<=d.total&&d.delivered_read<=d.provider_linked;
}
export function validUsage(v:unknown):v is UsageSnapshot{
 if(!record(v)||v.ok!==true||!dayDate(v.today)||typeof v.asOf!=='string'||!Number.isFinite(Date.parse(v.asOf))||
 !natural(v.dailyLimit)||v.dailyLimit<1||v.dailyLimit>100000||!natural(v.recipientDailyLimit)||v.recipientDailyLimit<1||v.recipientDailyLimit>10000||
 typeof v.dailyLimitEnabled!=='boolean'||typeof v.recipientLimitEnabled!=='boolean'||
 (v.dailyLimitEnabled&&v.recipientLimitEnabled&&v.recipientDailyLimit>v.dailyLimit)||typeof v.outboundEnabled!=='boolean'||typeof v.realContactsEnabled!=='boolean'||
 !Array.isArray(v.days)||v.days.length!==31||!v.days.every(validDay))return false;
 const snapshot=v as unknown as UsageSnapshot;
 return snapshot.days.every((d,i)=>d.date===shiftDay(snapshot.today,i-30));
}
export function usageFromRows(rows:unknown[]):UsageSnapshot{
 if(rows.length!==31||!record(rows[0]))throw Error('Usage ledger unavailable.');
 const first=rows[0];
 // Return only aggregate fields; never pass raw DB objects to clients.
 const result={
  ok:true,today:first.today,asOf:first.as_of instanceof Date?first.as_of.toISOString():first.as_of,
  dailyLimit:first.daily_limit,recipientDailyLimit:first.recipient_daily_limit,outboundEnabled:first.outbound_enabled,
  realContactsEnabled:first.real_contacts_enabled,dailyLimitEnabled:first.daily_limit_enabled,recipientLimitEnabled:first.recipient_limit_enabled,
  days:rows.map(r=>{
   if(!record(r)||r.today!==first.today||r.daily_limit!==first.daily_limit||r.recipient_daily_limit!==first.recipient_daily_limit||
     r.outbound_enabled!==first.outbound_enabled||r.real_contacts_enabled!==first.real_contacts_enabled||r.daily_limit_enabled!==first.daily_limit_enabled||r.recipient_limit_enabled!==first.recipient_limit_enabled)throw Error('Inconsistent usage snapshot.');
   return {date:r.date,...Object.fromEntries(countKeys.map(k=>[k,r[k]]))};
  })
 };
 if(!validUsage(result))throw Error('Invalid usage snapshot.');
 return result;
}
export function usagePeriod(data:UsageSnapshot,period:Period){
 const start=period==='month'?data.today.slice(0,7)+'-01':shiftDay(data.today,period==='7'?-6:-29);
 const days=data.days.filter(d=>d.date>=start);
 const counts=Object.fromEntries(countKeys.map(k=>[k,days.reduce((n,d)=>n+d[k],0)])) as Counts;
 return {start,days,counts};
}
// Explicit scenario rates in INR, one ten-thousandth rupee units. No defaults or stored tariffs.
export function parseScenarioRate(v:string):number|null{
 const s=v.trim();
 if(!/^\d{1,4}(?:\.\d{1,4})?$/.test(s))return null;
 const [whole,frac='']=s.split('.');
 const units=Number(whole)*10000+Number(frac.padEnd(4,'0'));
 return units<=1000*10000?units:null;
}
export function scenarioCost(counts:Counts,templateRate:string,freeformRate:string):number|null{
 const a=parseScenarioRate(templateRate),b=parseScenarioRate(freeformRate);
 if(a===null||b===null)return null;
 const units=counts.template*a+counts.freeform*b;
 return Number.isSafeInteger(units)?units/10000:null;
}
