// Intersection with the installed per-folder/per-mailbox policy, never a substitute for it.
export const documentExplicit='document_ops.explicit';
const operations=['list','download','star','rename','copy','move','email-scope','email-send','incoming-scope','incoming-messages','incoming-list','incoming-download','incoming-save','version-scope','version-list','version-download','version-activate','transfer-scope','write-scope','subfolder-transfer-list','subfolder-copy','subfolder-move','subfolder-write-list','subfolder-create','lifecycle-list'] as const;
const uploadSelectors=['document-delegated-upload','document-delegated-version-upload','document-delegated-subfolder-upload'] as const;
const selectors=new Map<string,string>([...operations.map(op=>['drive-delegated-'+op,'document_ops.'+op] as const),...uploadSelectors.map(s=>[s,'document_ops.'+s.slice('document-delegated-'.length)] as const)]);
const lifecycle=new Set(['archive','recycle','restore']);
export const documentGrants=[documentExplicit,...selectors.values(),...Array.from(lifecycle,op=>'document_ops.'+op)];
export function documentOperation(selector:unknown,operation?:unknown):string|null{
 if(typeof selector!=='string')return null;
 if(selector==='drive-delegated-lifecycle-change'&&typeof operation==='string'&&lifecycle.has(operation))return 'document_ops.'+operation;
 return selectors.get(selector)??(selector.startsWith('drive-delegated-')||selector.startsWith('document-delegated-')?'unregistered':null);
}
export function allowedDocumentOperation(a:{permissions:string[];is_owner:boolean;must_change_password:boolean;qa_account?:boolean},op:string){
 return !a.must_change_password&&!a.qa_account&&(a.is_owner||!a.permissions.includes(documentExplicit)||op!=='unregistered'&&a.permissions.includes(op));
}