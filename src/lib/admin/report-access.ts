// Explicit report projections, never provider controls or raw event access.
export const reportPages=['amity-analytics','amity-conversion'] as const;
export const reportGrants=reportPages.map(p=>p+'.read');
export function canReadReport(a:{is_owner:boolean;qa_account?:boolean;must_change_password:boolean;permissions:string[]},page:string){
 return !a.qa_account&&!a.must_change_password&&reportPages.some(p=>p===page)&&(a.is_owner||a.permissions.includes(page+'.read'));
}
