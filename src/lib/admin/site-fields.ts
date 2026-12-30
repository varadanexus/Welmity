export const siteFields={
 general:['slug','name','branch_name','group_name','hospital_type','country','state','city','address','postal_code','jurisdiction','zone','currency','website','description','logo_ref','photo_refs'],
 clinical:['department','specialty','subspecialties','centre_of_excellence','services','treatments','emergency','critical_care','department_contact'],
 capacity:['beds','icu_beds','critical_care_beds','operation_theatres','rooms','diagnostics','equipment','technology','emergency_facilities','ambulance','pharmacy','supporting_facilities','accessibility','facilities','as_of','source'],
 international:['international_department','coordinators','languages','interpreters','visa_invitations','airport_assistance','transportation','accommodation','international_payments','dietary_support','accessibility_support','other_services'],
} as const;
export const intake=['slug','name','city','country','state','branch_name','hospital_type','address','zone','description'];
export const provenance=['unknown','genuine','synthetic','qa','duplicate_candidate','historical'];
export const optionalRules=['specialties','beds','department','website','operator'];
export const numericFields=['beds','icu_beds','critical_care_beds','operation_theatres','rooms'];
export const filterOptions:Record<string,string[]>={registration:['draft','submitted','registered','suspended','unknown','withdrawn','rejected'],verification:['verified','pending','held'],partnership:['active','pending','none','ended','suspended','unknown'],portal:['disabled','enabled','suspended','revoked'],listing:['unreleased','approved','withdrawn','suspended'],onboarding:['draft','submitted','under_review','approved','suspended','incomplete'],credential:['pending','confirmed','expired','due','rejected','archived','suspended'],provenance,sort:['name','recent','city','country','oldest']};
export const readOps=['summary','coverage','activity','renewals','list','detail','children','labels','history','lookup','preview','candidates','export','distribution'];
