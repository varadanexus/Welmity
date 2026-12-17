// Local care navigation: no patient text is sent to AI or stored on a server.
import type {SearchScope} from './amity-knowledge';
const oldMarker='You can explore the current published hospital and specialist listings below.';
const marker='I can check WELMITY’s current published hospital and specialist directory.';
const family:Record<string,string>={mother:'mother',mom:'mother',mum:'mother',father:'father',dad:'father',parent:'parent',wife:'wife',husband:'husband',partner:'partner',child:'child',son:'son',daughter:'daughter',sister:'sister',brother:'brother',uncle:'uncle',aunt:'aunt','grand father':'grandfather','grand mother':'grandmother','family member':'family member',grandfather:'grandfather',grandmother:'grandmother',grandpa:'grandfather',grandma:'grandmother'};
export function treatmentAdviceRequest(text:string){return /\b(?:treatment plan|which treatment (?:should|is best)|what treatment should|how (?:should|can) (?:i|we|she|he|they) treat|recommend (?:a |the )?treatment)\b/i.test(text);}
export function clinicalDirectoryReply(text:string,scope:SearchScope,declined:boolean):string|null{
 if(!scope.specialty)return null; // Never substitute unrelated directory examples for an unrecognized condition.
 const relative=text.match(/\b(?:my|our)\s+(mother|father|mom|mum|dad|parent|wife|husband|partner|child|son|daughter|sister|brother|grandfather|grandmother|grandpa|grandma|uncle|aunt|grand father|grand mother|family member)\b/i)?.[1].toLowerCase();
 const person=relative?family[relative]:undefined;
 const intro=person?`I’m sorry to hear about your ${person}. I hope ${person==='aunt'||person==='grandmother'||person==='mother'||person==='wife'||person==='daughter'||person==='sister'?'she':person==='uncle'||person==='grandfather'||person==='father'||person==='husband'||person==='son'||person==='brother'?'he':'they'} ${['uncle','aunt','grandfather','grandmother','mother','wife','daughter','sister','father','husband','son','brother'].includes(person)?'is':'are'} doing as well as possible.`:'I’m sorry to hear about this. I can help you explore the next steps.';
 return `${intro} I can help you explore ${scope.specialty==='nephrology'?'nephrology (kidney care)':scope.specialty} options. ${marker} A treating specialist will need to determine the right treatment plan for the individual case. For severe or sudden symptoms, seek immediate local medical care. ${declined?'You can also review the care-planning resources at your own pace.':'Would you like help exploring a specialist consultation or second opinion? You can use our contact and assistance options below.'}`;
}
export function isClinicalDirectoryReply(text:string){return text.includes(marker)||text.includes(oldMarker);}
