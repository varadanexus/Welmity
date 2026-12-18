export type QuickView='all'|'favorites'|'recent'|'frequent';
export const STAR_BATCH_MAX=50;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export function starRequest(value:unknown):{ids:string[];starred:boolean}|null {
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const b=value as Record<string,unknown>;
 if(Object.keys(b).sort().join(',')!=='action,ids,starred'||b.action!=='drive-document-star'||typeof b.starred!=='boolean'||!Array.isArray(b.ids)||b.ids.length<1||b.ids.length>STAR_BATCH_MAX||b.ids.some(id=>typeof id!=='string'||!uuid.test(id))||new Set(b.ids).size!==b.ids.length)return null;
 return {ids:[...b.ids].sort(),starred:b.starred};
}
export type QuickEntry={id:string;status:string;starred_at?:string|null;last_accessed_at?:string|null;access_count?:number};
export function quickEntries<T extends QuickEntry>(view:QuickView,all:T[],lists?:Partial<Record<Exclude<QuickView,'all'>,T[]>>):T[]{
 if(view==='all')return all;
 return (lists?.[view]??[]).filter(d=>d.status==='ready'&&(view==='favorites'?!!d.starred_at:!!d.last_accessed_at&&Number(d.access_count)>0));
}
