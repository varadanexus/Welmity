export const page='hospital-partnerships';
export const stages=['Non-partner','Discussion','Negotiation','Agreement preparation','Agreement execution pending','Active','Suspended','Expired','Terminated'];
export const types=['General medical tourism','Specialty-specific','Procedure-specific','Consultation and second opinion','Diagnostics','Rehabilitation','Strategic','Custom'];
export const models=['Fixed service fee','Percentage','Tiered','Procedure-specific','Package-specific','Consultation fee','Retainer','Hybrid','Custom contractual'];
export const scopes=['Group','Legal entity','Campus','Department','Specialty','Procedure','Package','Doctor'];
export const states=['Draft','Proposed','Counteroffer','Revised','Agreed','Awaiting execution','Rejected','Terminated'];
export const moneyFields=['model','currency','basis','scope','applies','priority','override','fixed','rate','minimum','maximum','tiers','starts','expires','cycle','deadline','tax','taxRate','withholding','included','excluded','cancellation','refund','incentives','adjustments','hospitalExceptions','scopeExceptions','privateNotes','reviewNote','legal','ethics','taxReview'];
export type Fields=Record<string,string>;
export const currencies=['INR','USD','EUR','GBP','AED','OMR','SAR','KWD','BHD','QAR','JPY','SGD','CAD','AUD','CHF','BDT','NPR'];
export function illustrate(f:Fields,amount:string,currency:string){
 if(!currencies.includes(currency)||currency!==f.currency)throw Error('Use the contractual currency. No conversion is available.');
 const digits=['KWD','BHD','OMR'].includes(currency)?3:currency==='JPY'?0:2;
 const zero=BigInt(0),scale=BigInt(1000000);
 function parse(v:string,n=digits){
  if(!/^\d{1,14}(\.\d+)?$/.test(v)||(v.split('.')[1]?.length??0)>n)throw Error('Use non-negative amounts with currency precision and rates with at most four decimal places.');
  const [whole,part='']=v.split('.');return BigInt(whole+part.padEnd(n,'0'));
 }
 const pct=(v:string)=>{const r=parse(v,4);if(r>scale)throw Error('Rates cannot exceed 100%.');return r};
 const fmt=(v:bigint)=>{const raw=v.toString().padStart(digits+1,'0');return currency+' '+(digits?raw.slice(0,-digits)+'.'+raw.slice(-digits):raw)};
 const round=(v:bigint)=>(v+scale/BigInt(2))/scale;
 const base=parse(amount),fixed=parse(f.fixed||'0'),rate=pct(f.rate||'0');
 if(!models.includes(f.model)||!f.basis)throw Error('Specify a model and explicit calculation basis.');
 const hybrid=f.model==='Hybrid',tiered=f.model==='Tiered'||hybrid&&!!f.tiers;
 if(f.model==='Percentage'&&(!f.rate||f.fixed)||f.model==='Tiered'&&(!f.tiers||f.fixed)||tiered&&f.rate||!tiered&&f.tiers||hybrid&&(!f.fixed||!f.rate&&!f.tiers)||!hybrid&&!tiered&&f.model!=='Percentage'&&(!f.fixed||f.rate))throw Error('Use only the parameters for this model. Hybrid needs fixed plus either rate or tiers.');
 let variable=base*rate;const explanation=[`Basis: ${f.basis} · ${fmt(base)}`,`Fixed ${fmt(fixed)}`];
 if(tiered){
  variable=zero;let start=zero;
  const tiers=f.tiers.split(/[,\n]/).map(x=>x.trim());
  if(tiers.length>20)throw Error('Use at most 20 marginal tiers.');
  tiers.forEach((row,i)=>{
   const [limit,r,...extra]=row.split(':').map(x=>x.trim());
   if(extra.length||!r||(limit==='*')!==(i===tiers.length-1))throw Error('Use ascending upper bounds and end with *:rate.');
   const end=limit==='*'?base:parse(limit),p=pct(r);
   if(limit!=='*'&&end<=start)throw Error('Tier bounds must increase.');
   const portion=base>start?(base<end?base:end)-start:zero;
   variable+=portion*p;explanation.push(`${fmt(portion)} at ${r}% through ${limit}`);start=end;
  });
 }else if(f.rate)explanation.push(`${f.rate}% of basis`);
 const low=parse(f.minimum||'0'),high=f.maximum?parse(f.maximum):null;
 if(high!==null&&high<low)throw Error('Maximum must be at least the minimum.');
 const raw=fixed+round(variable),bounded=raw<low?low:high!==null&&raw>high?high:raw;
 const tax=round(bounded*pct(f.taxRate||'0'));
 return [...explanation,`Before adjustments · ${fmt(raw)}`,bounded>raw?`Minimum applied · +${fmt(bounded-raw)}`:bounded<raw?`Maximum applied · −${fmt(raw-bounded)}`:'No limit adjustment',`After limits · ${fmt(bounded)}`,`Additive tax ${fmt(tax)} · ${f.tax||'No other tax assumption'}`,`Exclusions: ${f.excluded||'None specified'}`,fmt(bounded+tax)];
}