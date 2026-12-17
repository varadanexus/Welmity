export type DirectoryTopic='hospitals'|'doctors'|'treatments';
export type Guide={slug:string;name:string;category:string};
export type Provider={slug:string;name:string;city:string;specialty_slugs:string[]};
export type Catalog={guides:Guide[];guideSource:'supabase'|'local-preview'|'unavailable';hospitals:Provider[];doctors:Provider[];hospitalsAvailable:boolean;doctorsAvailable:boolean};
export const isDirectory=(t:unknown):t is DirectoryTopic=>t==='hospitals'||t==='doctors'||t==='treatments';
export const validSlug=(s:unknown):s is string=>typeof s==='string'&&s.length<=100&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
const norm=(s:string)=>s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,' ').trim();
const contains=(q:string,s:string)=>!!s&&` ${q} `.includes(` ${s} `);
// Vocabulary only: all actual profiles and guides are supplied by the current catalog.
const groups=[['cardiology','cardiac','heart','cardiovascular','cardiologist'],['oncology','cancer','oncologist','oncologic'],['orthopedics','orthopaedics','orthopedic','orthopaedic','joint replacement','orthopedist'],['gastroenterology','gastro','digestive','gastroenterologist'],['neurosciences','neurology','neurological','neurosurgery','neurologist'],['nephrology','kidney','nephrologist'],['ophthalmology','eye','ophthalmologist'],['urology','urological','urologist'],['dermatology','skin','dermatologist','aesthetics'],['rehabilitation','physiotherapy'],['dental','dentistry','dentist'],['fertility','ivf','reproductive medicine']];
const generic=new Set(['care','treatment','treatments','specialty','specialties','medical','surgical','surgery','health','healthcare','medicine','and','the','services','service','centre','center','clinic','hospital','doctor','options','guide','guides','general','of','for','in']);
const groupHits=(s:string)=>groups.flatMap((terms,i)=>terms.some(t=>contains(s,t))?[i]:[]);
function labelMatches(q:string,label:string){
 const n=norm(label);
 if(!n)return false;
 const words=n.split(' ').filter(w=>w.length>=3&&!generic.has(w));
 if(!words.length)return false;
 const qGroups=groupHits(q);
 return contains(q,n)||words.some(w=>contains(q,w))||groupHits(n).some(i=>qGroups.includes(i));
}
function guideMatches(q:string,g:Guide){return labelMatches(q,g.name)||labelMatches(q,g.slug);}
export function findKnowledge(c:Catalog,topic:DirectoryTopic,question:string,scope?:SearchScope){
 scope=scope??scopeFor(question,topic,undefined,undefined,c);
 const q=scope.specialty??'';
 const guides=c.guides.filter(g=>guideMatches(q,g));
 const specialties=new Set(guides.map(g=>g.slug));
 const recognizedSpecialty=!!scope?.specialty||groupHits(q).length>0||guides.length>0;
 if(topic==='treatments')return {rows:(recognizedSpecialty?guides:c.guides).filter(g=>validSlug(g.slug)).slice(0,4).map(g=>({name:g.name,detail:g.category,href:'/treatments/'+g.slug})),filtered:recognizedSpecialty,available:c.guideSource!=='unavailable',preview:c.guideSource==='local-preview'};
 const all=c[topic];
 const cities=scope?new Set(scope.city?[cityKey(scope.city)]:[]):new Set([...c.hospitals,...c.doctors].map(p=>norm(p.city)).filter(city=>contains(q,city)).map(cityKey));
 const named=scope?(scope.provider?all.filter(p=>norm(p.name)===scope.provider):[]):all.filter(p=>contains(q,norm(p.name)));
 const directSpecialties=new Set([...new Set(all.flatMap(p=>p.specialty_slugs))].filter(s=>labelMatches(q,s)));
 directSpecialties.forEach(s=>specialties.add(s));
 const specialtyFilter=recognizedSpecialty||specialties.size>0;
 const filtered=cities.size>0||specialtyFilter||named.length>0||!!scope?.provider;
 const matches=all.filter(p=>validSlug(p.slug)&&(!cities.size||cities.has(cityKey(p.city)))&&(!specialtyFilter||p.specialty_slugs.some(s=>specialties.has(s)))&&(!named.length&&!scope?.provider||named.includes(p)));
 return {rows:matches.slice(0,4).map(p=>({name:p.name,detail:p.city,href:'/'+topic+'/'+p.slug})),filtered,available:topic==='hospitals'?c.hospitalsAvailable:c.doctorsAvailable,preview:false};
}

