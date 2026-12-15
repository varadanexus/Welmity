import {randomBytes,scrypt,timingSafeEqual,createHash} from 'node:crypto';
export const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
export const token=()=>randomBytes(32).toString('base64url');
const derive=(p:string,s:Buffer)=>new Promise<Buffer>((resolve,reject)=>scrypt(p,s,64,{N:32768,r:8,p:3,maxmem:64*1024*1024},(e,k)=>e?reject(e):resolve(k)));
export async function hashPassword(p:string){if(p.length<14||Buffer.byteLength(p)>256)throw Error('Password must be 14–256 bytes.');const salt=randomBytes(16);return `scrypt-v1$${salt.toString('hex')}$${(await derive(p,salt)).toString('hex')}`;}
export async function verifyPassword(p:string,h:string){if(Buffer.byteLength(p)>256)return false;const [v,s,k]=h.split('$');if(v!=='scrypt-v1'||!/^[a-f0-9]{32}$/.test(s??'')||!/^[a-f0-9]{128}$/.test(k??''))return false;return timingSafeEqual(await derive(p,Buffer.from(s,'hex')),Buffer.from(k,'hex'));}
export const dummyHash='scrypt-v1$'+'0'.repeat(32)+'$'+'0'.repeat(128);
