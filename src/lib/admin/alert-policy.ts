import {productionTotp} from './security-environment';
// Simulation only. This module cannot send or claim an email.
export const policyKinds=['device_unrecognized_login','mfa_activated','mfa_deactivated','mfa_challenge_exhausted','device_registered','device_removed','session_revoked_other','session_revoked_others','mfa_role_policy_changed','session_role_policy_changed'] as const;
export type PolicyKind=typeof policyKinds[number];
export type AlertPolicy={enabled:boolean;kinds:PolicyKind[];cooldownMinutes:number;dailyLimit:number;version:number};
export type Candidate={id:string;action:PolicyKind;created_at:string;status:string|null};
export type Attempt={action:PolicyKind;claimed_at:string};
export const defaultPolicy:AlertPolicy={enabled:false,kinds:['mfa_deactivated','mfa_challenge_exhausted','device_unrecognized_login'],cooldownMinutes:60,dailyLimit:3,version:0};
export function policySimulationEnabled(e:Record<string,string|undefined>){return productionTotp(e)&&(e.WELMITY_ADMIN_ALERT_CENTRE_ENABLED??'true')==='true'&&(e.WELMITY_ADMIN_ALERT_POLICY_ENABLED??'true')==='true'||e.NODE_ENV==='development'&&e.WELMITY_ADMIN_ORIGIN==='http://localhost:3000'&&e.WELMITY_ADMIN_MFA_ENFORCEMENT_ENABLED==='true'&&e.WELMITY_ADMIN_ALERT_CENTRE_ENABLED==='true'&&e.WELMITY_ADMIN_ALERT_POLICY_ENABLED==='true';}
export function parseAlertPolicy(v:unknown):AlertPolicy|null{
 if(!v||typeof v!=='object'||Array.isArray(v))return null;
 const p=v as Record<string,unknown>;
 const {enabled,kinds,cooldownMinutes,dailyLimit,version}=p;
 if(typeof enabled!=='boolean'||!Array.isArray(kinds)||kinds.length>policyKinds.length||!kinds.every(k=>typeof k==='string'&&(policyKinds as readonly string[]).includes(k))||new Set(kinds).size!==kinds.length||typeof cooldownMinutes!=='number'||!Number.isInteger(cooldownMinutes)||cooldownMinutes<5||cooldownMinutes>1440||typeof dailyLimit!=='number'||!Number.isInteger(dailyLimit)||dailyLimit<1||dailyLimit>3||typeof version!=='number'||!Number.isInteger(version)||version<0||version>=2147483647)return null;
 if(enabled&&kinds.length===0)return null;
 return {enabled,kinds:kinds as PolicyKind[],cooldownMinutes,dailyLimit,version};
}
const priority:Record<PolicyKind,number>={mfa_deactivated:0,mfa_challenge_exhausted:1,device_unrecognized_login:1,mfa_activated:1,device_removed:1,device_registered:2,session_revoked_other:2,session_revoked_others:2,mfa_role_policy_changed:1,session_role_policy_changed:1};
export type Decision='would_send'|'suspended'|'event_disabled'|'already_claimed'|'cooldown'|'budget'|'outside_window';
// Evaluate a hypothetical batch NOW, not a replay of historical delivery times.
// Existing claims (including unknown and cancelled) consume the shared 24h budget.
export function simulatePolicy(policy:AlertPolicy,events:Candidate[],attempts:Attempt[],now:number){
 const windowMs=24*60*60*1000;
 const recent=attempts.filter(a=>{const t=Date.parse(a.claimed_at);return Number.isFinite(t)&&t>now-windowMs&&t<=now;});
 let remaining=Math.max(0,Math.min(3,policy.dailyLimit)-recent.length);
 const latest=new Map<PolicyKind,number>();for(const a of recent)latest.set(a.action,Math.max(latest.get(a.action)??-Infinity,Date.parse(a.claimed_at)));
 const seen=new Set<string>();
 const rows=[...events].sort((a,b)=>priority[a.action]-priority[b.action]||Date.parse(b.created_at)-Date.parse(a.created_at)||a.id.localeCompare(b.id)).map(e=>{
  const t=Date.parse(e.created_at);let decision:Decision;
  if(!Number.isFinite(t)||t<=now-windowMs||t>now)decision='outside_window';
  else if(e.status!==null||seen.has(e.id))decision='already_claimed';
  else if(!policy.enabled)decision='suspended';
  else if(!policy.kinds.includes(e.action))decision='event_disabled';
  else if(now-(latest.get(e.action)??-Infinity)<policy.cooldownMinutes*60000)decision='cooldown';
  else if(remaining===0)decision='budget';
  else{decision='would_send';remaining--;latest.set(e.action,now);}
  seen.add(e.id);return {...e,decision};
 });
 return {rows,actualAttempts:recent.length,initialRemaining:Math.max(0,Math.min(3,policy.dailyLimit)-recent.length),wouldSend:rows.filter(r=>r.decision==='would_send').length,projectedRemaining:remaining};
}
