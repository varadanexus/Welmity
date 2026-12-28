// Local documentation generation only: no database, network, private data or approvals.
import {writeFileSync} from 'node:fs';
import {specialties} from '../src/lib/public-catalog.ts';
import {specialities} from '../src/lib/specialities.ts';
import {articles} from '../src/lib/knowledge.ts';
import {origin} from '../src/lib/server/search-config.mjs';
import {templates} from './clinical-templates.mjs';
import {revision} from '../src/lib/server/revision.mjs';

const knowledge={
 'prepare-for-specialist-review':['Consultation clinician + records/privacy lead','Records, secure transfer, translation and timing'],
 'second-opinion-checklist':['Specialist clinician','Alternatives, urgency and questions'],
 'questions-before-medical-travel':['Travel medicine clinician + documentation lead','Travel readiness, carrier and official entry guidance'],
 'understand-written-estimates':['Clinical services lead + hospital billing specialist','Scope, missing fees and estimate limits'],
 'continuity-of-care':['Discharge clinician + pharmacist','Medicines, handover, travel and escalation'],
 'verify-provider-credentials':['Clinical governance + credentialing lead','Registers, branch privileges and patient safety'],
};
const lines=['# WELMITY · clinical review register','',
 'Local source inventory, not live publication confirmation. All entries pending at preparation. T = treatment catalogue snapshot (remote publication required); S = speciality; K = knowledge. S/K also need explicit publication and verification. Emergency entries remain excluded regardless of sign-off.',
 '', 'E = missing verified author, original publication date, qualified reviewer identity/credentials, review date, signed scope, disclosure and matching revision. F = verify or add field-specific sources; general travel references do not establish speciality guidance.',
 '', 'References shown: [CDC](https://www.cdc.gov/yellow-book/hcp/health-care-abroad/medical-tourism.html), [NLM](https://medlineplus.gov/aftersurgery.html), [NCI](https://www.cancer.gov/about-cancer/diagnosis-staging/diagnosis/pathology-reports-fact-sheet). Other labels identify official links on the guide. None is a WELMITY endorsement.',
 '', 'Refresh with `node scripts/clinical-register.mjs` using Node 24 after source changes. Compare the full SHA-256 with the exact published projection before recording evidence in `src/lib/server/editorial.ts`. Different remote records require their own revision and review. Do not copy patient data here.',
 '', '| URL | Title | Review scope | Sources | Missing | Expertise | Revision |','|---|---|---|---|---|---|---|'];
for(const [kind,rows] of Object.entries({treatments:specialties,specialities,knowledge:articles})){
 for(const row of rows){
  const path=`/${kind}/${row.slug}`,title=row.name??row.title;
  const [expert,scope]=kind==='knowledge'?knowledge[row.slug]:[`${title} clinician`,kind==='treatments'?'Options, limitations, recovery and travel':row.urgent?'Emergency routing only':`Scope, referral and safety${row.restricted?', eligibility and restrictions':''}`];
  const refs=row.urgent?[]:['CDC'];
  if(/continuity|treatments\//.test(path))refs.push('NLM');
  if(/opinion|specialist-review|cancer-care/.test(path))refs.push('NCI');
  if(row.slug==='verify-provider-credentials')refs.push('NMC/NABH/NABL');
  if(row.slug==='questions-before-medical-travel')refs.push('Indian visa portal');
  const code=kind==='knowledge'?'K':kind==='specialities'?'S':'T';
  lines.push(`| ${origin}${path} | ${title} | ${scope} | ${refs.join(', ')||'None'} | ${code}, E, F | ${expert} | \`${revision(path,row,templates[kind])}\` |`);
 }
}
writeFileSync(new URL('../docs/WELMITY_CLINICAL_REVIEW.md',import.meta.url),lines.join('\n')+'\n');