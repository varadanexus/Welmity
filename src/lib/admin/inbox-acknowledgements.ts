// Serialize writes with the next read, including across poll restarts. Do not
// cancel a submitted write: it may already be committing on the server.
export function createInboxAcknowledgements(){
 let writing:Promise<void>|undefined;
 return function forConversation(conversationId:string){
  const seen=new Set<string>();
  return {
   observe(messageId:string){
    if(seen.has(messageId))return false;
    seen.add(messageId);
    return true;
   },
   async flush(canWrite:()=>boolean,write:(conversationId:string,ids:string[])=>Promise<void>){
    while(writing)await writing;
    if(!conversationId||!canWrite()||!seen.size)return;
    const ids=[...seen].slice(0,100);
    writing=(async()=>{
     try{
      await write(conversationId,ids);
      for(const id of ids)seen.delete(id);
     }catch{/* A later poll retries the same IDs; the write is idempotent. */}
    })();
    try{await writing;}finally{writing=undefined;}
   }
  };
 };
}