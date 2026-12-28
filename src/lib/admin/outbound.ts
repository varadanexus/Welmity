import {brandedMail} from './mail-brand';
import {cleanRich,escaped} from './mail-rich';

export const sections={
 'email-zepto-overview':['ZeptoMail Overview','view'],
 'email-zepto-compose':['ZeptoMail Composer','view compose edit attach send schedule'],
 'email-zepto-outbox':['ZeptoMail Outbox','view cancel retry history'],
 'email-zepto-templates':['Transactional Templates','view create edit delete'],
 'email-zepto-settings':['ZeptoMail Settings','view verify limits suspend activate'],
 'email-campaign-overview':['Campaign Overview','view'],
 'email-campaign-create':['Create Campaign','view compose edit send schedule'],
 'email-campaign-all':['All Campaigns','view duplicate pause resume cancel retry history'],
 'email-campaign-audience':['Audience & Contacts','view lists segments import consent'],
 'email-campaign-templates':['Campaign Templates','view create edit delete'],
 'email-campaign-analytics':['Campaign Analytics','view deliveries'],
 'email-campaign-suppression':['Unsubscribed & Suppressed','view suppress'],
 'email-campaign-settings':['Campaign Settings','view verify limits suspend activate']
} as const;
export type Section=keyof typeof sections;
export type Channel='zepto'|'campaign';
type Words<S extends string>=S extends `${infer K} ${infer Tail}`?K|Words<Tail>:S;
type Keys={[P in Section]:`${P}.${Words<typeof sections[P][1]>}`}[Section];
export const sectionIds=Object.keys(sections) as Section[];
export const outboundPages=sectionIds.map(id=>({id,title:sections[id][0],icon:'email',group:id.startsWith('email-zepto-')?'ZeptoMail':'Campaigns',mode:'outbound'} as const));
export const outboundActions=Object.fromEntries(sectionIds.flatMap(page=>sections[page][1].split(' ').map(op=>[page+'.'+op,[page,`${sections[page][0]} · ${op}${['activate','limits','verify'].includes(op)?' (recent Administrator sign-in required)':''}`] as const] as const))) as Record<Keys,readonly [Section,string]>;
export const purposes=['Account notification','Service confirmation','Receipt','Appointment reminder','Support response'] as const;
export type FilePart={name:string;mime_type:string;content:string};
export type Letter={campaignName?:string;fromName?:string;subject:string;html:string;plain?:boolean;when?:string;links?:string[];designation:string;branded:boolean;to:string;cc:string;bcc:string;purpose:string;list:string;segment:string;files:FilePart[]};
export const senderName=(v:Pick<Letter,'fromName'>,address:string,person:string)=>v.fromName?.trim()||(address.toLowerCase()==='marketing@welmity.com'?'WELMITY Marketing':person);
export function hostedDocument(s:string){
 try{const u=new URL(s);return /^https:\/\/www\.welmity\.com\/[a-z0-9_./%-]+\.(pdf|png|jpe?g)$/i.test(s)&&u.origin==='https://www.welmity.com'&&!/^\/(api|admin)(\/|$)/i.test(decodeURIComponent(u.pathname))}catch{return false}
}
export const emptyLetter:Letter={subject:'',html:'',designation:'',branded:true,to:'',cc:'',bcc:'',purpose:'',list:'',segment:'',files:[]};
export type Recipient={name:string;email:string};
export function renderLetter(v:Letter,name:string,address:string,contact?:Recipient,unsubscribe?:string){
 const merge=(s:string,html:boolean)=>contact?s.replace(/(?:[ \t\u00a0]|&nbsp;)+(?=[,.;:!?])/g,'').replace(/{{(name|email)}}/g,(_,key:'name'|'email')=>html?escaped(contact[key]):contact[key]):s;
 const subject=merge(v.subject.trim(),false);
 const body=(v.plain?escaped(merge(v.html,false)):cleanRich(v.html).split(/(<[^>]+>)/).map((s,i)=>i%2?s:merge(s,true)).join(''))+(v.links||[]).filter(hostedDocument).map(url=>`<p><a href="${url}">Hosted document: ${escaped(url.split('/').pop()||'View')}</a></p>`).join('');
 const link=unsubscribe?`<p>WELMITY · Varada Nexus Private Limited · ${escaped(name)} · ${escaped(address)}<br><a href="${unsubscribe}">Unsubscribe from marketing emails</a></p>`:'';
 return {subject,html:v.branded?brandedMail(subject,body,true,address,{name,designation:v.designation,quote:''},unsubscribe):body+link};
}