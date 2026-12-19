export function normalizeDirectoryPhone(
 value:unknown
):string|null{
 if(typeof value!=='string')return null;

 const phone=value.trim().replace(/[() .-]/g,'');

 if(!/^\+[1-9]\d{7,14}$/.test(phone))
  return null;

 return phone;
}

export function directoryPhoneMatches(
 first:unknown,
 second:unknown
):boolean{
 const a=normalizeDirectoryPhone(first);
 const b=normalizeDirectoryPhone(second);

 return a!==null&&b!==null&&a===b;
}
