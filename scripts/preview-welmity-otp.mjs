import {readFile,writeFile} from 'node:fs/promises';
import {buildEmailOtp,EMAIL_LOGO_URL} from '../src/lib/server/messaging.ts';
// Preview only. Resolve the CID locally for browser preview; real email uses inline_images. No credentials or network needed.
const {htmlbody}=buildEmailOtp('123456');
const logo=await readFile(new URL('../public/brand/welmity-email-logo.png',import.meta.url));
const preview=htmlbody.replace(EMAIL_LOGO_URL,`data:image/png;base64,${logo.toString('base64')}`);
await writeFile('welmity-otp-preview.html',preview,'utf8');
console.log('Created welmity-otp-preview.html — fictional preview only; no message sent.');
