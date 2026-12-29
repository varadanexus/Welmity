import Content from './view';
import {searchMetadata} from '../../lib/server/search-policy';
import {SearchGraph} from '../../components/search-graph';
export function generateMetadata(){return searchMetadata('/faq');}
export default function SearchPage(){return <><Content/><SearchGraph path="/faq"/></>}
