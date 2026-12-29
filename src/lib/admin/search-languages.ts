import 'server-only';
import type {PoolClient} from 'pg';
import type {CmsMap} from '../cms-fields';
import {locales,localizedPath} from '../locales';
import {missingFields,type Words} from '../translation';
import {translationSource,draftFor,fingerprint,validWords} from '../server/translation-source';
import {navigationRows} from '../server/translations';
import type {PublicEntity} from '../server/search-entities';
import type {SearchBoard} from './search-model';

export async function editionReport(c:PoolClient,board:SearchBoard,entities:PublicEntity[],cms:CmsMap,section:string,lang:string,translations:boolean){
 const sources=new Map(entities.map(e=>[e.path,translationSource(e,cms)]));
 const detail=section==='international';
 const settings=(await c.query<{lang:string;enabled:boolean}>('select lang,enabled from welmity_admin.translation_languages')).rows;
 const saved=(await c.query<{path:string;lang:string;status:string;source:string;clinical:string;digest:string;copy:Words}>(`select path,lang,data->>'status' status,data->>'source' source,data->>'clinical' clinical,data->>'digest' digest,case when lang=$1 then data->'copy' end as copy from welmity_admin.translations`,[detail?lang:''])).rows;
 const byKey=new Map(saved.map(r=>[r.lang+':'+r.path,r]));
 const stale=new Set<string>();
 for(const r of saved){
  const s=sources.get(r.path);
  if(!s||s.source!==r.source||s.clinical!==r.clinical||detail&&r.lang===lang&&(!validWords(s,r.copy,false)||fingerprint(s,r.lang,r.copy)!==r.digest)){
   stale.add(r.lang+':'+r.path);
   board.issues.push({path:r.path,issue:r.lang+' · outdated translation',fix:'Refresh the source in Translation Desk and repeat review.'});
  }
 }
 const languages=Object.keys(locales).filter(k=>k!=='en');
 const available=saved.filter(r=>!stale.has(r.lang+':'+r.path));
 const total=languages.length*entities.length;
 board.metrics['Current saved sources']=`${available.length}/${total}`;
 board.metrics['Translation gaps']=String(total-available.length);
 board.metrics['Enabled · marked published']=String(available.filter(r=>r.status==='Published'&&settings.some(l=>l.lang===r.lang&&l.enabled)).length);
 for(const code of languages){
  const enabled=!!settings.find(l=>l.lang===code)?.enabled;
  const current=available.filter(r=>r.lang===code);
  board.languages[code]=`${enabled?'Enabled':'Blocked'} · ${current.length}/${entities.length} saved · ${current.filter(r=>r.status==='Published').length} marked published`;
 }
 if(!detail)return;
 const live=await navigationRows(lang,[...sources.keys()]);
 const enabled=!!settings.find(l=>l.lang===lang)?.enabled;
 for(const [path,s] of sources){
  const row=byKey.get(lang+':'+path),outdated=stale.has(lang+':'+path);
  const copy=s?draftFor(s,lang,outdated?undefined:row?.copy):{} as Words;
  const publicRow=live.find(r=>r.path===path);
  const visible=!!(enabled&&publicRow&&s&&publicRow.source===s.source&&publicRow.clinical===s.clinical&&validWords(s,publicRow.copy,true)&&fingerprint(s,lang,publicRow.copy)===publicRow.digest);
  const url=localizedPath(path,lang),search=board.rows.find(r=>r.path===url);
  const preview=visible?publicRow?.copy:translations?copy:undefined;
  board.editions.push({path,url,lang,enabled,status:!s?'Adapter missing':outdated?'Outdated':row?.status??'Bundled draft',title:preview?.title??'',description:preview?.summary??'',missing:s?missingFields(s.original,copy).length+s.gaps.length:0,total:s?Object.keys(s.original).length+s.gaps.length:0,live:visible,eligible:!!search?.eligible&&visible,canonical:search?.canonical??'',alternates:search?.alternates??{}});
 }
}