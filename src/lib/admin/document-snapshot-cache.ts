// Non-confidential document registry metadata only. Every request must authenticate before using this cache.
export const DOCUMENT_SNAPSHOT_TTL_MS=30_000;
export class DocumentSnapshotCache<T>{
 private entry:{key:string;value:T;until:number}|undefined;
 private generation=0;
 private readonly now:()=>number;
 constructor(now:()=>number=Date.now){this.now=now;}
 invalidate(){this.entry=undefined;this.generation++;}
 async read(key:string,force:boolean,load:()=>Promise<T>):Promise<T>{
  if(!force&&this.entry?.key===key&&this.now()<this.entry.until)return this.entry.value;
  const g=this.generation;const result=await load();
  if(this.generation===g)this.entry={key,value:result,until:this.now()+DOCUMENT_SNAPSHOT_TTL_MS};
  return result;
 }
}
export const documentSnapshotCache=new DocumentSnapshotCache<unknown>();
