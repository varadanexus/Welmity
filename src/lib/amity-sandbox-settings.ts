import {validatePersonality,type Personality} from './admin/amity-personality';
export type SandboxProvider='auto'|'cloudflare'|'groq';
export type SandboxSettings={cloud:boolean;provider:SandboxProvider;personality:Personality|null};
export function sandboxHeaders(settings:SandboxSettings):Record<string,string>{return {'x-amity-sandbox':settings.provider,...(settings.personality?{'x-amity-personality':JSON.stringify(settings.personality)}:{})};}
export function parseSandboxHeaders(headers:Headers):{provider:SandboxProvider;personality:Personality|null}|null{
 const provider=headers.get('x-amity-sandbox');if(provider!=='auto'&&provider!=='cloudflare'&&provider!=='groq')return null;
 const raw=headers.get('x-amity-personality');if(raw===null)return {provider,personality:null};
 if(raw.length>300)return null;
 try{const personality=validatePersonality(JSON.parse(raw));return personality?{provider,personality}:null;}catch{return null;}
}
