import CatalogShell from '../../components/catalog-shell';
import {DestinationDirectory} from '../../components/destination-directory';
import {editionFields} from '../../lib/server/edition-fields';
import {searchMetadata} from '../../lib/server/search-policy';
import {SearchGraph} from '../../components/search-graph';
export function generateMetadata(){return searchMetadata('/destinations');}
export default function SearchPage(){return <><Content/><SearchGraph path="/destinations"/></>}
function Content(){return <CatalogShell active="destinations"><DestinationDirectory lang="en" t={editionFields('en','/destinations')}/></CatalogShell>}
