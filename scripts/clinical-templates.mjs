import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

// At configuration time, not in a serverless request. Include rendered guidance outside the row.
const inputs={
 treatments:['components/guide-detail.tsx','lib/care-links.ts'],
 specialities:['lib/specialities.ts','lib/care-links.ts'],
 knowledge:['components/patient-sheet.tsx','components/reading.tsx','components/consultation.tsx'],
};
export const templates=Object.fromEntries(Object.entries(inputs).map(([kind,files])=>{
 const digest=createHash('sha256');
  for(const file of [`app/${kind}/[slug]/page.tsx`,'components/guide-sources.tsx','components/guide-disclaimer.tsx','components/clinical-page.tsx',...files]){
  digest.update(readFileSync(new URL('../src/'+file,import.meta.url),'utf8').replaceAll('\r\n','\n')).update('\0');
 }
 return [kind,digest.digest('hex')];
}));
// Managed editions replace the legacy page body. Metadata, layout and legacy
// templates are not clinical inputs. The exact safety messages are bound per row.
templates.managed=createHash('sha256').update(readFileSync(new URL('../src/components/clinical-copy.tsx',import.meta.url),'utf8').replaceAll('\r\n','\n')).digest('hex');