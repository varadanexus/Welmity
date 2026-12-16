// Server-side identifier validation. Mobile numbers are contact metadata only.
const usernamePattern=/^[a-z][a-z0-9._-]{2,39}$/;
const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function normalizeUsername(v:unknown):string|null {
 if(v===undefined||v===null||v==='')return null;
 if(typeof v!=='string')throw new Error('Invalid username.');
 const value=v.trim().toLowerCase(); if(!value)return null;
 if(!usernamePattern.test(value))throw new Error('Username must start with a letter and contain 3–40 letters, numbers, dots, underscores or hyphens.');
 return value;
}
export function normalizeMobile(v:unknown):string|null {
 if(v===undefined||v===null||v==='')return null;
 if(typeof v!=='string')throw new Error('Invalid mobile number.');
 const value=v.trim(); if(!value)return null;
 if(!/^\+[1-9]\d{7,14}$/.test(value))throw new Error('Enter a valid international mobile number including its country code.');
 return value;
}
export function normalizeLoginIdentifier(v:unknown):string {
 if(typeof v!=='string'||v.length>254)throw new Error('Invalid credentials.');
 const value=v.trim().toLowerCase();
 if(value.includes('@')?emailPattern.test(value):usernamePattern.test(value))return value;
 throw new Error('Invalid credentials.');
}
