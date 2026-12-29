'use client';
import {useCopy,useEdition} from './edition-context';
import {ContentLink} from './edition-context';
import {Choice} from './choice';
import {useEffect,useState} from 'react';
import {countryDialCodes} from './country-dial-codes';
export const codes='INR USD EUR GBP AED SAR OMR KWD QAR BHD BDT MVR NGN KES TZS GHS ETB IQD ZAR CAD AUD SGD MYR AFN ALL AMD ANG AOA ARS AWG AZN BAM BBD BGN BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CDF CHF CLF CLP CNH CNY COP CRC CUP CVE CZK DJF DKK DOP DZD EGP ERN FJD FKP FOK GEL GGP GIP GMD GNF GTQ GYD HKD HNL HRK HTG HUF IDR ILS IMP IRR ISK JEP JMD JOD JPY KGS KHR KID KMF KRW KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MWK MXN MZN NAD NIO NOK NPR NZD PAB PEN PGK PHP PKR PLN PYG RON RSD RUB RWF SBD SCR SDG SEK SHP SLE SLL SOS SRD SSP STN SYP SZL THB TJS TMT TND TOP TRY TTD TVD TWD UAH UGX UYU UZS VES VND VUV WST XAF XCD XCG XDR XOF XPF YER ZMW ZWG ZWL'.split(' ');
export function suggest(country:string){
 const iso=countryDialCodes.find(c=>c[1].toLowerCase()===country.trim().toLowerCase())?.[0];
 if(!iso)return '';
 for(const [currency,regions] of Object.entries({EUR:'AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK BG',XOF:'BJ BF CI GW ML NE SN TG',XAF:'CM CF TD CG GQ GA',USD:'US EC SV TL',CHF:'CH LI',AUD:'AU NR',ZAR:'ZA',GBP:'GB',CNY:'CN',XCD:'AG DM GD KN LC VC'}))if(regions.split(' ').includes(iso))return currency;
 return codes.find(c=>c.startsWith(iso))||'';
}
export function currencyChoices(lang='en'){const names=new Intl.DisplayNames(lang,{type:'currency'});return codes.map(value=>({value,label:value+' — '+(names.of(value)??value)}))}
export function Currency({value,set,label='Preferred currency',named=false}:{value:string;set:(v:string)=>void;label?:string;named?:boolean}){
 const tr=useCopy(),lang=useEdition()?.lang;
 return <label>{tr(label)}<Choice label={label} value={value} onChange={set} name={named?label:undefined} required={named} options={currencyChoices(lang)}/></label>
}
export function Converter({source,amount,country='',target}:{source?:string;amount?:string;country?:string;target?:string}){
 const tr=useCopy(),edition=useEdition(),preview=edition?.preview,locale=edition?.lang??'en-GB';

 const [input,enter]=useState(''),[base,change]=useState('INR'),[manual,set]=useState<string|null>(null);
 const from=source??base,to=target??manual??(suggest(country)||(from==='INR'?'USD':'INR')),raw=amount??input,key=from+':'+to;
 const [result,save]=useState<{key:string;factor:number;updated:number;stale:boolean}>();
 const valid=codes.includes(from)&&codes.includes(to),same=from===to,ready=raw!==''&&Number.isFinite(+raw)&&+raw>=0;
 useEffect(()=>{
  if(preview)return;
  if(process.env.NODE_ENV!=='development'||!ready||!valid||same)return;
  const abort=new AbortController();
  const load=()=>fetch(`/api/indicative-rate?from=${from}&to=${to}`,{signal:abort.signal,credentials:'omit',referrerPolicy:'no-referrer'}).then(r=>r.ok?r.json():null).then(v=>{if(!abort.signal.aborted)save({...v,key})}).catch(()=>{if(!abort.signal.aborted)save(undefined)});
  void load();const timer=setInterval(load,3600000);return()=>{abort.abort();clearInterval(timer)};
 },[from,to,key,ready,valid,same,preview]);
 // The pair endpoint is approved for development only. Never relabel a value as converted.
 if(process.env.NODE_ENV!=='development')return <p className="wide">{tr("Live conversion is unavailable. Amounts stay in their original currency.")}</p>;
 const factor=same?1:result?.key===key?result.factor:0;
 return <div className="fx wide"><div className="inputs">{amount===undefined&&<label>{tr("Your estimate")}<input type="number" min="0" step="any" value={input} onChange={e=>enter(e.target.value)}/></label>}{!source&&<Currency label={tr("From")} value={base} set={change}/>}{!target&&<Currency label={tr("View in")} value={to} set={set}/>}</div>
 <output aria-live="polite">{ready&&(valid&&factor?new Intl.NumberFormat(locale,{style:'currency',currency:to,currencyDisplay:'code'}).format(+raw*factor):tr('Rate unavailable. Original amount retained.'))}</output>
 <small>{ready&&!same&&valid&&factor&&result?`${result.stale?tr('Last available')+' · ':''}${tr('Indicative exchange rate updated')} ${new Date(result.updated).toLocaleDateString(locale,{timeZone:'UTC',dateStyle:'medium'})}. `:''}{tr("Bank rates and charges may differ.")} <ContentLink plain rel="noreferrer" href="https://www.exchangerate-api.com">{tr("Rates By Exchange Rate API")}</ContentLink></small></div>
}
