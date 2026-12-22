import SiteShell from '../../components/site-chrome';
import {Head} from '../../components/editorial';
import {DirectoryForm} from '../../components/directory-form';
export const metadata={title:'Contact us | WELMITY'};
export default function Page(){return <SiteShell><Head title="Get in touch.|We're here to help." body="Whether you're planning treatment, seeking a second opinion or exploring a partnership, our team can help. Choose Patient care to speak to a dedicated patient coordinator." label="Contact us" action="Submit enquiry"/><DirectoryForm/></SiteShell>}
