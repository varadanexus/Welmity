// Fixed release inventory, not a deployment toggle. Existing operational grants,
// page allowlists and individual media/SEO terms are not rewritten.
const excludedActions=new Set(['staff-duty','staff-limit','staff-administration','staff-access-layers','authorization-release','register-policy','security-governance']);
export function deferredAction(action:unknown){return typeof action==='string'&&(excludedActions.has(action)||action.startsWith('campaign-'));}
export function deferredGrant(id:string){return /^(staff_duty\.|staff_admin\.|staff_sessions\.|staff_profile\.|campaign_ops\.|security_governance\.|org_)/.test(id);}