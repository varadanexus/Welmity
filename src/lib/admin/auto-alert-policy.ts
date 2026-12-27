import {productionTotp} from './security-environment';
import {policySimulationEnabled,simulatePolicy,type AlertPolicy,type Candidate,type Attempt,type Decision} from './alert-policy';
export type AutoMode='off'|'observe'|'live';
export type AutoSettings={mode:AutoMode;version:number;policyVersion:number;startedAt:string|null};
export const defaultAutoSettings:AutoSettings={mode:'off',version:0,policyVersion:0,startedAt:null};
export function autoAlertsEnabled(e:Record<string,string|undefined>){return policySimulationEnabled(e)&&(e.WELMITY_ADMIN_AUTO_ALERTS_ENABLED??(productionTotp(e)?'true':'false'))==='true';}
export function autoEmailEnabled(e:Record<string,string|undefined>){return autoAlertsEnabled(e)&&e.WELMITY_ADMIN_AUTO_ALERTS_ENABLED==='true'&&e.WELMITY_ADMIN_AUTO_ALERTS_EMAIL_ENABLED==='true'&&e.WELMITY_ADMIN_SECURITY_NOTICES_ENABLED==='true'&&e.WELMITY_EMAIL_ENABLED==='true';}
export function parseAutoSettings(v:unknown):{mode:AutoMode;version:number;policyVersion:number}|null{
 if(!v||typeof v!=='object'||Array.isArray(v))return null;
 const {mode,version,policyVersion}=v as Record<string,unknown>;
 if((mode!=='off'&&mode!=='observe'&&mode!=='live')||typeof version!=='number'||!Number.isSafeInteger(version)||version<0||version>=2147483647||typeof policyVersion!=='number'||!Number.isSafeInteger(policyVersion)||policyVersion<0||policyVersion>=2147483647)return null;
 return {mode,version,policyVersion};
}
export type AutoDecision=Decision|'policy_changed'|'before_opt_in'|'live_disabled'|'claimed';
export function evaluateAutoEvent(settings:AutoSettings,policy:AlertPolicy,event:Candidate,attempts:Attempt[],now:number,liveAvailable:boolean):AutoDecision{
 if(settings.mode==='off'||!policy.enabled)return 'suspended';
 if(settings.policyVersion!==policy.version)return 'policy_changed';
 const t=Date.parse(event.created_at),start=Date.parse(settings.startedAt??'');
 if(!Number.isFinite(start)||!Number.isFinite(t)||t<start)return 'before_opt_in';
 if(settings.mode==='live'&&!liveAvailable)return 'live_disabled';
 return simulatePolicy(policy,[event],attempts,now).rows[0].decision;
}
