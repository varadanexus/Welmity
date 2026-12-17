import {loadMedicalIndex,medicalMatch} from './amity-medical';
type Match=ReturnType<typeof medicalMatch>;
// Server lookup is permitted only for the explicitly enabled fictional local test.
export async function recognizeMedical(text:string):Promise<Match>{
 if(process.env.NODE_ENV==='development'&&process.env.NEXT_PUBLIC_AMITY_SYNTHETIC_SOCIAL_TEST==='true'){
  try{const r=await fetch('/api/amity-medical-lookup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text}),cache:'no-store',signal:AbortSignal.timeout(5000)});if(r.ok){const v=await r.json();if(v?.available===true){const m=v.match;if(m===null)return null;if(m&&['disease','medication','ambiguous'].includes(m.kind)&&(m.specialty===undefined||typeof m.specialty==='string'))return {kind:m.kind,specialty:m.specialty};}}}catch{/* private browser fallback */}
 }
 return medicalMatch(text,await loadMedicalIndex());
}
