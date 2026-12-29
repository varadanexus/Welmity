export type Words=Record<string,string>;
export const uiKeys='language skip menu resources name country email phone relation self family other consent privacy patient send invalid received failed warning role urgent choice'.split(' ');
export type Target={path:string;version:number;source:string};
export type Tile=Target&{category:string;status:string;title:string;translator:string;reviewer:string;medical:boolean;total:number;missing:string[];gaps:string[]};
export type Board={rows:Tile[];rights:string[];people:{id:string;name:string}[];enabled:string[];terms:Words;settings:number;me:string;owner:boolean};
export const missingFields=(original:Words,copy:Words)=>Object.keys(original).filter(k=>{
 const v=copy[k];if(typeof v!=='string'||!v.trim())return true;
 const normalize=(s:string)=>s.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
 return (k==='body'||k==='amity.welcome'||k.startsWith('copy.')&&original[k].split(/\s+/).length>=5)&&normalize(v)===normalize(original[k]);
});
export type PreviewData={guides:import('./catalog-server').CareGuide[];managed:string[];hidden:string[];reviewed:{path:string;title:string}[];clinical?:import('./clinical').Edition;related:{path:string;title:string}[];routes:Words};
export type Detail=Tile&{previewData?:PreviewData;original:Words;copy:Words;history:{version:number;operation:string;occurred:string;copy:Words}[]};