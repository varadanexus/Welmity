import {NextResponse} from 'next/server';
import {randomUUID} from 'node:crypto';
import {freeBindingMatches} from '../../../lib/admin/amity-free-binding';
import {readManagedPolicy,reserveAmityAttempt} from '../../../lib/admin/amity-admin';
import {orderedProviders} from '../../../lib/admin/amity-policy';
import {readPersonality} from '../../../lib/admin/amity-personality-db';
import {personalityInstruction} from '../../../lib/admin/amity-personality';
import {sandboxOwner} from '../../../lib/admin/amity-sandbox-auth';
import {parseSandboxHeaders} from '../../../lib/amity-sandbox-settings';
import {recordPerformance} from '../../../lib/admin/amity-performance-db';
import {sample,type Sample} from '../../../lib/amity-performance';
import {categoryTransition} from '../../../lib/amity-followup';
import {topics} from '../../../lib/concierge-guide';
import {MODEL,cleanDraft,localRequest,parseInput} from '../../../lib/amity-ai-preview';
import {createRouter,type Provider,type Turn} from '../../../lib/amity-cloud-chat';
import {readNavigationJson,cloudPreviewAllowed} from '../../../lib/amity-safety-request';
import {enterpriseRoute} from '../../../lib/admin/amity-enterprise-db';
import {readPublicControl} from '../../../lib/admin/amity-production-db';
import {productionCloudAllowed,publicOriginAllowed} from '../../../lib/amity-production';
// AMITY_CLOUD_V1: category-only navigation, managed quotas in both environments.
export const runtime='nodejs';
const routeAI=createRouter();
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:Request){
 const production=process.env.NODE_ENV==='production';
 if(production){if(process.env.WELMITY_AMITY_MESSAGING!=='true'||!publicOriginAllowed(request)||!productionCloudAllowed(process.env.NODE_ENV,process.env.WELMITY_CONCIERGE_AI,process.env.AMITY_MANAGED_POLICY,(await readPublicControl())?.enabled===true))return reply({mode:'guide'},404);}
 else if(!cloudPreviewAllowed(process.env.NODE_ENV,process.env.WELMITY_CONCIERGE_AI,process.env.AMITY_MANAGED_POLICY)||!localRequest(request))return reply({mode:'guide'},404);
 const sandboxRequested=request.headers.has('x-amity-sandbox')||request.headers.has('x-amity-personality');
 const sandbox=sandboxRequested?parseSandboxHeaders(request.headers):null;
 if(sandboxRequested&&(!sandbox||!await sandboxOwner(request)))return reply({mode:'guide',reason:'sandbox-access-denied'},403);
 let value:unknown;try{value=await readNavigationJson(request);}catch{return reply({mode:'guide'},400);}
 const input=parseInput(value);
 if(!input)return reply({mode:'guide',reason:'category-only'},400);
 // AMITY_SAFETY_V1: raw social turns are never sent to providers, even in sandbox.
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,cfToken=process.env.CLOUDFLARE_AI_TOKEN,groqToken=process.env.GROQ_API_KEY;
 let providers:Provider[]=[];
 if(process.env.WELMITY_AI_FREE_PLAN_CONFIRMED==='true'&&account&&/^[a-f0-9]{32}$/i.test(account)&&cfToken)providers.push('cloudflare');
 if(process.env.AMITY_GROQ_FREE_CONFIRMED==='true'&&groqToken)providers.push('groq');
 const managed=process.env.AMITY_MANAGED_POLICY==='true';
 if(managed){const policy=await readManagedPolicy();if(!policy?.enabled)return reply({mode:'guide',reason:'managed-policy-disabled'});providers=orderedProviders(policy,providers);}
 if(sandbox&&sandbox.provider!=='auto')providers=providers.filter(p=>p===sandbox.provider);
 const enterpriseOrder=await enterpriseRoute(providers,sandbox?'sandbox':'preview',production||!!sandbox&&sandbox.provider!=='auto');
 if(!enterpriseOrder)return reply({mode:'guide',reason:'enterprise-paused-or-unavailable'});
 // Account-level billing evidence must be reviewed before adding an entry.
 // Model discovery, environment flags and application budgets are insufficient.
 const groqModel='qwen/qwen3.8-27b';
 const authorized=(p:Provider)=>p==='cloudflare'
  ?freeBindingMatches(p,MODEL,account,cfToken)
  :freeBindingMatches(p,groqModel,process.env.AMITY_GROQ_ORGANIZATION_ID,groqToken);
 providers=enterpriseOrder.filter(authorized);
 if(!providers.length)return reply({mode:'guide',reason:'configuration'},503);
 const visitor=request.headers.get('cookie')?.match(/(?:^|;\s*)amity_preview_id=([a-f0-9-]{36})(?:;|$)/i)?.[1]??randomUUID();
 const personality=sandbox?.personality??await readPersonality();
 const key=input?JSON.stringify(['guide-v3',input.topic,input.previous??null,topics[input.topic].answer,personality,sandbox?'sandbox:'+sandbox.provider:'public']):null;
 const baseSystem=/* category-only */'You are AMITY AI, a healthcare website navigation assistant. Write a friendly short paraphrase of the approved public guide in English under 55 words. Preserve limitations and uncertainty. No new facts, prices, providers, commitments, clinical advice, URLs or markdown. This is a local unreviewed draft, not medical advice.'; // approved guide prompt only
 const system=baseSystem+' '+personalityInstruction(personality,false)+(input?categoryTransition(input.topic,input.previous):'');
 const turns:Turn[]=[{role:'user',content:`Approved public guide: ${topics[input.topic].answer}`}];
 let successfulProvider:Provider|null=null;
 const samples:Sample[]=[];const routerStarted=performance.now();
 const result=await routeAI(key,visitor,providers,async p=>{
  if(!await (production?(sandbox?reserveAmityAttempt(visitor,p,true,true):reserveAmityAttempt(visitor,p,true)):reserveAmityAttempt(visitor,p)))return {text:null};
  if(!authorized(p))return {text:null};
  const isCF=p==='cloudflare';const providerStarted=performance.now();
  try{
   const r=await fetch(isCF?`https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`:'https://api.groq.com/openai/v1/chat/completions',{
    method:'POST',headers:{Authorization:`Bearer ${isCF?cfToken:groqToken}`,'Content-Type':'application/json'},cache:'no-store',signal:AbortSignal.timeout(8000),
    body:JSON.stringify({model:isCF?MODEL:groqModel,messages:[{role:'system',content:system},...turns],max_completion_tokens:240,temperature:0.35,stream:false,...(isCF?{chat_template_kwargs:{enable_thinking:false},store:false}:{reasoning_effort:'none'})})
   });
   if(!r.ok){samples.push(sample(p,'http_error',performance.now()-providerStarted));const retry=Number(r.headers.get('retry-after'));return {text:null,cooldownMs:r.status===429?Math.min(86400000,Math.max(60000,Number.isFinite(retry)?retry*1000:60000)):r.status===401||r.status===403?3600000:30000};}
   const d=await r.json() as {choices?:Array<{message?:{content?:unknown}}>};
   const text=cleanDraft(d.choices?.[0]?.message?.content);if(text)successfulProvider=p;samples.push(sample(p,text?'accepted':'rejected',performance.now()-providerStarted));return {text};
  }catch{samples.push(sample(p,'network_error',performance.now()-providerStarted));return {text:null,cooldownMs:30000};}
 });
 samples.push(sample('router',result.source,performance.now()-routerStarted));
 if(managed&&!production)await recordPerformance(sandbox?'sandbox':'preview',samples); // existing test analytics remain isolated
 if(managed&&production)await recordPerformance(sandbox?'live_sandbox':'production',samples);
 if(production&&(await readPublicControl())?.enabled!==true)return reply({mode:'guide'},404);
 const payload=result.text?({mode:'ai-preview',topic:input.topic,draft:result.text,source:result.source}):{mode:'guide',reason:result.source==='limit'?'local-limit':'provider-unavailable'};
 const response=reply(sandbox?{...payload,source:result.source,provider:successfulProvider}:payload);
 response.cookies.set('amity_preview_id',visitor,{httpOnly:true,sameSite:'strict',path:'/',maxAge:86400,secure:production});return response;
}
