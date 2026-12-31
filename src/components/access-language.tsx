import {siblings} from '@/lib/server/search-entities';
import {EnglishPicker} from './edition-controls';

// Access forms are English-only. Offer published website editions, not localized login URLs.
export default async function AccessLanguage({path}:{path:string}){
 const editions=await siblings('/').catch(()=>[]);
 const links=Object.fromEntries(editions.filter(e=>e.translationGroup==='/'&&e.locale).map(e=>[e.locale!,e.path]));
 return <EnglishPicker links={{...links,en:path}}/>;
}