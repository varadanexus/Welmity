import {countryDialCodes} from '../components/country-dial-codes';
import {parsePhoneNumberFromString,type CountryCode} from 'libphonenumber-js';

type Country=readonly [string,string,string];
const countryByCallingCode=(code:string):Country|undefined=>countryDialCodes.filter(c=>code.startsWith(c[2])).sort((a,b)=>b[2].length-a[2].length)[0];
const countryByIso=(iso:string):Country|undefined=>countryDialCodes.find(c=>c[0]===iso);
const clean=(raw:string)=>raw.trim().replace(/[\s().-]/g,'').replace(/^00/,'+');
function parsed(raw:string,code=''){
 const value=clean(raw);
 if(!value)return undefined;
 const country=countryByCallingCode(code);
 const defaultCountry=countryByIso(country?.[0]??'')?.[0] as CountryCode|undefined;
 return parsePhoneNumberFromString(value,defaultCountry);
}
export function patientNumber(raw:string,code=''){
 const value=clean(raw);
 if(!value)return value;
 const phone=parsed(value,code);
 return phone?.number??(value.startsWith('+')||!code?value:code+value.replace(/^0/,''));
}
export function validMobile(value:string){
 if(!/^\+[1-9]\d{1,14}$/.test(value))return false;
 const phone=parsed(value);
 return !!phone?.isValid();
}
export function nationalDisplay(number:string,code:string){
 const phone=parsed(number,code);
 return phone?.formatNational()??number;
}