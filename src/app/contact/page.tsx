import SiteShell from '../../components/site-chrome';
import {Head} from '../../components/editorial';
import {DirectoryForm} from '../../components/directory-form';
import {searchMetadata} from '../../lib/server/search-policy';
import {SearchGraph} from '../../components/search-graph';
export function generateMetadata(){return searchMetadata('/contact');}
export default function SearchPage(){return <><Content/><SearchGraph path="/contact"/></>}
function Content(){return <SiteShell><Head title="Get in touch.|We're here to help." body="Enquiries are welcome from every country. Choose Patient care to reach a human coordinator about treatment in India, or ask AMITY a general question. Keep records out of chat and this form. For emergencies, seek local help immediately." label="Contact us" action="Submit enquiry"/><DirectoryForm/></SiteShell>}
