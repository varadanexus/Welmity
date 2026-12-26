export const emsAreas:Record<string,string>={
 cms:'website',media:'website',seo:'website',settings:'governance',treatments:'treatments',
 hospitals:'hospitals','hospital-commercial':'hospitals','hospital-credentials':'hospitals',
 doctors:'doctors','doctor-commercial':'doctors','doctor-credentials':'doctors','doctor-affiliations':'doctors','doctor-schedules':'doctors',
 packages:'pricing','treatment-pricing':'pricing',enquiries:'patients',cases:'patients',referrals:'referrals','directory-business':'contact-directory'
};
export const scopedRegister=(m:string)=>Object.hasOwn(emsAreas,m);
export const ordinaryCatalogs=['hospitals','doctors','treatments','cms','media','seo'];
export type Limit={mode:'none'|'assigned'|'full';resources:string[];operations:string[];generation:string;ends:string|null;active:boolean};
export function emsOptions(m:string){
 const ops=['read','edit'];
 if(m!=='cms')ops.push('create');
 if(['cms','directory-business'].includes(m))ops.push('history');
 if(['media','seo','settings'].includes(m))ops.push('detail','activate','archive');
 if(m==='directory-business')ops.push('archive','erase','purge');
 if(['doctors','hospitals','doctor-credentials','hospital-credentials','doctor-affiliations'].includes(m))ops.push('verify');
 if(['doctors','hospitals','cms','treatments'].includes(m))ops.push('publish');
 if(['cases','enquiries','referrals'].includes(m))ops.push('follow-up');
 if(['cases','referrals'].includes(m))ops.push('link');
 if(m.endsWith('-commercial')||emsAreas[m]==='pricing')ops.push('financial');
 return ops;
}