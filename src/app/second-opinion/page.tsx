import Content from './view';
import {getCareGuides} from '../../lib/catalog-server';
export const dynamic='force-dynamic';
import {searchMetadata} from '../../lib/server/search-policy';
import {SearchGraph} from '../../components/search-graph';
export function generateMetadata(){return searchMetadata('/second-opinion');}
export default async function SearchPage(){return <><Content guides={await getCareGuides()}/><SearchGraph path="/second-opinion"/></>}
