import GuideDisclaimer from './guide-disclaimer';
import {emergency} from '../lib/specialities';

export default function GuideSources({path,row}:{path:string;row:object}){
 return <div className="guide-notice">
  <h3>Sources and responsibility</h3>
  <GuideDisclaimer/>
  <p>{emergency}</p>
  <a className="line" href="https://www.cdc.gov/yellow-book/hcp/health-care-abroad/medical-tourism.html">CDC Yellow Book · Medical tourism and safety ↗</a>
  {/continuity|treatments\//.test(path)&&<a className="line" href="https://medlineplus.gov/aftersurgery.html">MedlinePlus · After surgery ↗</a>}
  {/opinion|specialist-review|cancer-care/.test(path)&&<a className="line" href="https://www.cancer.gov/about-cancer/diagnosis-staging/diagnosis/pathology-reports-fact-sheet">National Cancer Institute · Pathology reports and second opinions ↗</a>}
  <p><a className="editorial-link" href="/contact">Report a correction to our team →</a> Include the page title and passage, not personal medical details.</p>
 </div>;
}