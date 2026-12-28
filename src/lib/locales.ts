export const locales={en:'English',ar:'العربية',fr:'Français',bn:'বাংলা',ru:'Русский',es:'Español',pt:'Português',sw:'Kiswahili',hi:'हिन्दी',ur:'اردو'};
export type Locale=keyof typeof locales;
export const localeOf=(value:string):Locale=>Object.hasOwn(locales,value)?value as Locale:'en';
export const direction=(lang:string)=>lang==='ar'||lang==='ur'?'rtl':'ltr';
export const localizedPath=(path:string,lang:string)=>lang==='en'?path:`/${lang}${path==='/'?'':path}`;