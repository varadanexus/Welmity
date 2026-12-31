type Fields=Record<string,any>;
export function compose(g:Fields,p:Fields,terms:string){
 const people=(g.signatories||[]).map((x:Fields)=>`${x.identity||'Name pending'} · ${x.authority||'Capacity pending'}`).join('\n');
 const values:Record<string,string>={company:g.legal_entity||'Company pending',hospital:g.hospital||'Hospital pending',branch:g.branch_name||'—',counterparty:g.counterparty_entity||'Counterparty pending',commercial:terms,effective:g.effective||'Date pending',expires:g.expires||'Open',signatories:people};
 const resolve=(s:string)=>s.replace(/\{\{(\w+)\}\}/g,(raw,k:string)=>Object.hasOwn(values,k)?values[k]:raw);
 const clauses=[g.scope,p.obligations,p.clauses].filter(Boolean).join('\n\n');
 return [`${g.reference||'Working draft'} · R${Number(g.revision||0)+1} · ${g.agreement_type} ${p.custom||''}`,`${values.company} / ${values.counterparty}`,`${values.hospital} · ${values.branch} · ${g.partner||'—'}`,`${values.effective} — ${values.expires} · Notice: ${Number(p.notice||0)} days`,resolve(g.scope||''),resolve(p.obligations||''),clauses.includes('{{commercial}}')?'':terms,resolve(p.clauses||''),clauses.includes('{{signatories}}')?'':people].filter(Boolean).join('\n\n');
}
export const paperStyle=`.wl-paper{background:white;color:#15324a;text-align:left;font:12pt/1.55 Georgia,serif;padding:5%;overflow-wrap:anywhere}.wl-paper .brand{font:700 18pt system-ui;letter-spacing:.16em;border-bottom:3px solid #b99952;padding-bottom:12px;margin-bottom:20px;color:#0a3552}.wl-paper .brand span{color:#08736e}.wl-paper h2,.wl-paper h3{color:#075f61;font:700 14pt/1.4 system-ui;break-after:avoid;margin:1.2em 0 .45em}.wl-paper h2{font-size:17pt}.wl-paper p{white-space:pre-wrap;margin:.55em 0;orphans:3;widows:3}.wl-paper .term{background:#eff7f7;border-left:3px solid #08736e;padding:5px 12px;break-inside:avoid}.wl-paper .signature{margin:22px 0;break-inside:avoid;border-top:1px solid #b99952;padding-top:8px}.wl-paper .line{margin-top:38px;border-top:1px solid #456;max-width:340px;font:10pt system-ui}.wl-paper small{font:10pt system-ui}.wl-paper .clause{padding-left:1.7em;text-indent:-1.7em}@media print{@page{size:A4;margin:19mm 17mm}.wl-paper{padding:0;font-size:11pt}.wl-paper h2,.wl-paper h3{break-after:avoid-page}body{margin:0;background:white}}`;
const escape=(v:unknown)=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const inline=(s:string)=>escape(s).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>');
// Only fixed tags and escaped text. The stored signing payload is never replaced.
export function paper(body:string,people:Fields[]=[],digest='',receipts:Fields[]=[],proof?:Fields){
 const signatures=people.map(x=>`${x.identity} · ${x.authority}`),seen=new Set<string>();
 const content=body.split('\n').map((raw,i)=>{
  const line=raw.trim();if(!line)return '';
  if(signatures.includes(line)){
   if(seen.has(line))return '';seen.add(line);
   const n=signatures.indexOf(line),decision=receipts.find(r=>r.slot===n&&r.state==='Signed');
   return `<div class="signature"><strong>${escape(line)}</strong>${decision?`<p>Electronic acceptance · ${escape(decision.decided)} · ${escape(decision.evidence?.verification)}</p><small>${escape(decision.evidence?.consent)}</small>`:proof?.signed?.[n]?.signedOn?`<p>Recorded signing date · ${escape(proof.signed[n].signedOn)}</p>`:'<div class="line">Signature &amp; date</div>'}</div>`;
  }
  if(!i||/^#{1,6}\s/.test(line)||/^Commercial V\d+/.test(line))return `<h${i?3:2}>${inline(line.replace(/^#{1,6}\s+/,''))}</h${i?3:2}>`;
  const term=/^([a-zA-Z]+): (.*)$/.exec(line);
  if(term)return `<p class="term"><strong>${escape(term[1])}:</strong> ${inline(term[2])}</p>`;
  return `<p class="${/^\d+[.)]/.test(line)?'clause':''}">${inline(line.replace(/^[-*] /,'• '))}</p>`;
 }).join('');
 return `<div class="wl-paper"><div class="brand">WEL<span>MITY</span></div>${content}${digest?`<small>Signing text · SHA-256 · ${escape(digest)}</small>`:''}${proof?`<h3>Execution record</h3><p>${escape(proof.method)} · ${escape(proof.reference)} · V${escape(proof.version)}</p><p>${escape(proof.source)}</p><small>Evidence SHA-256 · ${escape(proof.sha256)}</small>`:''}</div>`;
}