'use client';
import {useCopy} from '../../components/edition-context';
import {ContentLink} from '../../components/edition-context';
import SiteShell from '../../components/site-chrome';
import {Head} from '../../components/editorial';
import {Questions} from '../../components/questions';
export default function Content(){
 const tr=useCopy();
return <SiteShell><Head label={tr("Frequently asked questions")} title={tr("Questions on your mind?|We're here to help.")} body={tr("Planning treatment abroad? Find answers about appointments in India, estimates, travel and follow-up. A coordinator can clarify arrangements; ask your clinician about medical decisions.")}/>
 <section className="wrap duo"><div><h2>{tr("Can I ask about care in India from abroad?")}</h2><p>{tr("Yes. WELMITY accepts enquiries worldwide. A coordinator can help request an appointment or a written estimate. The hospital confirms availability and its clinicians advise on care.")}</p><ContentLink plain className="line" href="/services">{tr("How patient coordination works →")}</ContentLink></div>
 <div><h2>{tr("What can I prepare without sending records?")}</h2><p>{tr("Start with questions for your specialist, check what each hospital estimate includes and agree who will arrange follow-up at home. No account is needed to use these resources.")}</p><ContentLink plain className="line" href="/knowledge/second-opinion-checklist">{tr("Questions for a second opinion →")}</ContentLink><ContentLink plain className="line" href="/knowledge/understand-written-estimates">{tr("Comparison worksheet →")}</ContentLink><ContentLink plain className="line" href="/knowledge/continuity-of-care">{tr("Discharge checklist →")}</ContentLink></div></section><Questions/></SiteShell>}
