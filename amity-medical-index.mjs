// Build-time only. Never pass visitor text to these data sources.
export const normalize=s=>String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
const roots=new Map(Object.entries({
 'cancer':'cancer care','malignant neoplasm':'cancer care','carcinoma':'cancer care','malignant tumor':'cancer care','malignant tumour':'cancer care',
 'cardiovascular system disease':'cardiac care','heart disease':'cardiac care','cardiac disease':'cardiac care',
 'musculoskeletal system disease':'orthopaedics','bone disease':'orthopaedics','joint disease':'orthopaedics',
 'gastrointestinal system disease':'gastroenterology','digestive system disease':'gastroenterology','liver disease':'gastroenterology',
 'nervous system disease':'neurosciences','neurological disorder':'neurosciences','neurological disease':'neurosciences',
 'kidney disease':'nephrology','renal disease':'nephrology','eye disease':'eye care','ocular disease':'eye care',
 'urinary system disease':'urology','skin disease':'dermatology','dental disease':'dental care','tooth disease':'dental care','infertility':'fertility care'
}));
export function parseObo(text,prefix){
 const rows=new Map();let r=null;const save=()=>{if(r&&r.id?.startsWith(prefix+':')&&r.name&&!r.obsolete)rows.set(r.id,r);};
 for(const line of text.split(/\r?\n/)){if(line.startsWith('[')){save();r=line==='[Term]'?{parents:[],synonyms:[],wikidata:[]}:null;continue;}if(!r)continue;
  if(line.startsWith('id: '))r.id=line.slice(4).trim();else if(line.startsWith('name: '))r.name=line.slice(6).trim();else if(line.startsWith('is_obsolete: true'))r.obsolete=true;
  else if(line.startsWith('is_a: '))r.parents.push(line.slice(6).split(/\s/)[0]);
  else if(line.startsWith('synonym: ')){const m=line.match(/^synonym: "((?:\\.|[^"\\])*)" EXACT\b/);if(m)r.synonyms.push(m[1].replace(/\\(["\\])/g,'$1'));}
  else if(line.startsWith('xref: ')){const m=line.match(/^xref: (?:Wikidata|WIKIDATA|wikidata):(Q\d+)\b/);if(m)r.wikidata.push(m[1]);}
 }save();return rows;
}
export function specialtyFor(row,rows){
 // Nearest explicitly mapped ancestor; ties spanning specialties are deliberately unresolved.
 let layer=[row.id],seen=new Set();while(layer.length){const next=[],hits=new Set();for(const id of layer){if(seen.has(id))continue;seen.add(id);const r=rows.get(id);if(!r)continue;const root=roots.get(normalize(r.name));if(root)hits.add(root);next.push(...r.parents);}if(hits.size)return hits.size===1?[...hits][0]:'';layer=next;}return '';
}
const generic=new Set(['disease','disorder','syndrome','condition','pain','infection','injury','cancer care','normal','other','unknown','acute','chronic','cold','flu','aids','herpes','as','at','in','it','is','or','and','the','no','yes','can','good','fine','help','care','hi','hello','okay','ok','thanks','thank you']);
export function addTerm(index,term,entry){const k=normalize(term);if(!k||(k.length<4&&!(/[^\x00-\x7F]/.test(k)&&k.length>=2))||k.length>160||generic.has(k)||/^\d+$/.test(k))return;const old=index[k];if(!old){index[k]=entry;return;}if(old[0]!==entry[0]||old[1]!==entry[1]){ // Never confidently map conflicting vocabularies.
 if(old[0]===entry[0]&&old[0]==='disease'&&(!old[1]||!entry[1])){index[k]=old[1]?old:entry;}else index[k]=['ambiguous','',old[2]];
 }}
export function ingest(rows,index){const mapped=[];for(const row of rows.values()){const s=specialtyFor(row,rows);const e=['disease',s,row.id];for(const term of [row.name,...row.synonyms])addTerm(index,term,e);if(s)mapped.push({...row,specialty:s});}return mapped;}
