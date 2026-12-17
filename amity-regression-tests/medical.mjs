import assert from 'node:assert/strict';import {parseObo,ingest,addTerm} from '../amity-medical-index.mjs';import {medicalMatch,urgentMedicalWords} from '../src/lib/amity-medical.ts';
const fixture=`format-version: 1.2
[Term]
id: DOID:1
name: cancer
[Term]
id: DOID:2
name: thyroid carcinoma
is_a: DOID:1 ! cancer
synonym: "thyroid malignancy" EXACT []
synonym: "unrelated term" RELATED []
[Term]
id: DOID:3
name: kidney disease
[Term]
id: DOID:4
name: renal insufficiency
is_a: DOID:3 ! kidney disease
[Term]
id: DOID:5
name: old term
is_obsolete: true
`;
const rows=parseObo(fixture,'DOID'),terms=Object.create(null);ingest(rows,terms);assert.equal(rows.size,4);assert.equal(terms['thyroid malignancy'][1],'cancer care');assert.equal(terms['unrelated term'],undefined);assert.equal(terms['old term'],undefined);addTerm(terms,'سرطان الغدة الدرقية',['disease','cancer care','Q1']);addTerm(terms,'甲状腺癌',['disease','cancer care','Q1']);addTerm(terms,'metformin',['medication','','RXCUI:6809']);const idx={schema:1,terms};
assert.equal(medicalMatch('My grandfather has thyroid carcinoma',idx).specialty,'cancer care');assert.equal(medicalMatch('My grandfather has thyroid carcinoma',null).specialty,'cancer care');assert.equal(medicalMatch('renal insufficiency',idx).specialty,'nephrology');assert.equal(medicalMatch('سرطان الغدة الدرقية',idx).specialty,'cancer care');assert.equal(medicalMatch('我爷爷患有甲状腺癌',idx).specialty,'cancer care');assert.equal(medicalMatch('taking metformin',idx).kind,'medication');assert.equal(medicalMatch('thyroid carcinoma and renal insufficiency',idx).specialty,undefined);assert.equal(medicalMatch('good morning',idx),null);assert.ok(urgentMedicalWords('cannot breathe'));assert.ok(urgentMedicalWords('不能呼吸'));assert.equal(urgentMedicalWords('thyroid carcinoma'),false);console.log('PASS: exact synonym import, ontology ancestor matching, obsolete exclusion, multilingual fixture matching, medication recognition, conflicting specialty handling and urgent examples. No live source calls.');
