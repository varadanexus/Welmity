// Script detection is not language identification. No inference or network calls.
export const scripts=[['Latin',/\p{Script=Latin}/u],['Devanagari',/\p{Script=Devanagari}/u],['Telugu',/\p{Script=Telugu}/u],['Tamil',/\p{Script=Tamil}/u],['Bengali',/\p{Script=Bengali}/u],['Arabic',/\p{Script=Arabic}/u],['Cyrillic',/\p{Script=Cyrillic}/u],['Han',/\p{Script=Han}/u],['Japanese kana',/[\p{Script=Hiragana}\p{Script=Katakana}]/u],['Hangul',/\p{Script=Hangul}/u],['Thai',/\p{Script=Thai}/u],['Greek',/\p{Script=Greek}/u],['Gujarati',/\p{Script=Gujarati}/u],['Kannada',/\p{Script=Kannada}/u],['Malayalam',/\p{Script=Malayalam}/u],['Gurmukhi',/\p{Script=Gurmukhi}/u],['Hebrew',/\p{Script=Hebrew}/u]] as const;
export function detectScripts(text:string):string[]{const found=scripts.filter(([,re])=>re.test(text.normalize('NFKC'))).map(([name])=>String(name));return found.length?found:['Other / unclassified'];}
export function scriptCoverage(terms:Record<string,unknown>){const rows=new Map<string,{script:string;total:number;disease:number;medication:number;ambiguous:number}>();for(const [term,v] of Object.entries(terms)){if(!Array.isArray(v)||!['disease','medication','ambiguous'].includes(v[0]))continue;const kind=v[0] as 'disease'|'medication'|'ambiguous';for(const script of detectScripts(term)){const r=rows.get(script)??{script,total:0,disease:0,medication:0,ambiguous:0};r.total++;r[kind]++;rows.set(script,r);}}return [...rows.values()].sort((a,b)=>b.total-a.total);}
// Exact standalone greetings only. Never classify a medical message by greeting prefix.
export const greetings=[
 ['Portuguese','olá','Olá! Sou a AMITY AI. Como posso ajudar com os serviços da WELMITY?'],
 ['Swahili','habari','Habari! Mimi ni AMITY AI. Nikusaidieje kuhusu huduma za WELMITY?'],
 ['Urdu','السلام علیکم','السلام علیکم! میں AMITY AI ہوں۔ WELMITY کی خدمات کے بارے میں کیسے مدد کر سکتی ہوں؟'],
 ['Hindi','नमस्ते','नमस्ते! मैं AMITY AI हूँ। WELMITY की सेवाओं के बारे में मैं आपकी कैसे मदद कर सकता हूँ?'],
 ['Telugu','నమస్కారం','నమస్కారం! నేను AMITY AI. WELMITY సేవల గురించి మీకు ఎలా సహాయం చేయగలను?'],
 ['Tamil','வணக்கம்','வணக்கம்! நான் AMITY AI. WELMITY சேவைகள் பற்றி உங்களுக்கு எப்படி உதவலாம்?'],
 ['Bengali','নমস্কার','নমস্কার! আমি AMITY AI। WELMITY-এর পরিষেবা সম্পর্কে কীভাবে সাহায্য করতে পারি?'],
 ['Arabic','مرحبا','مرحبًا! أنا AMITY AI. كيف يمكنني مساعدتك في التعرف على خدمات WELMITY؟'],
 ['Russian','здравствуйте','Здравствуйте! Я AMITY AI. Чем могу помочь вам узнать об услугах WELMITY?'],
 ['French','bonjour','Bonjour ! Je suis AMITY AI. Comment puis-je vous renseigner sur les services de WELMITY ?'],
 ['Spanish','hola','¡Hola! Soy AMITY AI. ¿Cómo puedo ayudarte a conocer los servicios de WELMITY?'],
 ['Chinese','你好','你好！我是 AMITY AI。关于 WELMITY 的服务，有什么可以帮助你的吗？'],
 ['Japanese','こんにちは','こんにちは！AMITY AIです。WELMITYのサービスについて、どのようなご案内ができますか？'],
 ['Korean','안녕하세요','안녕하세요! AMITY AI입니다. WELMITY 서비스에 대해 무엇을 도와드릴까요?']
] as const;
export function localGreeting(text:string){const q=text.normalize('NFKC').toLowerCase().trim().replace(/^[¡¿]+|[!?.。！？，]+$/gu,'').trim();return greetings.find(([,word])=>word===q)?.[2]??null;}
