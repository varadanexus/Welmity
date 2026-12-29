export const locales={en:'English',ar:'العربية',fr:'Français',bn:'বাংলা',ru:'Русский',es:'Español',pt:'Português',sw:'Kiswahili',hi:'हिन्दी',ur:'اردو'};
export type Locale=keyof typeof locales;
// Contact preference is independent of website publication. Preserve historical choices.
export const contactLanguages={en:'English',hi:'Hindi',te:'Telugu',ar:'Arabic',fr:'French',bn:'Bengali',ru:'Russian',sw:'Swahili',es:'Spanish',pt:'Portuguese',ur:'Urdu'} as const;
export function enquiryPath(path:string){
 const prefix=path.split('/')[1];
 return localeOf(prefix)==='en'?path:path.slice(prefix.length+1)||'/';
}
export const localeOf=(value:string):Locale=>Object.hasOwn(locales,value)?value as Locale:'en';
export const direction=(lang:string)=>lang==='ar'||lang==='ur'?'rtl':'ltr';
export const localizedPath=(path:string,lang:string)=>lang==='en'?path:`/${lang}${path==='/'?'':path}`;