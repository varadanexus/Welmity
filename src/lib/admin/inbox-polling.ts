// Serial, bounded polling for private inbox reads. Never performs a mutation.
export const INBOX_POLL_MS=8000;
export const INBOX_TIMEOUT_MS=15000;
export class InboxReadError extends Error{
 readonly status:number;
 constructor(message:string,status:number){super(message);this.status=status;}
}
type Options<T>={
 canPoll:()=>boolean;
 read:(signal:AbortSignal)=>Promise<T>;
 onResult:(value:T)=>void;
 onError:(error:unknown)=>void;
 onSettled:()=>void;
 interval?:number;
 timeout?:number;
};
export function startInboxPolling<T>(options:Options<T>){
 const interval=options.interval??INBOX_POLL_MS;
 let stopped=false,active:AbortController|null=null,waiting:ReturnType<typeof setTimeout>|undefined,failures=0;
 function schedule(delay=interval){
  if(stopped)return;
  clearTimeout(waiting);
  waiting=setTimeout(()=>void run(),delay);
 }
 async function run(){
  if(stopped||active)return;
  if(!options.canPoll()){schedule();return;}
  clearTimeout(waiting);
  const ac=new AbortController();
  active=ac;
  const timeout=setTimeout(()=>ac.abort(),options.timeout??INBOX_TIMEOUT_MS);
  try{
   const result=await options.read(ac.signal);
   if(!stopped&&!ac.signal.aborted&&options.canPoll()){
    failures=0;options.onResult(result);
   }
  }catch(error){
   if(!stopped&&options.canPoll()){
    failures=Math.min(3,failures+1);
    options.onError(ac.signal.aborted?new Error('Inbox refresh timed out.'):error);
   }
  }finally{
   clearTimeout(timeout);
   active=null;
   if(!stopped){
    options.onSettled();
    schedule(interval*2**failures);
   }
  }
 }
 let lastWake=0;
 function wake(){
  if(stopped||active||!options.canPoll())return;
  // Coalesce the focus + visibilitychange pair without losing a pending refresh.
  const now=Date.now();
  if(now-lastWake<Math.min(interval,350)){schedule(Math.min(interval,350));return;}
  lastWake=now;
  void run();
 }
 function stop(){
  stopped=true;
  clearTimeout(waiting);
  active?.abort();
 }
 wake();
 return {wake,stop};
}
