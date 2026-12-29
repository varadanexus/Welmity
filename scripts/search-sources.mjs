import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {publicPaths} from '../src/lib/server/search-config.mjs';

// Source fingerprints, not build timestamps. Keep shared editorial dependencies here.
function template(file){
 const text=readFileSync(new URL('../src/'+file,import.meta.url),'utf8').replaceAll('\r\n','\n');
 // The localized image description is maintained outside the editable translation
 // document. Preserve the existing source bytes for this exact binding only.
 return file==='components/editorial.tsx'?text.replace("import {useStoryAlt} from './story-alt';\n",'').replace('alt={useStoryAlt(name)}','alt=""'):text;
}
const dependencies={
 '/':['components/premium-home.tsx','lib/family-questions.ts','components/editorial.tsx','lib/cms-fields.ts'],
 '/about':['lib/cms-fields.ts','components/editorial.tsx'], '/services':['lib/cms-fields.ts'],
  '/faq':['components/questions.tsx','lib/patient-faq.ts'], '/knowledge':['lib/knowledge.ts','components/clinical-page.tsx','components/reading-index.tsx'],
  '/treatments':['lib/specialities.ts','components/patient-experience.tsx','components/catalog-explorer.tsx','components/clinical-page.tsx'], '/destinations':['lib/public-catalog.ts','components/catalog-explorer.tsx','components/destination-directory.tsx','lib/server/edition-fields.ts'],
 '/destinations/india':['lib/public-catalog.ts','components/guide-detail.tsx'],
};
export const sources=Object.fromEntries(publicPaths.map(path=>{
 const route=path==='/destinations/india'?'/destinations/[slug]':path==='/'?'':path;
 const hash=createHash('sha256');
 for(const file of ['lib/server/content-batches.json','lib/concierge-guide.ts','lib/amity-conversion.ts','lib/amity-live.ts','components/amity-live-knowledge.tsx','components/email.tsx','lib/india-cities.ts','lib/server/clinical-public.ts'])hash.update(readFileSync(new URL('../src/'+file,import.meta.url),'utf8').replaceAll('\r\n','\n')).update('\0');
 for(const file of ['lib/server/page-drafts.ts','lib/translation.ts','lib/website-intake.ts','components/search-graph.tsx','lib/server/search-schema.ts','lib/server/search-policy.ts','lib/server/search-overrides.ts','lib/specialities.ts','lib/patient-faq.ts','lib/public-catalog.ts','lib/knowledge.ts','lib/family-questions.ts']){
  hash.update(template(file)).update('\0');
 }
 const views=['/about','/our-approach','/why-india','/contact','/services','/partners','/faq','/how-it-works','/second-opinion','/travel-support'];
 const shared=['edition-body','edition-context','amity-live-enquiry','welmity-concierge','choice','preferences','patient-experience','patient-contact','directory-form','questions','reading','reading-index','patient-sheet','planning-tools','builder','converter','india-story','india-quotes','public-page','editorial','catalog-explorer'];
 for(const file of [...(views.includes(path)?[`app${path}/view.tsx`]:[]),...shared.map(name=>`components/${name}.tsx`),'components/patient-sheet.css','lib/server/edition-inventory.json','lib/server/page-fields.ts','lib/server/edition-data.ts','lib/edition-key.ts','lib/server/edition-fields.ts','lib/website-request.ts','lib/enquiry-context.ts','lib/amity-language.ts']){
  hash.update(template(file)).update('\0');
 }
 for(const file of [`app${route}/page.tsx`,'lib/site-navigation.ts','lib/contacts.ts','components/site-chrome.tsx','components/public-language.tsx','components/edition-controls.tsx','components/edition-direction.css','components/edition.css','app/[lang]/[[...parts]]/page.tsx','lib/server/shell-words.ts','lib/server/translation-source.ts','lib/server/cms-drafts.ts',...(dependencies[path]??[])]){
  hash.update(template(file)).update('\0');
 }
 return [path,hash.digest('hex')];
}));