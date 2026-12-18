// Shared client-side naming rules mirror the existing server validator. No file bytes are changed.
export function splitUploadName(name:string){
 const match=name.match(/\.(pdf|png|jpe?g)$/i);
 return match?{stem:name.slice(0,-match[0].length),extension:match[0]}:{stem:name,extension:''};
}
export function uploadName(stem:string,extension:string,mime:string){
 const name=stem+extension;
 const expected=mime==='application/pdf'?/\.pdf$/i:mime==='image/png'?/\.png$/i:mime==='image/jpeg'?/\.jpe?g$/i:null;
 if(!expected||!expected.test(extension)||!/^\.(pdf|png|jpe?g)$/i.test(extension))return {name,error:'Unsupported file type or extension.'};
 if(!stem.trim()||stem!==stem.trim()||! /^[A-Za-z0-9][A-Za-z0-9 ._()-]{0,119}$/.test(name)||name.includes('..'))return {name,error:'Use 1–120 characters including the extension; start with a letter or number. No paths, double dots or special characters.'};
 return {name,error:''};
}
export type UploadEntry={file:File;stem:string;extension:string};
export function prepareUpload(file:File):UploadEntry{return {file,...splitUploadName(file.name)};}
export function checkUpload(entry:UploadEntry){return uploadName(entry.stem,entry.extension,entry.file.type);}
