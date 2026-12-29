'use client';
import {useSyncExternalStore} from 'react';
import {useEdition,useCopy} from './edition-context';
import {SymbolIcon} from './symbol';

export const languages={en:'English',ar:'العربية',fr:'Français',bn:'বাংলা',ru:'Русский',sw:'Kiswahili'};
type Locale=keyof typeof languages;
const labels=['Home','Care in India','nav.care','nav.services','nav.resources','nav.about','nav.cta','Contact us','For partners','Why India','Full name','Country of residence','Preferred language','Email address','Request a callback','Select','Open navigation','Skip to content','Support beyond the hospital','Language','home.hero.line1','home.hero.line2'] as const;
const resources:Record<Exclude<Locale,'en'>,readonly string[] & {length:typeof labels.length}>={
 ar:['الرئيسية','الرعاية في الهند','البحث عن الرعاية','خدمات المرضى','الموارد','من نحن','خطط لرحلتك','اتصل بنا','للشركاء','لماذا الهند؟','الاسم الكامل','بلد الإقامة','اللغة المفضلة','البريد الإلكتروني','طلب اتصال','اختر','فتح القائمة','انتقل إلى المحتوى','الدعم خارج المستشفى','اللغة','عبر الحدود.','أقرب إلى الرعاية.'],
 fr:['Accueil','Soins en Inde','Trouver des soins','Services aux patients','Ressources','À propos','Planifier mon voyage','Nous contacter','Partenaires','Pourquoi l’Inde ?','Nom complet','Pays de résidence','Langue préférée','Adresse e-mail','Être rappelé','Sélectionner','Ouvrir le menu','Aller au contenu','Au-delà de l’hôpital','Langue','Au-delà des frontières.','Plus près des soins.'],
 bn:['হোম','ভারতে চিকিৎসা','চিকিৎসা খুঁজুন','রোগী সেবা','তথ্য','আমাদের সম্পর্কে','ভ্রমণের পরিকল্পনা করুন','যোগাযোগ','অংশীদারদের জন্য','ভারত কেন?','পুরো নাম','বসবাসের দেশ','পছন্দের ভাষা','ইমেইল ঠিকানা','ফোন করার অনুরোধ','বেছে নিন','মেনু খুলুন','মূল অংশে যান','হাসপাতালের বাইরেও সহায়তা','ভাষা','সীমানা পেরিয়ে।','চিকিৎসার আরও কাছে।'],
 ru:['Главная','Лечение в Индии','Найти помощь','Услуги пациентам','Материалы','О нас','План поездки','Связаться с нами','Партнёрам','Почему Индия?','Полное имя','Страна проживания','Предпочитаемый язык','Электронная почта','Заказать звонок','Выберите','Открыть меню','К содержанию','Поддержка вне больницы','Язык','Через границы.','Ближе к заботе.'],
 sw:['Mwanzo','Matibabu India','Tafuta huduma','Huduma kwa wagonjwa','Nyenzo','Kuhusu sisi','Panga safari yako','Wasiliana nasi','Kwa washirika','Kwa nini India?','Jina kamili','Nchi unayoishi','Lugha unayopendelea','Barua pepe','Omba kupigiwa simu','Chagua','Fungua menyu','Ruka hadi maudhui','Msaada nje ya hospitali','Lugha','Zaidi ya mipaka.','Karibu na huduma.']
};
const review=process.env.NODE_ENV==='development';
const key='welmity.language';
let language:Locale='en';
function read(){try{const v=localStorage.getItem(key);if(review&&v&&Object.hasOwn(languages,v))language=v as Locale;}catch{}return language;}
function subscribe(change:()=>void){window.addEventListener(key,change);return()=>window.removeEventListener(key,change)}
export function useLanguage(){
 const preview=useSyncExternalStore(subscribe,read,()=>'en' as Locale);
 const edition=useEdition(),translate=useCopy();
 const t=(label:string,fallback=label)=>edition?Object.hasOwn(edition.words,label)&&edition.words[label]||translate(fallback):preview==='en'?fallback:resources[preview][labels.indexOf(label as typeof labels[number])]||fallback;
 return {locale:edition?.lang??preview,t};
}
export function LanguageMenu(){
 const {locale,t}=useLanguage();
 if(!review)return null;
 return <label className="language-menu"><SymbolIcon name="languages" size={16}/><select value={locale} aria-label={t('Language')} onChange={e=>{
  language=e.target.value as Locale;
  try{localStorage.setItem(key,language)}catch{}
  window.dispatchEvent(new Event(key));
 }}>{Object.entries(languages).map(([code,name])=><option key={code} value={code} lang={code}>{name}</option>)}</select></label>;
}