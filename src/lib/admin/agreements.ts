export const fileCategories=['Agreement','MoU','NDA','Commercial agreement','Accreditation evidence','Hospital licence','Legal document','Other'];
export const classifications=['Confidential','Highly restricted','Restricted','Internal','Public'];
export const agreementTypes=['Memorandum of understanding','Service agreement','Referral agreement','Confidentiality agreement','Addendum','Termination notice'];
export const relationships=['Original','Renewal','Amendment','Termination'];
agreementTypes.push('NDA','Commercial agreement','Custom agreement');
export const phases=['Draft','Under preparation','Ready for signing','Awaiting signatures','Partially signed','Executed','Active','Expired','Suspended','Terminated','Superseded','Cancelled'];
export const methods=['Manual','Electronic','External digital'];
export const consent='I confirm my identity and authority, have reviewed this exact revision and consent to sign it electronically using my typed name.';
export const transitions:Record<string,string[]>={
 Draft:['Cancelled'],'Under preparation':['Cancelled'],'Ready for signing':['Awaiting signatures','Cancelled'],
 'Awaiting signatures':['Executed','Cancelled'],'Partially signed':['Executed','Cancelled'],
 Executed:['Active','Terminated','Superseded'],Active:['Suspended','Terminated','Superseded'],Suspended:['Active','Terminated','Superseded']
};