export const clinicalPages:Record<string,string>={
 'doctor-credentials':'Qualifications & Registrations','doctor-expertise':'Specialties & Clinical Expertise',
 'doctor-affiliations':'Hospital Affiliations','doctor-schedules':'Consultation & Availability'
};
export const qualifications=['Medical registration','Degree','Postgraduate qualification','Super-specialty qualification','Fellowship','Certification','Professional membership','Other credential'];
export const appointments=['Full-time','Part-time','Visiting consultant','Honorary','Contractual','Other'];
export const weekdays=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
export const modes=['In person','Video','Medical second opinion','Telephone','Other'];
export const clinicalFields:Record<string,Record<string,string>>={
 'doctor-credentials':{category:'Credential type',qualification:'Qualification / licence',institution:'Institution',country:'Country',issuer:'Council / awarding authority',jurisdiction:'Jurisdiction',reference:'Registration / award number',specialization:'Specialization',year:'Completion year',issued:'Issue date',valid_from:'Valid from',expires_on:'Valid through',renewal:'Renewal due',warning:'Warning lead (days)'},
 'doctor-expertise':{primary:'Primary specialty',additional:'Additional specialties',subspecialties:'Subspecialties',interests:'Clinical interests',clinical_expertise:'Clinical expertise',procedures:'Procedures',treatments:'Treatment expertise',clinical_services:'Clinical services',experience_years:'Total professional years',specialty_years:'Primary specialty years',description:'Professional biography',languages:'Languages',international:'International experience',services:'International services'},
 'doctor-affiliations':{site:'Hospital / branch',department:'Department',designation:'Designation',type:'Appointment type',starts_on:'Effective from',expires_on:'Expires',principal:'Primary affiliation'},
 'doctor-schedules':{affiliation:'Confirmed appointment',mode:'Consultation mode',day:'Weekly recurrence',start_time:'Local start',end_time:'Local end',duration_minutes:'Minutes per consultation',zone:'IANA time zone',starts_on:'Effective from',expires_on:'Effective through',notes:'Notes / temporary change'}
};
export const experience={institution:'Institution',role:'Appointment',specialty:'Specialty',from:'From',until:'Through'};
export const exception={type:'Exception',from:'From',until:'Through',start:'Replacement start',end:'Replacement end'};
export const exceptionTypes=['Holiday','Leave','Unavailable','Replacement window'];
export const operations:Record<string,Record<string,string>>={
 'doctor-credentials':{save:'Save pending credential',verify:'Verify credential',reject:'Reject',correction:'Request correction',suspend:'Suspend',archive:'Archive',restore:'Restore for review',identity:'Confirm genuine identity & complete registration',professional:'Approve professional review',return:'Request professional correction'},
 'doctor-expertise':{save:'Save declared claims',verify:'Verify current claims',correction:'Request correction'},
 'doctor-affiliations':{save:'Save proposal / amendment',submit:'Request confirmation','hospital-side':'Record hospital evidence','doctor-side':'Record doctor evidence',verify:'Confirm bilateral evidence',override:'EMS override',reject:'Reject',dispute:'Dispute',suspend:'Suspend',restore:'Reinstate for fresh confirmation',terminate:'End affiliation'},
 'doctor-schedules':{save:'Save configuration',activate:'Activate configuration',suspend:'Suspend',archive:'Archive',restore:'Restore as draft'}
};
export const right=(action:string,existing:boolean)=>action==='save'?existing?'edit':'create':action==='correction'?'verify':action==='return'?'professional':action==='dispute'?'reject':action==='submit'?'edit':action;