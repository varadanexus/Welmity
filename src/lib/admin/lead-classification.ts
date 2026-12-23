// Use the immutable intake as the fallback; an explicit Others choice is permanent.
export const business=`case when e.source='manual' then to_jsonb(e)#>>'{manual_details,group}'
 when e.website_details->>'service'='partner' then case
 when e.website_details#>>'{preferences,department,0}' in ('hospitals','doctors','diagnostics','wellness') then 'hospitals'
 when e.website_details#>>'{preferences,department,0}' in ('referrals','international','insurance','corporate') then 'referrals'
 when e.website_details#>>'{preferences,department,0}' in ('vendors','travel') then 'concierge' else 'others' end
 when e.website_details->>'service' in ('stay','travel','prepare') or e.website_details#>>'{preferences,department,0}'='travel' then 'concierge'
 when e.website_details->>'service' in ('records','hospital','india','packages','faq','consult','recovery','journey','guidance','opinion','cost','compare','plan','services','guide','speciality','about') or e.website_details#>>'{preferences,department,0}' in ('appointments','care','secondopinion') or c.id is not null then 'patients'
 else 'others' end`;
export function classified(op:string,caseId='c.id'){
 return `case when ${op}->>'business'='review' then 'others' else coalesce(${op}->>'business',${business.replaceAll('c.id',caseId)}) end`;
}
