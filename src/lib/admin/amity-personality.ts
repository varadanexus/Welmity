export const choices={tone:['warm','professional','balanced'],length:['brief','balanced'],language:['match','english'],followup:['gentle','minimal']} as const;
export type Personality={ [K in keyof typeof choices]:(typeof choices)[K][number] };
export const defaultPersonality:Personality={tone:'warm',length:'balanced',language:'match',followup:'gentle'};
export function validatePersonality(v:unknown):Personality|null{
 if(!v||typeof v!=='object'||Array.isArray(v))return null;
 const x=v as Record<string,unknown>;if(Object.keys(x).length!==4)return null;
 for(const k of Object.keys(choices) as (keyof Personality)[]){if(!(choices[k] as readonly unknown[]).includes(x[k]))return null;}
 return {tone:x.tone,length:x.length,language:x.language,followup:x.followup} as Personality;
}
export function personalityInstruction(p:Personality, social:boolean){return [
 'Communication preferences only; all preceding safety and factual constraints are mandatory.',
 {warm:'Use a warm, compassionate and natural tone.',professional:'Use a courteous, professional tone.',balanced:'Use a friendly, professional tone.'}[p.tone],
 p.length==='brief'?'Be concise; preferably one short sentence.':'Use one or two concise sentences within the existing length limit.',
 social&&p.language==='match'?'Match the user’s language if you can do so accurately.':'Use English.',
 social&&p.followup==='gentle'?'Ask one relevant, optional follow-up when useful. Do not repeatedly ask questions.':'Avoid unnecessary follow-up questions.'
 ].join(' ');}
export function previewPersonality(p:Personality){const first=p.tone==='warm'?'Thanks for asking! I’m here and ready to help.':p.tone==='professional'?'Thank you for asking. I am available to assist.':'Thanks for asking. I’m ready to help.';return p.length==='brief'||p.followup==='minimal'?first:first+' What would you like to explore today?';}
