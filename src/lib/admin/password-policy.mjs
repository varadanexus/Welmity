// New account passwords only. Never normalize or apply these rules during sign-in.
export const passwordMinimum=8;
export const passwordByteLimit=256;
export const passwordHelp=`Use at least ${passwordMinimum} characters, including an uppercase letter, a lowercase letter, a number and a special character (such as ! or _). Maximum ${passwordByteLimit} UTF-8 bytes.`;

/** @param {string} value */
export function passwordChecks(value){
 return [
  {label:`${passwordMinimum}+ characters`,met:Array.from(value).length>=passwordMinimum},
  {label:'Uppercase',met:/\p{Lu}/u.test(value)},
  {label:'Lowercase',met:/\p{Ll}/u.test(value)},
  {label:'Number',met:/\p{Nd}/u.test(value)},
  {label:'Special character (!, _ …)',met:/[\p{P}\p{S}]/u.test(value)},
  {label:`At most ${passwordByteLimit} UTF-8 bytes`,met:new TextEncoder().encode(value).length<=passwordByteLimit}
 ];
}
/** @param {unknown} value @returns {value is string} */
export function meetsPasswordPolicy(value){
 return typeof value==='string'&&value.length<=passwordByteLimit&&passwordChecks(value).every(rule=>rule.met);
}