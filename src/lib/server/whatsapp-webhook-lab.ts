// Offline laboratory only: no caller-provided key, URL, raw body or live request.
import {createHmac,timingSafeEqual} from 'node:crypto';
const LAB_URL='https://example.invalid/api/welmity-whatsapp-webhook';
const LAB_KEY='WELMITY_OFFLINE_FIXTURE_NOT_A_PROVIDER_SECRET';
const LAB_FORM={Fixture:'acknowledged',TestReference:'WA-CT-000000000000'} as const;
function sign(url:string,fields:Record<string,string>){const input=url+Object.keys(fields).sort().map(k=>k+fields[k]).join('');return createHmac('sha1',LAB_KEY).update(input).digest();}
export function runWebhookSignatureLab(){
 const actual=sign(LAB_URL,LAB_FORM);
 const valid=timingSafeEqual(actual,Buffer.from('2825e8d0e627de4573915fe3ceb2d878d41ce14a','hex'));
 const wrongBody=!timingSafeEqual(actual,sign(LAB_URL,{...LAB_FORM,Fixture:'callback_requested'}));
 const wrongUrl=!timingSafeEqual(actual,sign(LAB_URL+'/other',LAB_FORM));
 return {validFixture:valid,tamperedFixtureRejected:wrongBody,wrongUrlRejected:wrongUrl,liveValidation:false as const};
}
// This intentionally is NOT a production signature validator. The actual endpoint is disabled.
