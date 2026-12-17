export const countries=['India','United Arab Emirates','Oman','Saudi Arabia','Bangladesh','Nigeria','Kenya','United Kingdom','United States','Other'] as const;
export const languages=['English','Hindi','Telugu','Arabic','French','Other'] as const;
export type LeadDraft={requestId:string;name:string;country:string;method:string;contact:string;relationship:string;language:string;consent:boolean;source:string};
export const fakeNames=['Test Patient','Test Family','Test Visitor'] as const;
export function validateLead(value:unknown):LeadDraft|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const x=value as Record<string,unknown>;
 const keys=['requestId','name','country','method','contact','relationship','language','consent','source'];
 if(Object.keys(x).length!==keys.length||keys.some(k=>!Object.hasOwn(x,k))||keys.some(k=>k!=='consent'&&typeof x[k]!=='string'))return null;
 const p=x as LeadDraft;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(p.requestId)||!fakeNames.some(n=>n===p.name)||!countries.some(n=>n===p.country)||!languages.some(n=>n===p.language)||!['self','family','other'].includes(p.relationship)||!['sandbox','preview'].includes(p.source)||p.consent!==true)return null;
 if(p.method==='email'){if(!/^test[0-9]{0,6}@example\.com$/.test(p.contact))return null;}
 else if(['phone','whatsapp'].includes(p.method)){if(!/^\+120255501[0-9]{2}$/.test(p.contact))return null;}
 else return null;
 return p;
}
