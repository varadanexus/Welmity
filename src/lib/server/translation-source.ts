import 'server-only';
import {starter} from './language-packs';
import {revision} from './revision.mjs';
import type {PublicEntity,Kind} from './search-entities';
import type {Words} from '../translation';
import {uiKeys,missingFields} from '../translation';
import {editionFields} from './edition-fields';
import {shellWords} from './shell-words';
import {copyKey} from '../edition-key';
import {pageFields,pageDraft} from './page-fields';
import {groups} from '../site-navigation';
import {cmsOriginal,cmsDraft} from './cms-drafts';
import {eligibility} from '../specialities';
import {bundled} from './clinical-source';

// Future public adapters supply a complete plain-text projection alongside their revision.
const categories:Partial<Record<Kind,string>>={hospital:'Hospitals',doctor:'Doctors',procedure:'Procedures',treatment:'Treatments',speciality:'Specialities',article:'Knowledge','public-price':'Pricing',package:'Packages','public-plan':'Plans',destination:'Destinations',service:'Services'};
import {knowledgeCopy} from './knowledge-copy';
import {guideWords} from './guide-words';
import {guideCopy} from './guide-copy';
import {draftRows} from './page-drafts';
import {publicPaths} from './search-config.mjs';
export function translationSource(e:PublicEntity,cms:Words){
 const c=e.clinical,seed=starter('en',e.path),ui=starter('en','/');
 const shared=Object.fromEntries(uiKeys.map(k=>[k,ui[k]]));
 const restricted=e.path==='/treatments/fertility-care'||bundled.some(s=>s.path===e.path&&s.restricted);
 const original:Words=c?{title:c.title,summary:c.summary,body:c.body,...(c.information?{}:{scope:c.scope,disclosure:c.disclosure}),...(restricted?{restriction:eligibility}:{}),...shared}:
  e.translationBody?{title:e.name,summary:e.summary,body:e.translationBody,...shared}:seed;
 if(!original.body||!e.revision||!c&&['treatment','speciality','procedure','article','condition','disease'].includes(e.kind))return;
 Object.assign(original,editionFields('en',e.path),cmsOriginal(e.path,cms),shellWords('en'),pageFields(e.path),guideWords('en',e.path));
 for(const value of e.displayCopy??[]){
  const text=value.trim().replace(/\s+/gu,' ');
  if(!text)continue;
  const key=copyKey(text);
  if(original[key]&&original[key]!==text)throw Error('Conflicting public catalogue text');
  original[key]=text;
 }
 const gaps:string[]=publicPaths.includes(e.path)||c?.information?[]:['Page component adapter'];
 const source=revision(e.path,[c?JSON.parse(process.env.WELMITY_SEARCH_SOURCES||'{}')['/knowledge']:null,e.revision,e.name,e.title,e.summary,original,gaps,groups,e.related??[]],'international-6')!;
 return {path:e.path,source,original,gaps,medical:!!c&&!c.information,originalGuide:c?.information==='original',clinical:c?.revision??'',category:categories[e.kind]??(e.kind==='collection'?'Discovery':'Corporate')};
}
export type Source=NonNullable<ReturnType<typeof translationSource>>;
export function draftFor(s:Source,lang:string,previous?:Words):Words{
 const defaults:Words={...starter(lang,'/'),title:'',summary:'',body:'',...starter(lang,s.path),...editionFields(lang,s.path),...cmsDraft(lang,s.original),...shellWords(lang)};
 pageDraft(lang,s.original,defaults);
 if(s.clinical){
  const memory=draftRows(lang);
  for(const key of ['title','summary','body','restriction'])if(s.original[key])defaults[key]=guideCopy(lang,s.original[key])??memory.get(s.original[key])??'';
 }
 if(s.originalGuide&&s.path.startsWith('/knowledge/'))defaults.body=knowledgeCopy(lang,s.path)??'';
 Object.assign(defaults,guideWords(lang,s.path));
 return Object.fromEntries(Object.keys(s.original).map(k=>[k,previous?(previous[k]??''):(defaults[k]??'')]));
}
export function validWords(s:Source,x:unknown,complete:boolean):x is Words{
 if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==Object.keys(s.original).length)return false;
 if(complete&&(s.gaps.length||missingFields(s.original,x as Words).length))return false;
 return Object.keys(s.original).every(k=>{
  const v=(x as Words)[k];
  return Object.hasOwn(x,k)&&typeof v==='string'&&v.length<=(k==='body'?16000:1500)&&!/[<>\u0000\u202a-\u202e\u2066-\u2069]/.test(v)&&(!complete||!!v.trim()&&(k!=='body'||v.trim()!==s.original.body.trim()));
 });
}
export const fingerprint=(s:Source,lang:string,copy:Words)=>revision(s.path,[lang,s.source,copy],'translation-1')!;