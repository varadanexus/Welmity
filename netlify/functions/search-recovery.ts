import {signalSearch} from '../../src/lib/server/search-signal';

// Recovery only. Normal publication signals run after commit or successful deploy.
export const config={schedule:'17 */6 * * *'};
export default async function recover(_:Request,context:{deploy?:{context:string;published:boolean;id:string}}){
 if(process.env.WELMITY_INDEXNOW!=='enabled')return;
 const deploy=context.deploy;
 if(deploy?.published&&deploy.context==='production')await signalSearch(deploy.id);
}