// For newly chosen external credentials only. Never transform passwords at sign-in.
export function externalPasswordChecks(value:string){
 return [
  {label:'At least 10 characters',met:Array.from(value).length>=10},
  {label:'Uppercase letter',met:/\p{Lu}/u.test(value)},
  {label:'Lowercase letter',met:/\p{Ll}/u.test(value)},
  {label:'Number',met:/\p{Nd}/u.test(value)},
  {label:'Special character (e.g. ! or _)',met:/[\p{P}\p{S}]/u.test(value)},
  {label:'At most 256 UTF-8 bytes',met:new TextEncoder().encode(value).length<=256}
 ];
}

export function validExternalPassword(value:unknown):value is string{
 return typeof value==='string'&&externalPasswordChecks(value).every(rule=>rule.met);
}