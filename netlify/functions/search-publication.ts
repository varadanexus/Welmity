import {dispatchSearch} from '../search-runtime/dispatch';

// Platform-verified event only. No fetch handler or caller-supplied URLs.
export default {
 async deploySucceeded({deploy,site}:{deploy:{id:string;siteId:string;context:string;branch:string|null;publishedAt:string|null};site:{id:string}}){
  if(site.id==='02f41e9e-497c-4e0f-ab58-09821a4368ea'&&deploy.siteId===site.id&&deploy.context==='production'&&deploy.branch==='main'&&deploy.publishedAt)
   await dispatchSearch(deploy.id,Date.now()+27000);
 },
};