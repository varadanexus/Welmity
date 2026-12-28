// Share concurrent public feature checks only. Never cache a response or a submission.
type Flags={activity?:boolean;website?:boolean;enquiries?:boolean;chatEnquiries?:boolean};
let pending:Promise<Flags|null>|undefined;
export function liveStatus(){
 return pending??=fetch('/api/amity-live',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(6000)})
  .then(async response=>response.ok?await response.json() as Flags:null)
  .finally(()=>{pending=undefined});
}