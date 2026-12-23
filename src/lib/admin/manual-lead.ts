import {entities,services,origins} from '../lead-groups';
import {validMobile} from '../patient-number';
import {uuid} from '../amity-live';
const limits:Record<string,number>={group:20,entity:80,service:100,name:100,organization:180,designation:100,country:80,city:100,address:300,email:254,mobile:30,whatsapp:30,language:50,method:10,time:5,timezone:90,description:600,requirements:500,source:80,sourceDetail:200,status:20,priority:10,assigned:36,due:30,note:1000,permission:12,consentSource:120,evidence:500};
export function manualLead(input:unknown,fail:(status:number,message:string)=>never){
 if(!input||typeof input!=='object'||Array.isArray(input))return fail(400,'Invalid manual lead.');
 const p:Record<string,string>={};
 for(const [k,v] of Object.entries(input)){
  if(!Object.hasOwn(limits,k)||typeof v!=='string'||v.length>limits[k]||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(v))return fail(400,'Invalid manual field.');
  p[k]=v.trim();
 }
 const g=p.group as keyof typeof entities;
 if(!Object.hasOwn(entities,g)||!entities[g].includes(p.entity)||!services[g].includes(p.service)||!origins.includes(p.source))return fail(400,'Check category, service and source.');
 p.name ||= p.organization;
 if(!p.name||p.name.length<2||!p.country||p.country.length<2||p.name.length>100||p.language&&p.language.length<2)return fail(400,'Check name, country and language.');
 for(const k of ['mobile','whatsapp']){
  p[k]=(p[k]||'').replace(/[ ().-]/g,'').replace(/^00/,'+');
  if(p[k]&&(!/^\+[1-9]\d{6,14}$/.test(p[k])||!validMobile(p[k])))return fail(400,'Use an international number including calling code.');
 }
 p.email=(p.email||'').toLowerCase();
 if(p.email&&!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(p.email)||!['email','phone','whatsapp'].includes(p.method)||!(p.method==='email'?p.email:p.method==='phone'?p.mobile:p.whatsapp||p.mobile))return fail(400,'Check the preferred contact and address.');
 if(!['granted','declined','unknown'].includes(p.permission)||p.permission==='granted'&&(!p.consentSource||!p.evidence))return fail(400,'Record contact permission and supporting evidence.');
 if(!['new','contacted'].includes(p.status)||!['normal','high','urgent'].includes(p.priority)||p.assigned&&!uuid(p.assigned))return fail(400,'Check workflow and assignment.');
 if(p.time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time)||p.timezone&&p.timezone!=='UTC'&&!Intl.supportedValuesOf('timeZone').includes(p.timezone)||p.due&&(!Number.isFinite(Date.parse(p.due))||new Date(p.due).toISOString()!==p.due||Date.parse(p.due)<=Date.now()||Date.parse(p.due)>=Date.now()+30*86400000))return fail(400,'Choose a valid contact time and a future follow-up within 30 days.');
 return p;
}
