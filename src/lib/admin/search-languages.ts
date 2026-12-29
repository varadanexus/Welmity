import 'server-only';
import type {PoolClient} from 'pg';
import type {CmsMap} from '../cms-fields';
import {contactLanguages,locales,localeOf,localizedPath} from '../locales';
import {missingFields,type Words} from '../translation';
import {translationSource,draftFor,fingerprint,validWords} from '../server/translation-source';
import {languageRows} from '../server/translations';
import type {PublicEntity} from '../server/search-entities';
import type {SearchBoard} from './search-model';

type Saved={path:string;lang:string;data:{source:string;clinical:string;digest:string;status:string;copy:Words;review?:string;approval?:string}};
export async function editionReport(c:PoolClient,board:SearchBoard,entities:PublicEntity[],cms:CmsMap,section:string,lang:string,translations:boolean,tables:Map<string,Awaited<ReturnType<typeof languageRows>>>){
 const inventory=new Map(board.rows.map(r=>[r.path,r]));
 const sources=new Map(entities.map(e=>[e.path,translationSource(e,cms)]));
 const settings=(await c.query<{lang:string;enabled:boolean}>('select lang,enabled from welmity_admin.translation_languages')).rows;
 const languages=Object.keys(locales).filter(k=>k!=='en'&&(section!=='international'||tables.has(k)));
 const total=languages.length*sources.size;
 let fields=0,bundleMissing=0,complete=0,saves=0,drafts=0,missing=0,stale=0,reviewed=0,approved=0,published=0,live=0,blocked=0;
 for(const code of languages){
  const name=contactLanguages[localeOf(code)],enabled=settings.some(l=>l.lang===code&&l.enabled);
  // Bound private copies to one language at a time. Never send them with the summary.
  const saved=(await c.query<Saved>(`select lang,path,jsonb_build_object('source',data->'source','clinical',data->'clinical','digest',data->'digest','status',data->'status','review',data->'review','approval',data->'approval',
   'copy',case when data->>'dictionary'=data->>'digest' then null else data->'copy' end) data from welmity_admin.translations where lang=$1`,[code])).rows;
  const byPath=new Map(saved.map(r=>[r.path,r.data]));
  const publicRows=enabled?tables.get(code)??await languageRows(code):undefined;
  let current=0,visible=0,checked=0,absent=0;
  for(const r of saved)if(!sources.has(r.path))board.issues.push({path:r.path,issue:name+' · source unavailable',fix:'Check the prior revision in Translation Desk.'});
  for(const [path,s] of sources){
   const row=byPath.get(path),url=localizedPath(path,code);
   const bundle:Words=s?draftFor(s,code):{},count=s?Object.keys(s.original).length:0;
   const savedCopy=row?.copy??bundle;
   const matches=!!(s&&row&&row.source===s.source&&row.clinical===s.clinical&&validWords(s,savedCopy,false)&&fingerprint(s,code,savedCopy)===row.digest);
   const gaps=s?missingFields(s.original,bundle).length:0;
   const copy=matches?savedCopy:bundle;
   const blanks=s&&matches?missingFields(s.original,copy).length:gaps;
   fields+=count;bundleMissing+=gaps;
   if(s&&!gaps)complete++;
   if(!s||s.gaps.length||!enabled)blocked++;
   if(!s||row&&!matches){
    if(row)stale++;
    board.issues.push({path,issue:name+(!s?' · adapter missing':' · outdated translation'),fix:'Compare source and history in Translation Desk before saving.'});
   }
   if(matches&&row){
    saves++;current++;missing+=blanks;absent+=blanks;
    if(row.status==='Draft')drafts++;
    if(row.review===row.digest){reviewed++;checked++}
    if(row.approval===row.digest)approved++;
    if(row.status==='Published')published++;
   }
   const pub=publicRows?.get(path);
   const liveCopy=pub?.copy?.['@format']==='delta-1'?{...bundle,...Object.fromEntries(Object.entries(pub.copy).filter(([k])=>k!=='@format'))}:pub?.copy;
   const isLive=!!(matches&&s&&pub&&liveCopy&&pub.digest===row?.digest&&pub.source===s.source&&pub.clinical===s.clinical&&validWords(s,liveCopy,true)&&fingerprint(s,code,liveCopy)===pub.digest);
   if(isLive){visible++;live++}
   if(section!=='international'||lang!==code)continue;
   const preview=isLive?liveCopy:translations?copy:undefined,search=inventory.get(url);
   board.editions.push({path,url,lang,enabled,current:matches,status:!s?'Adapter missing':!row?'Bundle only':!matches?'Outdated':row.status==='Draft'?'Saved draft':row.status,
    title:preview?.title??'',description:preview?.summary??'',missing:blanks,total:count,bundleMissing:gaps,holds:s?.gaps??['Missing source adapter'],
    live:isLive,eligible:isLive&&!!search?.eligible,canonical:search?.canonical??'',alternates:search?.alternates??{}});
  }
  board.languages[name]=`${enabled?'Enabled':'Blocked'} · ${current}/${sources.size} current · ${absent} missing fields in saves · ${checked} reviewed · ${visible} live`;
 }
 const summary={ 'Bundled editions filled':`${complete}/${total}`,'Bundled fields filled':`${fields-bundleMissing}/${fields}`,
  'Current saves':`${saves}/${total}`,'Drafts awaiting review':drafts,'Missing fields in current saves':missing,'Outdated saves':stale,
  'Reviewed (including approved)':reviewed,'Approved (including published)':approved,'Marked published':published,'Language or component holds':`${blocked}/${total}`,'Live editions':live};
 for(const [key,value] of Object.entries(summary))board.metrics['Translation: '+key]=String(value);
}