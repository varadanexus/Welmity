import type {AmityProvider} from './amity-policy';

// Server only. This guard verifies the existing owner-managed provider
// configuration; it does not create a second provider, routing or quota store.
// Groq free-plan evidence is owner-confirmed for the exact configured model.
// Cloudflare remains fail-closed until account-specific entitlement evidence is
// separately recorded, while its existing credentials and Command Centre
// configuration remain untouched.
export function freeBindingMatches(provider:AmityProvider,model:string,account:string|undefined,token:string|undefined){
 if(!token||!model)return false;
 if(provider==='groq')return process.env.AMITY_GROQ_FREE_CONFIRMED==='true'
  &&model==='qwen/qwen3.8-27b'
  &&!!process.env.GROQ_API_KEY
  &&token===process.env.GROQ_API_KEY;
 return process.env.AMITY_CLOUDFLARE_FREE_EVIDENCE_VERIFIED==='true'
  &&!!account&&/^[a-f0-9]{32}$/i.test(account)
  &&model===process.env.AMITY_CLOUDFLARE_MODEL
  &&!!process.env.CLOUDFLARE_AI_TOKEN
  &&token===process.env.CLOUDFLARE_AI_TOKEN;
}