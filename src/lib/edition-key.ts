// Stable display-copy identity. Never use translated text as a service or option value.
export function copyKey(value:string){
 let n=2166136261;
 for(const c of value.trim().replace(/\s+/gu,' '))n=Math.imul(n^c.codePointAt(0)!,16777619);
 return 'copy.'+(n>>>0).toString(36);
}