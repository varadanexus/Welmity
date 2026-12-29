import {dispatchSearch} from '../search-runtime/dispatch';

// Recovery only. No request data is used to authorize delivery.
export const config={schedule:'17 */6 * * *'};
export default async function recover(_:Request,context:{site?:{id:string};deploy?:{context:string;published:boolean;id:string}}){
 if(process.env.WELMITY_INDEXNOW!=='enabled')return;
 const deploy=context.deploy;
 if(context.site?.id==='02f41e9e-497c-4e0f-ab58-09821a4368ea'&&deploy?.published===true&&deploy.context==='production')await dispatchSearch(deploy.id,Date.now()+27000);
}