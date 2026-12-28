import {evidence,contentRevision} from '../lib/server/editorial';

export default function GuideSources({path,row}:{path:string;row:object}){
 const record=evidence(path,contentRevision(path,row));
 return <div className="guide-notice">
  <h3>Sources and responsibility</h3>
  <p>WELMITY coordinates international patient services. This is general planning information, not medical advice or a provider endorsement. Ask about fees and referral arrangements before choosing care.</p>
  {record?<p>By {record.author} · Published <time>{record.publishedOn}</time>. Clinical review: {record.reviewer}, {record.qualification} · <time>{record.reviewedOn}</time>. Scope: {record.scope}. {record.disclosure}</p>:<p>Clinical review has not been verified for this guide.</p>}
  <a className="line" href="https://www.cdc.gov/yellow-book/hcp/health-care-abroad/medical-tourism.html">CDC Yellow Book · Medical tourism and safety ↗</a>
  {/continuity|treatments\//.test(path)&&<a className="line" href="https://medlineplus.gov/aftersurgery.html">MedlinePlus · After surgery ↗</a>}
  {/opinion|specialist-review|cancer-care/.test(path)&&<a className="line" href="https://www.cancer.gov/about-cancer/diagnosis-staging/diagnosis/pathology-reports-fact-sheet">National Cancer Institute · Pathology reports and second opinions ↗</a>}
  <p><a className="editorial-link" href="/contact">Report a correction to our team →</a> Include the page title and passage, not personal medical details.</p>
 </div>;
}