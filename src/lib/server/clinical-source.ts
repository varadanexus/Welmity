import 'server-only';
import {specialities,emergency,eligibility} from '../specialities';
import {articles} from '../knowledge';
import {specialties} from '../public-catalog';
import type {CareGuide} from '../catalog-server';
import type {Copy,Credit} from '../clinical';
import {revision} from './revision.mjs';
const template=JSON.parse(process.env.WELMITY_CLINICAL_TEMPLATES||'{}').managed;

export type Source={path:string;copy:Copy;category:string;source:string;urgent:boolean;restricted:boolean;match:string};
const empty={sources:'',scope:'',disclosure:''};
function item(path:string,row:object,category:string,title:string,summary:string,body:string,urgent=false,restricted=false):Source{
 return {path,category,copy:{title,summary,body,...empty},source:revision(path,[row,emergency,restricted?eligibility:null],template)??'',urgent,restricted,match:'Bundled'};
}
export const bundled=[
 ...articles.map(a=>item('/knowledge/'+a.slug,a,a.category,a.title,a.summary,a.sections.map(section=>section.join('\n')).join('\n\n'))),
 ...specialities.map(s=>item('/specialities/'+s.slug,s,s.department,s.name,s.areas,s.areas,s.urgent,s.restricted)),
];
export function treatment(g:CareGuide){
 // Presentation icon and sort order are deliberately not clinical input.
 const {slug,name,category,description,questions}=g;
 return item('/treatments/'+slug,{slug,name,category,description,questions},category,name,description,questions,false,slug==='fertility-care');
}
export function inventory(rows:CareGuide[]){
 const all=new Map(bundled.map(s=>[s.path,s]));
 for(const local of specialties){const s=treatment(local);all.set(s.path,{...s,source:'',match:'Missing or unpublished'})}
 const seen=new Set<string>();
 for(const row of rows){
  const s=treatment(row),local=specialties.find(g=>g.slug===row.slug);
  if(seen.has(s.path)||!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(row.slug))throw Error('Ambiguous clinical catalogue');
  seen.add(s.path);
  s.match=!local?'Remote only':treatment(local).source===s.source?'Matched':'Remote differs';
  if(![row.name,row.description,row.questions].every(v=>v?.trim())){s.source='';s.match='Incomplete'}
  all.set(s.path,s);
 }
 return all;
}
export function clinicalDigest(s:Source,copy:Copy,credit:Credit){
 return s.source&&revision(s.path,[s.source,copy,credit],'clinical-edition-1')||'';
}