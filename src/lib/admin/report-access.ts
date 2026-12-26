// Explicit report projections, never provider controls or raw event access.
import {allowedPage} from './page-policy';
export const reportPages=['amity-analytics','amity-conversion','amity-engagement','amity-personality','amity-knowledge','amity-languages','amity-performance'] as const;
export const reportGrants=reportPages.map(p=>p+'.read');
export function canReadReport(a:{is_owner:boolean;qa_account?:boolean;must_change_password:boolean;permissions:string[]},page:string){
 return !a.qa_account&&!a.must_change_password&&allowedPage(a,'amity-ai/'+page)&&reportPages.some(p=>p===page)&&(a.is_owner||a.permissions.includes(page+'.read'));
}
