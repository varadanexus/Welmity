export const modules = [
 ['dashboard','Overview','Workspace','◈'],['cms','Website CMS','Content','▤'],['treatments','Treatments','Content','✚'],['hospitals','Hospital master','Hospitals','▥'],['hospital-credentials','Hospital credentials','Hospitals','▤'],['hospital-commercial','Hospital commercial','Hospitals','◇'],['doctors','Doctors','Content','♙'],['packages','Service packages','Content','◇'],['media','Media register','Content','▧'],['seo','SEO register','Content','◎'],['enquiries','Enquiries (test)','Operations','✉'],['cases','Cases (test)','Operations','▣'],['referrals','Referrals (test)','Operations','↗'],['users','Users','Access control','♙'],['roles','Roles & permissions','Access control','⊞'],['audit','Audit log','Governance','≡'],['settings','Settings register','Governance','⚙']
] as const;
export const writable = modules.map(m=>m[0]).filter(m=>m!=='dashboard'&&m!=='audit');
export const permissions = [...modules.flatMap(m=> writable.some(x=>x===m[0])?[`${m[0]}.read`,`${m[0]}.write`]:[`${m[0]}.read`]),'cms.publish','hospitals.verify','hospitals.publish','hospital-credentials.verify'];
export const registers = ['cms','packages','media','seo','enquiries','cases','referrals','settings'];
export const isModule = (s:string)=>modules.some(m=>m[0]===s);
