import {findKnowledge,type Catalog,type DirectoryTopic,type SearchScope} from './amity-knowledge';
export type DirectoryHelp={message:string;kind:'empty'|'unavailable'};
const assistance='We’re here to help you explore the next steps. Contact WELMITY for further assistance with finding suitable healthcare options.';
export function directoryAssistance(catalog:Catalog|null,status:'loading'|'ready'|'unavailable',topics:DirectoryTopic[],question:string,scope?:SearchScope):DirectoryHelp|null{
 const types=topics.filter(t=>t==='hospitals'||t==='doctors');
 if(!types.length||status==='loading')return null;
 if(!catalog||status==='unavailable')return {kind:'unavailable',message:assistance};
 const results=types.map(t=>findKnowledge(catalog,t,question,scope));
 if(results.some(x=>!x.available))return {kind:'unavailable',message:assistance};
 if(results.some(x=>!x.rows.length))return {kind:'empty',message:assistance};
 return null;
}
