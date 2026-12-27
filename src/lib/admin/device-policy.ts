import {productionTotp} from './security-environment';
import {createHash} from 'node:crypto';
export const deviceCookie='welmity_admin_recognized_device';
export const deviceLifetime=30*24*60*60;
export function devicesEnabled(env:Record<string,string|undefined>){return productionTotp(env)&&(env.WELMITY_ADMIN_SESSION_CENTRE_ENABLED??'true')==='true'&&(env.WELMITY_ADMIN_DEVICES_ENABLED??'true')==='true'||env.NODE_ENV==='development'&&env.WELMITY_ADMIN_ORIGIN==='http://localhost:3000'&&env.WELMITY_ADMIN_MFA_ENFORCEMENT_ENABLED==='true'&&env.WELMITY_ADMIN_SESSION_CENTRE_ENABLED==='true'&&env.WELMITY_ADMIN_DEVICES_ENABLED==='true';}
export function deviceDigest(user:string,raw:unknown){return typeof raw==='string'&&/^[A-Za-z0-9_-]{43}$/.test(raw)?createHash('sha256').update('welmity-recognized-device-v1:'+user+':'+raw).digest('hex'):null;}
export function deviceName(raw:unknown){if(typeof raw!=='string')return null;const value=raw.trim();return value.length>0&&value.length<=60&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(value)?value:null;}
export function deviceId(raw:unknown):raw is string{return typeof raw==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(raw);}
