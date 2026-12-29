'use client';
import {useCopy} from '../../components/edition-context';
import SiteShell from '../../components/site-chrome';
import {Head} from '../../components/editorial';
import {DirectoryForm} from '../../components/directory-form';
export default function Content(){
 const tr=useCopy();
return <SiteShell><Head title={tr("Get in touch.|We're here to help.")} body={tr("Enquiries are welcome from every country. Choose Patient care to reach a human coordinator about treatment in India, or ask AMITY a general question. Keep records out of chat and this form. For emergencies, seek local help immediately.")} label={tr("Contact us")} action={tr("Submit enquiry")}/><DirectoryForm/></SiteShell>}
