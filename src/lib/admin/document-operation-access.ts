// Intersection with the installed per-folder/per-mailbox policy, never a substitute for it.
export const documentExplicit='document_ops.explicit';
const operations=['list','download','star','rename','copy','move','email-scope','email-send','incoming-scope','incoming-messages','incoming-list','incoming-download','incoming-save','version-scope','version-list','version-download','version-activate','transfer-scope','write-scope','subfolder-transfer-list','subfolder-copy','subfolder-move','subfolder-write-list','subfolder-create','lifecycle-list'] as const;
const uploadSelectors=['document-delegated-upload','document-delegated-version-upload','document-delegated-subfolder-upload'] as const;
const selectors=new Map<string,string>([...operations.map(op=>['drive-delegated-'+op,'document_ops.'+op] as const),...uploadSelectors.map(s=>[s,'document_ops.'+s.slice('document-delegated-'.length)] as const)]);
const lifecycle=new Set(['archive','recycle','restore']);
export const documentGrants=[documentExplicit,...selectors.values(),...Array.from(lifecycle,op=>'document_ops.'+op)];
export const documentOperations=documentGrants.filter(k=>k!==documentExplicit).map(k=>k.slice('document_ops.'.length));
const needs:Record<string,string[]>={
 'email-send':['email-scope','download'], 'incoming-messages':['incoming-scope'], 'incoming-list':['incoming-messages'],
 'incoming-download':['incoming-list'],'incoming-save':['incoming-list','write-scope'],
 'version-list':['version-scope'],'version-download':['version-list','download'],'version-upload':['version-list'],'version-activate':['version-list'],
 move:['transfer-scope'],copy:['transfer-scope'],upload:['write-scope'],rename:['write-scope'],
 'subfolder-copy':['subfolder-transfer-list'],'subfolder-move':['subfolder-transfer-list'],
 'subfolder-create':['subfolder-write-list'],'subfolder-upload':['subfolder-write-list'],restore:['lifecycle-list']
};
export function documentDependencies(id:string){
 const op=id.slice('document_ops.'.length);
 const required=new Set(op==='list'?[]:['list']);
 for(const key of needs[op]??[])required.add(key);
 for(const key of required)for(const parent of needs[key]??[])required.add(parent);
 return [documentExplicit,...Array.from(required,k=>'document_ops.'+k)];
}
export type DocumentResource={kind:string;id:string;department:string|null;child:string|null;ends:string|null;active:boolean};
export type DocumentAuthority={mode:'none'|'assigned'|'full';generation:string|null;active:boolean;ends:string|null;operations:string[];resources:DocumentResource[]};
export function documentLocation(scope:DocumentAuthority,department:string,child:string|null=null,id?:string){
 return scope.active&&(scope.mode==='full'||scope.mode==='assigned'&&scope.resources.some(x=>x.active&&x.department===department&&(
  x.kind==='folder'||x.kind==='subfolder'&&x.child===child||x.kind==='document'&&x.child===child&&x.id===id)));
}
export function documentOperation(selector:unknown,operation?:unknown):string|null{
 if(typeof selector!=='string')return null;
 if(selector==='drive-delegated-lifecycle-change'&&typeof operation==='string'&&lifecycle.has(operation))return 'document_ops.'+operation;
 return selectors.get(selector)??(selector.startsWith('drive-delegated-')||selector.startsWith('document-delegated-')?'unregistered':null);
}
export function allowedDocumentOperation(a:{permissions:string[];is_owner:boolean;must_change_password:boolean;qa_account?:boolean},op:string){
 if(a.must_change_password||a.qa_account||!documentGrants.includes(op)||op===documentExplicit)return false;
 return a.is_owner||!a.permissions.includes(documentExplicit)||a.permissions.includes(op)&&documentDependencies(op).every(k=>a.permissions.includes(k));
}