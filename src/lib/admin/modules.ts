export const searchActions=["search-pages.write","search-pages.bulk","search-keywords.write","search-keywords.import","search-technical.inspect","search-international.write","search-indexing.retry","search-indexing.suspend","search-redirects.write","search-settings.write"];
searchActions.push(...["search-performance.sync","search-performance.import","search-performance.connections","search-backlinks.write","search-backlinks.bulk","search-backlinks.import","search-backlinks.export","search-competitors.write"]);
export const modules = [
 ['doctor-expertise','Specialties & Clinical Expertise','Doctors','◇'],
 ['hospital-agreements','Agreement Management','Hospitals','documents'],
 ['hospital-documents','Confidential Documents','Hospitals','security'],
 ['search-performance','Search Performance','Search & SEO','analytics'],
 ['search-backlinks','Backlinks & Outreach','Search & SEO','analytics'],
 ['search-competitors','Competitor Intelligence','Search & SEO','analytics'],
 ['search-overview','Strategy Overview','Search & SEO','analytics'],
 ['search-pages','Page SEO Manager','Search & SEO','analytics'],
 ['search-keywords','Keywords & Opportunities','Search & SEO','analytics'],
 ['search-technical','Technical SEO','Search & SEO','analytics'],
 ['search-content','Content Intelligence','Search & SEO','analytics'],
 ['search-international','International SEO','Search & SEO','analytics'],
 ['search-indexing','Search Indexing','Search & SEO','analytics'],
 ['search-schema','Structured Data','Search & SEO','analytics'],
 ['search-redirects','Redirect Management','Search & SEO','analytics'],
 ['search-settings','Settings','Search & SEO','analytics'],
 ['clinical-editorial','Clinical Editorial','Content','cms'],
 ['translations','Translations','Content','cms'],
 ['patient-cases','Patient coordination cases','Patient & business operations','patients'],
 ['leads-overview','Overview','Leads','overview'],
 ['leads-all','All Leads','Leads','lead-directory'],
 ['leads-patients','Patients','Leads','lead-directory'],
 ['leads-hospitals','Hospitals','Leads','lead-directory'],
 ['leads-referrals','Referral Partners','Leads','lead-directory'],
 ['leads-concierge','Concierge Services','Leads','lead-directory'],
 ['leads-others','Others','Leads','lead-directory'],
 ['leads-new','New & Unassigned','Leads','lead-intake'],
 ['leads-mine','My Leads','Leads','lead-mine'],
 ['leads-followups','Follow-ups','Leads','follow-up-centre'],
 ['leads-pipeline','Pipeline','Leads','pipeline'],
 ['leads-closed','Closed & Archived','Leads','lead-archive'],
 ['leads-assignments','Assignments','Leads','assignments'],
 ['leads-reports','Reports','Leads','analytics'],
 ['leads-retention','Retention Policy','Leads','retention'],
 ['leads-activity','Activity & Audit','Leads','audit'],
 ['leads-settings','Settings','Leads','settings'],
 ['leads','Lead directory','Patient & business operations','leads'],
 ['dashboard','Overview','Workspace','◈'],['directory-business','Business & referral contacts','Communications','▣'],['amity-control','Provider & quota controls','AMITY AI','◇'],['amity-personality','AI Personality','AMITY AI','◇'],['amity-sandbox','AI Sandbox','AMITY AI','◇'],['amity-knowledge','Medical Knowledge','AMITY AI','◇'],['amity-languages','Languages','AMITY AI','◇'],['amity-engagement','Patient Engagement','AMITY AI','◇'],['amity-leads','Enquiry Management','AMITY AI','◇'],['amity-analytics','Conversation Analytics','AMITY AI','◇'],['amity-conversion','Lead Conversion Analytics','AMITY AI','◇'],['amity-performance','AI Performance Analytics','AMITY AI','◇'],['amity-enterprise','Enterprise Intelligence','AMITY AI','◇'],['amity-safety','Safety & Privacy','AMITY AI','◇'],['cms','Website CMS','Content','▤'],['treatments','Treatments','Content','✚'],['hospital-partnerships','Partnership Management','Hospitals','◇'],['hospital-outreach','Hospital Outreach','Hospitals','◎'],['hospitals','Hospital Register','Hospitals','▥'],['hospital-credentials','Accreditations & Licences','Hospitals','▤'],['hospital-commercial','Commercial Information','Hospitals','◇'],['doctors','Doctor master','Doctors','♙'],['doctor-credentials','Doctor credentials','Doctors','▤'],['doctor-affiliations','Hospital affiliations','Doctors','▥'],['doctor-schedules','Consultation schedules','Doctors','◷'],['doctor-commercial','Doctor commercial','Doctors','◇'],['treatment-pricing','Treatment pricing','Pricing & packages','₹'],['packages','Service packages','Pricing & packages','◇'],['media','Media register','Content','▧'],['seo','SEO register','Content','◎'],['enquiries','Enquiries (test)','Operations','✉'],['cases','Cases (test)','Operations','▣'],['referrals','Referrals (test)','Operations','↗'],['portal-accounts','Test portal accounts','Access control','▣'],['users','Users','Access control','♙'],['roles','Roles & permissions','Access control','⊞'],['audit','Audit log','Governance','≡'],['settings','Settings register','Governance','⚙']
] as const;
export const writable = modules.map(m=>m[0]).filter(m=>!m.startsWith('search-')&&m!=='dashboard'&&m!=='audit');
export const permissions = [...modules.filter(m=>!['patient-cases','leads','leads-overview','leads-all','leads-patients','leads-hospitals','leads-referrals','leads-concierge','leads-others','leads-new','leads-mine','leads-followups','leads-pipeline','leads-closed','leads-assignments','leads-reports','leads-retention','leads-activity','leads-settings','amity-control','amity-personality','amity-sandbox','amity-knowledge','amity-languages','amity-engagement','amity-leads','amity-analytics','amity-conversion','amity-enterprise','amity-performance','amity-safety'].includes(m[0])).flatMap(m=> writable.some(x=>x===m[0])?[`${m[0]}.read`,`${m[0]}.write`]:[`${m[0]}.read`]),
 'leads.view_all','leads.view_assigned','leads.assign','leads.reassign','leads.update','leads.followups','leads.notes','leads.convert','leads.export','leads.reports','leads.audit','leads.settings',
 'cases.view_all','cases.view_assigned','cases.assign','cases.update',
 'retention.publish','cms.publish','hospitals.verify','hospitals.publish','hospital-credentials.verify','doctors.verify','doctors.publish','doctor-credentials.verify','doctor-affiliations.verify'];
export const ownAccess='account.view_own_access';
permissions.push(ownAccess,...searchActions);
permissions.push(...['assign','review','approve','publish','withdraw','archive'].map(op=>'clinical-editorial.'+op));
permissions.push(...['assign','review','approve','publish','withdraw','languages'].map(op=>'translations.'+op));
export const registers = ['cms','media','seo','settings'];
export const isModule = (s:string)=>modules.some(m=>m[0]===s);
