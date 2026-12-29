'use client';
import {useCopy} from '../../components/edition-context';
import {ContentLink} from '../../components/edition-context';
import SiteShell from '../../components/site-chrome';
import {Head,Features} from '../../components/editorial';
import {DirectoryForm} from '../../components/directory-form';
export default function Content(){
 const tr=useCopy();
return <SiteShell><Head title={tr("Together, we can bring healthcare closer.")} body={tr("Join WELMITY in building a global network of healthcare providers, institutions and service partners committed to making healthcare more accessible across borders.")} label={tr("Partnerships")} action={tr("Become a partner")}/><section className="wrap section"><ContentLink plain className="editorial-link" href="#opportunities">{tr("Explore partnership opportunities →")}</ContentLink><h2>{tr("Why partner with WELMITY?")}</h2><Features rows={[["globe","International patient engagement opportunities"],["heart","Doctor-founded healthcare platform"],["people","Dedicated partnership coordination"],["message","Structured patient communication"],["eye","Transparent collaboration framework"],["shield","Long-term business relationships"]]}/></section><DirectoryForm business/><section className="wrap section"><details className="fold"><summary>{tr("Does an enquiry establish an affiliation?")}</summary>{tr("No. Verification and a separate agreement are needed. An enquiry does not approve a listing, grant access or guarantee referrals, patient volumes or returns.")}</details><details className="fold"><summary>{tr("What should our proposal include?")}</summary>{tr("Describe your scope, location and authorised representative. Keep patient details out of all business proposals.")}</details></section></SiteShell>}
