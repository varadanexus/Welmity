import {createHmac} from 'node:crypto';
export function mobileVerificationEnabled(nodeEnv:string|undefined,origin:string,feature:string|undefined,delivery:string|undefined){
 return nodeEnv==='development'&&origin==='http://localhost:3000'&&feature==='true'&&delivery==='true';
}
export function eligibleMobile(mobile:string|null,allowed:string|undefined,owner:boolean):mobile is string {
 return !owner&&typeof mobile==='string'&&/^\+[1-9]\d{7,14}$/.test(mobile)&&!/^\+120255501\d{2}$/.test(mobile)&&mobile===allowed;
}
export function mobileOtpDigest(key:string,id:string,user:string,sessionHash:string,mobile:string,code:string){
 const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
 if(!/^[A-Za-z0-9_-]{43}$/.test(key)||Buffer.from(key,'base64url').length!==32||!/^\d{6}$/.test(code)||!uuid.test(id)||!uuid.test(user)||! /^[a-f0-9]{64}$/.test(sessionHash)||!/^\+[1-9]\d{7,14}$/.test(mobile))throw Error('Invalid OTP configuration or input');
 return createHmac('sha256',Buffer.from(key,'base64url')).update(JSON.stringify(['welmity-admin-mobile-v1',id,user,sessionHash,mobile,code])).digest('hex');
}
