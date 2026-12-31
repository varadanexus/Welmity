import {doctorOps} from './doctor-intake';
export const emsAreas:Record<string,string>={
 'doctor-expertise':'doctors',
 'hospital-agreements':'hospitals','hospital-documents':'hospitals',
 'hospital-partnerships':'hospitals',
 'hospital-outreach':'hospitals',
 cms:'website',media:'website',seo:'website',settings:'governance',treatments:'treatments',
 hospitals:'hospitals','hospital-commercial':'hospitals','hospital-credentials':'hospitals',
 doctors:'doctors','doctor-commercial':'doctors','doctor-credentials':'doctors','doctor-affiliations':'doctors','doctor-schedules':'doctors',
 packages:'pricing','treatment-pricing':'pricing',enquiries:'patients',cases:'patients',referrals:'referrals','directory-business':'contact-directory'
};
export const scopedRegister=(m:string)=>Object.hasOwn(emsAreas,m);
export const ordinaryCatalogs=['hospitals','doctors','treatments','cms','media','seo'];
export const evidenceRegisters=['doctor-credentials','doctor-affiliations','hospital-credentials'];
export const statusRegisters=['media','seo','settings','doctor-schedules','doctor-commercial','hospital-commercial','packages','treatment-pricing'];
export function reviewAction(status:unknown){return status==='confirmed'?'verify':status==='rejected'?'reject':status==='archived'?'archive':'invalid'}
export function statusChoices(key:string,values:readonly string[]|undefined,current:unknown,can:(op:string)=>boolean){
 return (values??[]).filter(v=>key!=='status'||v===current||
  (current!=='archived'||can('restore'))&&(v!=='archived'||can('archive'))&&(v!=='active'||can('activate')));
}
export type Limit={mode:'none'|'assigned'|'full';resources:string[];operations:string[];generation:string;ends:string|null;active:boolean};
export function emsOptions(m:string){
 if(m==='doctor-expertise')return ['read','edit','verify','history'];
 if(m==='hospital-agreements')return ['read','create','edit','review','history','templates','invite','execute','commercial','documents','activate','renew','terminate'];
 if(m==='hospital-documents')return ['read','upload','preview','download','replace','archive','manage','history','highly-restricted'];
 if(m==='hospital-partnerships')return ['read','create','edit','negotiate','assign','commercial','financial','calculate','review','renew','suspend','terminate','export','history','communicate'];
 if(m==='hospital-outreach')return ['read','create','edit','import','export','assign','communicate','convert','archive'];
 const ops=['read','edit'];
 if(m==='doctor-credentials')ops.push('identity','professional','suspend','history');
 if(m==='doctor-affiliations')ops.push('hospital-side','doctor-side','override','suspend','terminate','history');
 if(m==='doctor-schedules')ops.push('suspend','history');
 if(m==='doctors')ops.push(...doctorOps);
 if(m==='hospitals')ops.push('file-view','file-upload','file-replace','file-download','file-remove');
 if(m!=='cms')ops.push('create');
 if(['cms','directory-business'].includes(m))ops.push('history');
 if(['media','seo','settings'].includes(m))ops.push('detail');
 if(statusRegisters.includes(m))ops.push('activate','archive','restore');
 if(evidenceRegisters.includes(m))ops.push('reject','archive','restore');
 if(['doctors','hospitals','treatments'].includes(m))ops.push('unpublish');
 if(m==='directory-business')ops.push('archive','erase','purge');
 if(['doctors','hospitals','doctor-credentials','hospital-credentials','doctor-affiliations'].includes(m))ops.push('verify');
 if(['doctors','hospitals','cms','treatments'].includes(m))ops.push('publish');
 if(['cases','enquiries','referrals'].includes(m))ops.push('follow-up','archive','restore');
 if(['cases','referrals'].includes(m))ops.push('link');
 if(m.endsWith('-commercial')||emsAreas[m]==='pricing')ops.push('financial');
 return ops;
}
// Existing coarse roles retain their resource policy until explicitly narrowed.
export const registerActions=Object.fromEntries(Object.keys(emsAreas).map(m=>[m,
  emsOptions(m).filter(op=>op!=='read')]));
export const registerKeys=Object.entries(registerActions).flatMap(([m,ops])=>[m+'.selected',...ops.map(op=>m+'.'+op)]);
export function registerDependencies(k:string){
 const [m,op]=k.split('.');
 if(!Object.hasOwn(registerActions,m))return;
 if(op==='selected')return [m+'.read'];
 if(m.startsWith('doctor-')&&registerActions[m].includes(op)&&m!=='doctor-commercial')return [m+'.read',m+'.selected',...(op==='history'?[]:[m+'.write']),...(['override','identity','professional'].includes(op)?[m+'.verify']:[])];
 if(m==='doctors'&&doctorOps.includes(op))return ['doctors.read','doctors.selected',...(['import','assign','submit','bulk','affiliation-proposal','file-upload','file-replace','file-manage'].includes(op)?['doctors.write']:[]),...(op==='import'?['doctors.create']:[]),...(op.startsWith('file-')&&op!=='file-view'?['doctors.file-view']:[])];
 if(!registerActions[m].includes(op))return;
 if(m==='hospital-agreements'||m==='hospital-documents')return [m+'.read',m+'.selected',...(['create','edit','review','upload','replace','archive','manage','templates','invite','execute','activate','renew','terminate'].includes(op)?[m+'.write']:[])];
 if(m==='hospital-partnerships')return [m+'.read',m+'.selected',...(['financial','history'].includes(op)?[]:[m+'.write']),...(['commercial','calculate','review'].includes(op)?[m+'.financial']:[])];
 if(m==='hospital-outreach')return [m+'.read',m+'.write',m+'.selected',...(op==='convert'?['hospitals.create']:[])];
 if(m==='hospitals'&&op.startsWith('file-'))return ['hospitals.read','hospitals.selected',...(op==='file-view'?[]:['hospitals.file-view'])];
 if(k==='directory-business.purge')return [m+'.read'];
 const read=['financial','detail','history'].includes(op);
 const legacy=['verify','publish','erase','purge'].includes(op)&&k!=='treatments.publish';
 return [m+'.read',...(!read?[m+'.write']:[]),...(!legacy?[m+'.selected']:[]),
  ...(!read&&registerActions[m].includes('financial')?[m+'.financial']:[])];
}