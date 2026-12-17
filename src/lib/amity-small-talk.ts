// Friendly local replies for narrowly scoped social messages. No patient data or AI calls.
export function smallTalkReply(text:string,previousGuide?:string):string|null{
 const q=text.normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/[.,!?;:]+/g,' ').replace(/\s+/g,' ').trim();
 if(!q)return null;
 const withoutGreeting=q.replace(/^(?:hi|hello|hey|good morning|good afternoon|good evening)\s+/,'');
 if(/^(?:hi|hello|hey|good morning|good afternoon|good evening|greetings|hiya|hey there|hello there|hi there)$/.test(q))return 'Hello! I’m AMITY AI, your WELMITY healthcare concierge. What can I help you with today?';
 if(/^(?:how are you(?: doing| today| doing today)?|how is it going|how's it going|how have you been|how are things|what's up|whats up|are you doing well|are you okay|are you ok)(?: amity(?: ai)?)?$/.test(withoutGreeting))return 'I’m here and ready to help, thanks for asking! How are you doing today?';
 if(/^(?:i am|i'm|im) (?:fine|good|great|well|doing well|doing good|doing great|okay|ok)(?: thanks| thank you)?$/.test(q)||/^(?:fine|good|great|well|okay|ok) (?:thanks|thank you)$/.test(q))return 'Glad to hear that! What would you like to explore with WELMITY today?';
 // Short wellbeing replies are interpreted only in the immediate social context.
 if(previousGuide==='I’m here and ready to help, thanks for asking! How are you doing today?'){
  if(/^(?:(?:i am|i'm|im) )?(?:good|fine|great|well|very good|pretty good|all good|doing well|doing good|doing great|not bad|okay|ok|excellent|fantastic|wonderful)(?: thanks| thank you)?$/.test(q))return 'Glad to hear that! What would you like to explore with WELMITY today?';
  if(/^(?:(?:i am|i'm|im) )?(?:not good|not great|not well|not so good|not fine|not okay|not ok|could be better|bad|terrible)$/.test(q))return 'Sorry to hear that. If you would like help exploring care-planning resources, I can guide you through the options. Please avoid sharing personal or medical details here.';
 }
 if(/^(?:thanks|thank you|thank you very much|many thanks|thanks a lot|thank you so much|thanks amity(?: ai)?)$/.test(q))return 'You’re very welcome! I’m here whenever you need help with your healthcare journey.';
 if(/^(?:who are you|what are you|what is your name|what's your name|whats your name|are you a bot|are you an ai|are you real|are you human)$/.test(withoutGreeting))return 'I’m AMITY AI, WELMITY’s virtual healthcare concierge. I’m an AI assistant, not a human coordinator or medical professional. I can help you explore our care-planning resources.';
 if(/^(?:bye|goodbye|see you|see you later|good night|take care)$/.test(q))return 'Take care! I’m here whenever you need help planning your healthcare journey.';
 if(/^(?:ok|okay|alright|all right|got it|understood|sure|sounds good)$/.test(q))return 'Of course. What else can I help you with?';
 return null;
}
