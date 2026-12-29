import {useEdition} from './edition-context';

const descriptions:Record<string,string>={
 en:'Illustration of a care coordinator discussing plans with two visitors',
 ar:'رسم توضيحي لمنسقة رعاية تناقش الخطط مع زائرتين',
 fr:'Illustration : une coordinatrice de soins discute des préparatifs avec deux visiteuses',
 bn:'দুই দর্শনার্থীর সঙ্গে পরিকল্পনা নিয়ে আলোচনা করছেন একজন সেবা সমন্বয়কারী — প্রতীকী চিত্র',
 ru:'Иллюстрация: координатор медицинской помощи обсуждает планы с двумя посетительницами',
 es:'Ilustración de una coordinadora de atención que conversa sobre los planes con dos visitantes',
 pt:'Ilustração de uma coordenadora de cuidados a discutir os planos com duas visitantes',
 sw:'Mchoro wa mratibu wa huduma akijadili mipango na wageni wawili',
 hi:'दो आगंतुकों के साथ योजनाओं पर चर्चा करती देखभाल समन्वयक का चित्रण',
 ur:'دو ملاقاتیوں کے ساتھ منصوبوں پر بات کرتی ہوئی نگہداشت کی رابطہ کار کی تصویر'
};
export function useStoryAlt(name:string){
 const edition=useEdition();
 return name==='home-about'?descriptions[edition?.lang??'en']??descriptions.en:'';
}