import PremiumHome from '../components/premium-home';
import {getPublicCms} from '../lib/cms-server';
export const dynamic='force-dynamic';
import {searchMetadata} from '../lib/server/search-policy';
import {SearchGraph} from '../components/search-graph';
export async function generateMetadata(){
 const metadata=await searchMetadata('/');
 if(!['active','suspended'].includes(process.env.WELMITY_SEARCH_BUILD||''))return metadata;
 const token=(value?:string)=>value&&/^[A-Za-z0-9_+=/-]{8,256}$/.test(value)?value:undefined;
 const google=token(process.env.WELMITY_GOOGLE_VERIFICATION);
 const bing=token(process.env.WELMITY_BING_VERIFICATION);
 return {...metadata,verification:{google,other:bing?{'msvalidate.01':bing}:undefined}};
}
export default function SearchPage(){return <><Content/><SearchGraph path="/"/></>}
async function Content(){return <PremiumHome cms={await getPublicCms()}/>}