// AMITY_CONTEXT_V1 — local directory intent only; never sent to the model.
export type SearchScope={city?:string;specialty?:string;provider?:string};
export function readScope(value:unknown):SearchScope|undefined{
 if(!value||typeof value!=='object'||Array.isArray(value))return undefined;
 const source=value as Record<string,unknown>;const out:SearchScope={};
 for(const key of ['city','specialty','provider'] as const){const v=source[key];if(typeof v==='string'&&v.length<=160&&v===norm(v)&&v)out[key]=v;}
 return out;
}
// Geographic vocabulary only, not provider records. Explicit new locations also work.
const cityWords=['hyderabad','mumbai','chennai','delhi','new delhi','delhi ncr','bengaluru','bangalore','kochi','kolkata','pune','ahmedabad','visakhapatnam','vizag','vijayawada','lucknow','jaipur','gurugram','gurgaon','noida','surat','coimbatore','bhubaneswar','nagpur','rajahmundry','rajamahendravaram','thiruvananthapuram','trivandrum'];
const cityAlias:Record<string,string>={bangalore:'bengaluru',vizag:'visakhapatnam',gurgaon:'gurugram',trivandrum:'thiruvananthapuram',rajahmundry:'rajamahendravaram'};
const cityKey=(s:string)=>{const n=norm(s);return Object.hasOwn(cityAlias,n)?cityAlias[n]:n;};
const longest=(list:string[])=>list.sort((a,b)=>b.length-a.length)[0];
const emptyCatalog:Catalog={guides:[],guideSource:'unavailable',hospitals:[],doctors:[],hospitalsAvailable:false,doctorsAvailable:false};
// AMITY_RETRIEVAL_V1: reuse normalized public facets per immutable catalog snapshot.
const facetIndexes=new WeakMap<Catalog,{cities:string[];labels:string[];names:string[]}>();
function indexedFacets(c:Catalog){
 let found=facetIndexes.get(c);if(found)return found;
 const providers=[...c.hospitals,...c.doctors];
 found={cities:[...new Set([...cityWords,...providers.map(p=>norm(p.city))])],labels:[...new Set([...c.guides.flatMap(g=>[norm(g.name),norm(g.slug)]),...providers.flatMap(p=>p.specialty_slugs.map(norm))])],names:[...new Set(providers.map(p=>norm(p.name)))]};
 facetIndexes.set(c,found);return found;
}
function facets(text:string,c:Catalog){
 const q=norm(text),index=indexedFacets(c);
 const city=longest(index.cities.filter(x=>contains(q,x)));
 const group=longest(groups.flat().filter(x=>contains(q,x)));
 const labels=index.labels;
 const dynamic=longest(labels.filter(x=>x&&contains(q,x)))??(!group?longest(labels.filter(x=>labelMatches(q,x))):undefined);
 const provider=longest(index.names.filter(x=>contains(q,x)));
 // Preserve an explicitly requested city even when the catalog contains zero records there.
 const explicit=q.match(/\b(?:in|near|around|from) ([a-z][a-z ]{1,100})$/)?.[1]?.replace(/\s+(?:please|instead|only|too|as well)$/,'').trim();
 const explicitCity=explicit&&!/^(india|the country|my area|my city|the area|the hospital|a hospital|a clinic|the directory|the same city|the same location|here|there)$/.test(explicit)?explicit:undefined;
 return {city:cityKey(city??explicitCity??'')||undefined,specialty:dynamic??group,provider};
}
export function conversationIntent(text:string,classified:string,choice:string|undefined,previous:DirectoryTopic|undefined,catalog:Catalog|null){
 const q=norm(text),f=facets(text,catalog??emptyCatalog);
 const explicitType:DirectoryTopic|undefined=/\b(hospitals?|clinics?)\b/.test(q)?'hospitals':/\b(doctors?|specialists?|physicians?|consultants?)\b/.test(q)?'doctors':/\b(treatments?|care guides?|specialties)\b/.test(q)?'treatments':undefined;
 const follow=/^(what about|how about|and |also |instead|show me more|more options|tell me more|more details|same |there\b|other options)/.test(q)||/\b(instead|same city|same specialty|as well|too|any city|any specialty|all cities|all specialties)\b/.test(q);
 const genericSwitch=!!explicitType&&!f.city&&!f.specialty&&!f.provider&&/^(?:please )?(?:show me |find me |find |show |list |can you show me |can you help me find |i want |i need )?(?:a |some |the )?(?:hospitals?|doctors?|specialists?|treatments?|care guides?|specialties)(?: please)?$/.test(q);
 const isLocationOnly=!!f.city&&cityKey(q)===f.city;
 const isSpecialtyOnly=!!f.specialty&&(q===f.specialty||groups.some(g=>g.includes(q)&&g.includes(f.specialty!)));
 const clear=/\b(start over|new search|reset search|forget previous filters)\b/.test(q);
 const inherit=!!previous&&!choice&&!clear&&(follow||genericSwitch||isLocationOnly||isSpecialtyOnly);
 let topic=choice??classified;
 if(!choice&&(isDirectory(classified)||classified==='unknown')){
  if(explicitType)topic=explicitType;
  else if(previous&&inherit)topic=previous;
  else if(classified==='unknown'&&f.specialty&&!f.provider)topic='treatments';
 }
 // Unknown follow-up language must not silently reuse unrelated matches.
 const unresolved=inherit&&!f.city&&!f.specialty&&!f.provider&&!explicitType&&!/^(show me more|more options|tell me more|more details|other options|same (city|specialty)|there|what about that)$/.test(q)&&!(/\b(any city|all cities|any specialty|all specialties)\b/.test(q));
 return {topic,inherit,unresolved,facets:f};
}
export function scopeFor(text:string,topic:DirectoryTopic,priorTopic:DirectoryTopic|undefined,prior:SearchScope|undefined,catalog:Catalog|null,choice?:string):SearchScope{
 const intent=conversationIntent(text,topic,choice,priorTopic,catalog);const q=norm(text);const f=intent.facets;
 const old=intent.inherit?prior??{}:{};
 const out:SearchScope={};
 if(!/\b(any city|all cities|any location|anywhere in india)\b/.test(q))out.city=f.city??old.city;
 if(!/\b(any specialty|all specialties|all treatments)\b/.test(q))out.specialty=f.specialty??old.specialty;
 if(f.provider)out.provider=f.provider;else if(topic===priorTopic&&!f.city&&!f.specialty)out.provider=old.provider;
 // A treatment guide is country-wide; keep location for a subsequent provider search but do not filter guides by it.
 return readScope(out)??{};
}
