export type BatchDocument={id:string;name:string;folder_id:string;subfolder_id?:string|null;status:string};
type Request=(action:string,body:Record<string,unknown>)=>Promise<unknown>;
// No automatic retry: each copy has a separate reservation; a failed or uncertain response stops the sequence.
export async function runDocumentBatch(docs:BatchDocument[],kind:'copy'|'move',folder:string,subfolder:string|null,request:Request,newId:()=>string,signal:AbortSignal,progress:(done:number,total:number)=>void=()=>{}){
 let completed=0,skipped=0;const seen=new Set<string>();
 if(!folder||!docs.length||docs.some(d=>d.status!=='ready'||!d.id||seen.has(d.id)||!seen.add(d.id)))throw Error('Select distinct verified documents and a destination.');
 for(const doc of docs){if(signal.aborted)return {completed,skipped,failure:'Batch interrupted. Review registry before retrying.'};if(kind==='move'&&doc.folder_id===folder&&(doc.subfolder_id??null)===subfolder){skipped++;progress(completed+skipped,docs.length);continue;}
  const copying=kind==='copy',operationId=copying?newId():doc.id;
  try{const raw=await request(copying?'drive-document-copy':'drive-document-move',{id:doc.id,expectedName:doc.name,expectedFolder:doc.folder_id,expectedSubfolder:doc.subfolder_id??null,targetFolder:folder,targetSubfolder:subfolder,...(copying?{operationId}:{})});const v=raw as {id?:string;folder_id?:string;subfolder_id?:string|null;status?:string};if(!v||v.id!==operationId||v.folder_id!==folder||v.subfolder_id!==subfolder||(copying&&v.status!=='ready'))throw Error('Operation not verified.');completed++;progress(completed+skipped,docs.length);}
  catch(e){return {completed,skipped,failure:`Stopped at ${doc.name}: ${e instanceof Error?e.message:'Request failed.'} Reference ${operationId}. Inspect registry/history before retrying; no later files were submitted.`};}
 }
 return {completed,skipped};
}
