export type AmityProvider='cloudflare'|'groq';
export type AmityPolicy={enabled:boolean;cloudflare:boolean;groq:boolean;first_provider:AmityProvider;visitor_cap:number;daily_cap:number;cf_cap:number;groq_cap:number};
export const defaultPolicy:AmityPolicy={enabled:false,cloudflare:true,groq:true,first_provider:'cloudflare',visitor_cap:12,daily_cap:120,cf_cap:48,groq_cap:80};
export function validatePolicy(v:unknown):AmityPolicy|null{
 if(!v||typeof v!=='object'||Array.isArray(v))return null;
 const x=v as Record<string,unknown>;
 if(Object.keys(x).length!==8||Object.keys(x).some(k=>!Object.hasOwn(defaultPolicy,k)))return null;
 if(typeof x.enabled!=='boolean'||typeof x.cloudflare!=='boolean'||typeof x.groq!=='boolean'||(x.first_provider!=='cloudflare'&&x.first_provider!=='groq'))return null;
 for(const [k,max] of [['visitor_cap',12],['daily_cap',120],['cf_cap',48],['groq_cap',80]] as const){const n=x[k];if(typeof n!=='number'||!Number.isInteger(n)||n<1||n>max)return null;}
 return x as AmityPolicy;
}
export function orderedProviders(p:AmityPolicy,available:AmityProvider[]):AmityProvider[]{return p.enabled?[p.first_provider,p.first_provider==='cloudflare'?'groq':'cloudflare'].filter((v):v is AmityProvider=>(v==='cloudflare'||v==='groq')&&p[v]&&available.includes(v)):[];}
