import {signalSearch} from '../../src/lib/server/search-signal';

// Send only a deployment signal; never forward the event or accept URLs.
export default {
 async deploySucceeded({deploy}:{deploy:{id:string;siteId:string;context:string;publishedAt:string|null}}){
  if(deploy.siteId==='02f41e9e-497c-4e0f-ab58-09821a4368ea'&&deploy.context==='production'&&deploy.publishedAt)
   await signalSearch(deploy.id);
 },
};