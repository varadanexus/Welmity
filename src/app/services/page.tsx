import Content from './view';
import {getPublicCms} from '../../lib/cms-server';
export const dynamic='force-dynamic';
import {searchMetadata} from '../../lib/server/search-policy';
import {SearchGraph} from '../../components/search-graph';
export function generateMetadata(){return searchMetadata('/services');}
export default async function SearchPage(){return <><Content cms={await getPublicCms()}/><SearchGraph path="/services"/></>}
