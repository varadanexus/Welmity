// G10.3: bounded metadata inventory, advisory review only. No provider or registry mutations.
import {ROOT,DRIVE,folderMap,googleDriveMetadata} from './drive-connectivity';
import {publicFolders,organizationCategories} from './drive-documents';
import {retentionReview,type RetentionRow,type RetentionState} from './document-retention';
export const scanLimit=100;
const folderMime='application/vnd.google-apps.folder';
const idOk=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9_-]{10,160}$/.test(v);
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export type ScanLocation={departmentId:string;departmentName:string;subfolderId:string|null;subfolderName:string|null};
export type ScanObject={object_id:string;document_id:string;drive_id:string;name:string;mime:string;sha256:string;size_bytes:number;status:string;kind:'current'|'historical';created_at:string|Date;parent_status:string;inactive_at:string|Date|null;folder_id:string;subfolder_name:string|null;unresolved_count:number;mismatch:boolean};
export function scanLocation(department:unknown,subfolder:unknown,rows:{drive_id:string;folder_name:string;department_id:string}[]):ScanLocation|null{
 const d=publicFolders().find(f=>f.id===department);if(!d)return null;
 if(subfolder===null)return {departmentId:d.id,departmentName:d.name,subfolderId:null,subfolderName:null};
 if(!idOk(subfolder)||subfolder===ROOT||folderMap.some(f=>f[1]===subfolder))return null;
 const x=rows.find(r=>r.department_id===d.id&&r.drive_id===subfolder);if(!x||!organizationCategories(d.id).some(c=>x.folder_name===c||x.folder_name.startsWith(c+' - ')&&/^[A-Z]{2,8}-[0-9]{1,12}$/.test(x.folder_name.slice(c.length+3))))return null;
 return {departmentId:d.id,departmentName:d.name,subfolderId:x.drive_id,subfolderName:x.folder_name};
}
export async function inventory(token:string,loc:ScanLocation,request:typeof fetch){
 const fields='id,name,mimeType,parents,driveId,trashed,size,sha256Checksum';
 const get=(id:string)=>googleDriveMetadata(token,'files/'+id,{supportsAllDrives:'true',fields},request);
 const verify=(v:Record<string,unknown>,id:string,name:string,parent:string|null)=>{if(v.id!==id||v.driveId!==DRIVE||v.mimeType!==folderMime||v.trashed!==false||v.name!==name||parent!==null&&(!Array.isArray(v.parents)||v.parents.length!==1||v.parents[0]!==parent))throw Error('Folder hierarchy changed.');};
 const root=await get(ROOT);if(typeof root.name!=='string'||root.name.toLowerCase()!=='welmity')throw Error('Root mismatch.');verify(root,ROOT,root.name,null);
 verify(await get(loc.departmentId),loc.departmentId,loc.departmentName,ROOT);
 const parent=loc.subfolderId??loc.departmentId;
 if(loc.subfolderId)verify(await get(parent),parent,loc.subfolderName!,loc.departmentId);
 const v=await googleDriveMetadata(token,'files',{q:`'${parent}' in parents and trashed = false`,corpora:'drive',driveId:DRIVE,includeItemsFromAllDrives:'true',supportsAllDrives:'true',pageSize:String(scanLimit),fields:'nextPageToken,incompleteSearch,files('+fields+')'},request);
 if(v.incompleteSearch===true||v.nextPageToken||!Array.isArray(v.files)||v.files.length>scanLimit)throw Error('Incomplete or oversized folder inventory.');
 const ids=new Set<string>();const files:Record<string,unknown>[]=[];
 for(const f of v.files){if(!obj(f)||!idOk(f.id)||ids.has(f.id)||f.driveId!==DRIVE||f.trashed!==false||!Array.isArray(f.parents)||f.parents.length!==1||f.parents[0]!==parent||typeof f.mimeType!=='string')throw Error('Invalid folder inventory.');ids.add(f.id);files.push(f);}
 return files;
}
export function reconciliation(rows:ScanObject[],files:Record<string,unknown>[],knownIds:readonly string[],state:RetentionState,now:Date){
 const seen=new Set<string>(),map=new Map(files.map(f=>[f.id,f])),known=new Set(knownIds);const duplicates=new Map<string,number>();
 for(const r of rows){if(seen.has(r.drive_id)||!Number.isSafeInteger(Number(r.size_bytes))||Number(r.size_bytes)<1)throw Error('Invalid registry inventory.');seen.add(r.drive_id);const k=r.sha256+':'+Number(r.size_bytes);duplicates.set(k,(duplicates.get(k)??0)+1);}
 const result=rows.map(r=>{const f=map.get(r.drive_id);const match=!!f&&f.name===r.name&&f.mimeType===r.mime&&typeof f.size==='string'&&/^\d+$/.test(f.size)&&Number(f.size)===Number(r.size_bytes)&&f.sha256Checksum===r.sha256;
 const metadata=r.mismatch?'registry-conflict':!f?'not-visible-in-expected-folder':match?'metadata-match':'metadata-mismatch';
 const held=state.holds.some(h=>h.id===r.document_id);const unresolved=r.unresolved_count>0||!['ready','archived','recycled'].includes(r.parent_status)||!['ready','archived','recycled'].includes(r.status);
 const reviewRow:RetentionRow={id:r.document_id,name:r.name,folder_id:r.folder_id,subfolder_name:r.subfolder_name,status:r.parent_status,inactive_at:r.inactive_at,historical_count:r.kind==='historical'?1:0,oldest_historical:r.kind==='historical'?r.created_at:null,unresolved_count:r.unresolved_count};
 const rev=retentionReview(state,reviewRow,now,true);const due=r.kind==='historical'?rev.historicalDue:rev.currentDue;
 const review=held?'legal-hold':unresolved?'unresolved':metadata!=='metadata-match'?'verification-required':r.kind==='historical'?rev.historicalReview:rev.currentReview;
 const eligible=review==='review-due';
 return {id:r.object_id,documentId:r.document_id,name:r.name,kind:r.kind,status:r.status,metadata,review,due,bytes:Number(r.size_bytes),duplicate:(duplicates.get(r.sha256+':'+Number(r.size_bytes))??0)>1,eligible,held};});
 const unmatched=files.filter(f=>!seen.has(String(f.id)));
 return {rows:result,summary:{registered:rows.length,visibleObjects:files.length,notVisible:result.filter(r=>r.metadata==='not-visible-in-expected-folder').length,mismatched:result.filter(r=>r.metadata==='metadata-mismatch'||r.metadata==='registry-conflict').length,unregisteredFiles:unmatched.filter(f=>f.mimeType!==folderMime&&!known.has(String(f.id))).length,registeredElsewhere:unmatched.filter(f=>f.mimeType!==folderMime&&known.has(String(f.id))).length,unscannedFolders:unmatched.filter(f=>f.mimeType===folderMime).length,duplicateIndicators:result.filter(r=>r.duplicate).length,reviewDue:result.filter(r=>r.eligible).length,reviewBytes:result.reduce((s,r)=>s+(r.eligible?r.bytes:0),0),held:result.filter(r=>r.held).length}};
}
