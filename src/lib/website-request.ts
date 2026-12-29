import type {Box} from './contacts';
import {consentVersion,validateLiveEnquiry,type LiveEnquiry} from './amity-live';
export const actions={stay:'Arrange my stay',records:'Request a medical review',hospital:'Request hospital information',india:'Explore treatment options',packages:'Request a personalised package',faq:'Get personalised assistance',partner:'Submit a partnership enquiry',consult:'Request a consultation',recovery:'Request follow-up assistance',prepare:'Help me prepare for my journey',journey:'Start my journey',guidance:'Request personalised guidance',callback:'Request a callback',contact:'Submit enquiry',opinion:'Request a second opinion',cost:'Request a personalised estimate',travel:'Arrange my travel',compare:'Request a personalised comparison',plan:'Submit my journey request',services:'Speak to a patient coordinator',guide:'Enquire about treatment',speciality:'Request a treatment plan',about:'Plan your journey'};
export type Service=keyof typeof actions;
export const categories:Record<Service,string>={stay:'Accommodation assistance',records:'Medical record assistance',hospital:'Hospital information',india:'Why India — International Patient Enquiry',packages:'Personalised Healthcare Package Enquiry',faq:'Patient Question',partner:'B2B Partnership Lead',consult:'Specialist Consultation',recovery:'Follow-up Consultation',prepare:'Travel Preparation',journey:'Journey Assistance',guidance:'Coordinator Consultation',callback:'Callback',contact:'Contact',opinion:'Second Opinion',cost:'Treatment Cost Enquiry',travel:'Travel & Concierge Services',compare:'Hospital Comparison',plan:'Personalised Patient Journey Enquiry',services:'Patient Services',guide:'Treatment Enquiry',speciality:'Treatment Assistance',about:'Journey Planner'};
export const relations={self:'Myself',parent:'Parent',spouse:'Spouse',child:'Child',family:'Other family member',other:'Another person'};
export type WebsiteRequest={department:Box;requestId:string;source:'Website';page:string;service:Service;category:string;name:string;country:string;phone:string;email:string;language:string;relationship:keyof typeof relations;consent:true;consentVersion:'website-service-v1';preferences:Record<string,string[]>};
export type WebsiteTransport=(request:WebsiteRequest)=>Promise<Response>;
export const serviceTransport:WebsiteTransport=request=>fetch('/api/amity-live',{
 method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
 headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15000),
 body:JSON.stringify({kind:'website',...request})
});
export function compatibleCallback(request:WebsiteRequest,source:LiveEnquiry['source'],interfaceLanguage?:string){
 if(!['callback','contact'].includes(request.service)||Object.keys(request.preferences).length||request.email&&request.phone)return null;
 const {requestId,name,country,language,relationship,consent,phone,email}=request;
 return validateLiveEnquiry({...(interfaceLanguage===undefined?{}:{interfaceLanguage}),requestId,name,country,language,relationship:['parent','spouse','child'].includes(relationship)?'family':relationship,consent,consentVersion,source,method:phone?'phone':'email',contact:phone||email});
}
