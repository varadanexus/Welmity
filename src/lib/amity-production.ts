// Independent public activation; default off, strict boolean only.
export type PublicControl={enabled:boolean;revision:number};
export function validatePublicControl(value:unknown):PublicControl|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const v=value as Record<string,unknown>;
 return typeof v.enabled==='boolean'&&typeof v.revision==='number'&&Number.isSafeInteger(v.revision)&&v.revision>=0&&v.revision<2147483647?{enabled:v.enabled,revision:v.revision}:null;
}
export function productionCloudAllowed(environment:string|undefined,preview:string|undefined,managed:string|undefined,enabled:boolean){return environment==='production'&&preview==='true'&&managed==='true'&&enabled===true;}
export function publicOriginAllowed(request:Request){return ['https://welmity.com','https://www.welmity.com'].includes(request.headers.get('origin')??'');}
