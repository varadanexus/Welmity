import type {Decision} from './authorization-engine';

// Closed semantic vocabulary. Adapters must explicitly map non-secret scalar
// columns into this DTO; never spread an ORM row or alias credentials into it.
const fields=['id','reference','name','organization','status','email','phone','address','personal_id','medical_summary','amount','currency','commercial_terms','hospital_terms','commission','employee_notes','document_label','internal_notes'] as const;
export type Field=typeof fields[number];
export type FieldMode='hidden'|'masked'|'readable'|'editable';
export type FieldPolicy=Readonly<Partial<Record<Field,FieldMode>>>;
const modes:readonly FieldMode[]=['hidden','masked','readable','editable'];
export function fieldMode(key:string,schema:FieldPolicy,policy:FieldPolicy):FieldMode{
 if(!fields.some(f=>f===key)||!Object.hasOwn(schema,key)||!Object.hasOwn(policy,key))return 'hidden';
 const i=Math.min(modes.indexOf(schema[key as Field]!),modes.indexOf(policy[key as Field]!));
 return i<0?'hidden':modes[i];
}
type Scalar=string|number|boolean|null;
const scalar=(v:unknown):v is Scalar=>v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v);
function current(d:Decision){if(!d.allowed||d.expiresAt!==null&&!(Date.now()<d.expiresAt))throw Error('Resource not authorized');}
export function projectFields(d:Decision,row:Readonly<Record<string,unknown>>,schema:FieldPolicy,policy:FieldPolicy){
 current(d);const result:Partial<Record<Field,Scalar>>={};
 for(const f of fields){const mode=fieldMode(f,schema,policy);if(mode==='hidden'||!Object.hasOwn(row,f))continue;
  if(mode==='masked'){result[f]='••••';continue;}
  const v=row[f];if(!scalar(v))throw Error('Non-scalar field projection');result[f]=v;
 }return result;
}
export function mutationFields(d:Decision,input:unknown,schema:FieldPolicy,policy:FieldPolicy){
 current(d);if(!input||typeof input!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(input)))throw Error('Invalid mutation');
 const result:Partial<Record<Field,Scalar>>={};
 for(const k of Reflect.ownKeys(input)){if(typeof k!=='string'||fieldMode(k,schema,policy)!=='editable')throw Error('Mutation field not authorized');
  const prop=Object.getOwnPropertyDescriptor(input,k)!;if(!Object.hasOwn(prop,'value')||!scalar(prop.value))throw Error('Invalid mutation value');result[k as Field]=prop.value;
 }return result;
}