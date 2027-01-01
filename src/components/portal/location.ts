// A route is a hint, never authority. Keep searches, bindings and records out of history.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const preferences:Record<string,RegExp>={status:/^(Draft|Submitted|Correction|Approved|Declined|registered|draft|submitted|suspended|unknown)$/,sort:/^(city|name)$/,layout:/^(table|cards)$/,offset:/^\d{1,5}$/,requestsOffset:/^\d{1,5}$/,historyOffset:/^\d{1,5}$/};
export function portalLocation(){
 const url=new URL(location.href),query:Record<string,string|number>={};
 const workspace=url.searchParams.get('workspace')||/^#workspace=(.+)$/.exec(url.hash)?.[1]||'';
 for(const [k,rule] of Object.entries(preferences)){
  const v=url.searchParams.get(k)||'';
  if(rule.test(v))query[k]=/offset$/i.test(k)?Math.min(10000,Number(v)):v;
 }
 return {id:url.searchParams.get('page')||'dashboard',membership:uuid.test(workspace)?workspace:undefined,query};
}
export function setPortalLocation(id:string,workspace:string|undefined,query:Record<string,unknown>,replace=false){
 const p=new URLSearchParams({page:id});
 if(workspace&&uuid.test(workspace))p.set('workspace',workspace);
 for(const [k,rule] of Object.entries(preferences))if(query[k]&&rule.test(String(query[k])))p.set(k,String(query[k]));
 const next=location.pathname+'?'+p;
 if(next!==location.pathname+location.search+location.hash){
  if(replace)window.history.replaceState(null,'',next);else window.history.pushState(null,'',next);
 }
}