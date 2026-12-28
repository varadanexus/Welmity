import {createHash} from 'node:crypto';

// Object property ordering and database column order are not editorial changes.
export function revision(path,record,template){
 if(!template||!record)return undefined;
 const content=JSON.stringify([path,template,record],(_,value)=>value&&typeof value==='object'&&!Array.isArray(value)
   ?Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value);
 return createHash('sha256').update(content).digest('hex');
}