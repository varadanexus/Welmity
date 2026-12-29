import {citations,type Copy} from '../lib/clinical';
import {eligibility,emergency} from '../lib/specialities';

export default function ClinicalCopy({copy,restricted}:{copy:Copy;restricted:boolean}){
 return <article style={{maxWidth:'76ch',overflowWrap:'anywhere'}}>
  <h1>{copy.title}</h1><p className="lead">{copy.summary}</p>
  <aside><strong>{emergency}</strong>{restricted&&<p>{eligibility}</p>}</aside>
  {copy.body.split(/\n\s*\n/).map((p,i)=><p key={i} style={{whiteSpace:'pre-line'}}>{p}</p>)}
  <h2>Sources and responsibility</h2>
  <p>WELMITY facilitates care arrangements, not medical treatment. This guide is general information, not individual medical advice or a provider endorsement. Discuss decisions with your treating clinician.</p>
  <ol>{citations(copy.sources).map((r,i)=><li key={i}>{r?<a href={r.href} rel="noreferrer">{r.name} ↗</a>:'Invalid reference'}</li>)}</ol>
  <p>Review scope: {copy.scope}</p><p>Disclosures: {copy.disclosure}</p>
 </article>;
}