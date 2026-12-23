export const modules = [
 ['patient-cases','Patient coordination cases','Patient & business operations','patients'],
 ['leads-overview','Overview','Leads','leads'],
 ['leads-all','All Leads','Leads','leads'],
 ['leads-new','New & Unassigned','Leads','leads'],
 ['leads-mine','My Leads','Leads','leads'],
 ['leads-followups','Follow-ups','Leads','leads'],
 ['leads-pipeline','Pipeline','Leads','leads'],
 ['leads-closed','Closed & Archived','Leads','leads'],
 ['leads-assignments','Assignments','Leads','leads'],
 ['leads-reports','Reports','Leads','leads'],
 ['leads-retention','Retention Policy','Leads','leads'],
 ['leads-activity','Activity & Audit','Leads','leads'],
 ['leads-settings','Settings','Leads','leads'],
 ['leads','Lead directory','Patient & business operations','leads'],
 ['dashboard','Overview','Workspace','◈'],['directory-business','Business & referral contacts','Communications','▣'],['amity-control','Provider & quota controls','AMITY AI','◇'],['amity-personality','AI Personality','AMITY AI','◇'],['amity-sandbox','AI Sandbox','AMITY AI','◇'],['amity-knowledge','Medical Knowledge','AMITY AI','◇'],['amity-languages','Languages','AMITY AI','◇'],['amity-engagement','Patient Engagement','AMITY AI','◇'],['amity-leads','Enquiry Management','AMITY AI','◇'],['amity-analytics','Conversation Analytics','AMITY AI','◇'],['amity-conversion','Lead Conversion Analytics','AMITY AI','◇'],['amity-performance','AI Performance Analytics','AMITY AI','◇'],['amity-enterprise','Enterprise Intelligence','AMITY AI','◇'],['amity-safety','Safety & Privacy','AMITY AI','◇'],['cms','Website CMS','Content','▤'],['treatments','Treatments','Content','✚'],['hospitals','Hospital master','Hospitals','▥'],['hospital-credentials','Hospital credentials','Hospitals','▤'],['hospital-commercial','Hospital commercial','Hospitals','◇'],['doctors','Doctor master','Doctors','♙'],['doctor-credentials','Doctor credentials','Doctors','▤'],['doctor-affiliations','Hospital affiliations','Doctors','▥'],['doctor-schedules','Consultation schedules','Doctors','◷'],['doctor-commercial','Doctor commercial','Doctors','◇'],['treatment-pricing','Treatment pricing','Pricing & packages','₹'],['packages','Service packages','Pricing & packages','◇'],['media','Media register','Content','▧'],['seo','SEO register','Content','◎'],['enquiries','Enquiries (test)','Operations','✉'],['cases','Cases (test)','Operations','▣'],['referrals','Referrals (test)','Operations','↗'],['portal-accounts','Test portal accounts','Access control','▣'],['users','Users','Access control','♙'],['roles','Roles & permissions','Access control','⊞'],['audit','Audit log','Governance','≡'],['settings','Settings register','Governance','⚙']
] as const;
export const writable = modules.map(m=>m[0]).filter(m=>m!=='dashboard'&&m!=='audit');
export const permissions = [...modules.filter(m=>!['patient-cases','leads','leads-overview','leads-all','leads-new','leads-mine','leads-followups','leads-pipeline','leads-closed','leads-assignments','leads-reports','leads-retention','leads-activity','leads-settings','amity-control','amity-personality','amity-sandbox','amity-knowledge','amity-languages','amity-engagement','amity-leads','amity-analytics','amity-conversion','amity-enterprise','amity-performance','amity-safety'].includes(m[0])).flatMap(m=> writable.some(x=>x===m[0])?[`${m[0]}.read`,`${m[0]}.write`]:[`${m[0]}.read`]),
 'leads.view_all','leads.view_assigned','leads.assign','leads.reassign','leads.update','leads.followups','leads.notes','leads.convert','leads.export','leads.reports','leads.audit','leads.settings',
 'cases.view_all','cases.view_assigned','cases.assign','cases.update',
 'retention.publish','cms.publish','hospitals.verify','hospitals.publish','hospital-credentials.verify','doctors.verify','doctors.publish','doctor-credentials.verify','doctor-affiliations.verify'];
export const registers = ['cms','media','seo','settings'];
export const isModule = (s:string)=>modules.some(m=>m[0]===s);
