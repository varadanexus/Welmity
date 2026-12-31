export type BudgetSnapshot={ok:true;month:string;revision:number;cap:number|null;template:number|null;freeform:number|null;templates:number;freeforms:number;otp?:number;used:number|null;};
const num=(v:unknown,max=Number.MAX_SAFE_INTEGER):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=max;
export const validMonth=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])-01$/.test(v);
export function validBudget(v:unknown):v is BudgetSnapshot{
 if(!v||typeof v!=='object')return false;
 const b=v as BudgetSnapshot;
 if(b.otp!==undefined&&!num(b.otp,b.templates))return false;
 if(b.ok!==true||!validMonth(b.month)||!num(b.revision,2147483647)||!num(b.templates)||!num(b.freeforms))return false;
 if(b.revision===0)return b.cap===null&&b.template===null&&b.freeform===null&&b.used===null;
 return num(b.cap,1000000000)&&num(b.template,10000000)&&b.template>0&&num(b.freeform,10000000)&&b.freeform>0&&num(b.used)&&b.used===b.template*b.templates+b.freeform*b.freeforms;
}
export function parseBudgetInput(v:string,maximum:number,minimum=0):number|null{
 if(!/^\d{1,6}(\.\d{1,4})?$/.test(v.trim()))return null;
 const [whole,frac='']=v.trim().split('.');
 const value=Number(whole)*10000+Number(frac.padEnd(4,'0'));
 return num(value,maximum)&&value>=minimum?value:null;
}
export function budgetStatus(b:BudgetSnapshot):'Not configured'|'Paused'|'Limit reached'|'Warning'|'Within budget'{
 if(b.cap===null||b.used===null)return 'Not configured';
 if(b.cap===0)return 'Paused';
 if(b.used+Math.min(b.template!,b.freeform!)>b.cap)return 'Limit reached';
 if(b.used*100>=b.cap*80)return 'Warning';
 return 'Within budget';
}
