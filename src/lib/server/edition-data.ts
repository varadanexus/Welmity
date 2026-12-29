import 'server-only';
import {cache} from 'react';
import {getCareCatalog} from '../catalog-server';
import {clinicalCollection,hubFor} from './clinical-public';

export const editionData=cache(async(root:string)=>{
 const clinical=await clinicalCollection();
 const managed:string[]=[],reviewed:{path:string;title:string}[]=[];
 for(const [path,e] of clinical){
  if(hubFor(path)!==root||e?.information)continue;
  managed.push(path);
  if(e)reviewed.push({path,title:e.title});
 }
 const catalog=['/treatments','/second-opinion'].includes(root)?await getCareCatalog():null;
 if(catalog?.source==='unavailable')throw Error('Catalogue unavailable');
 const guides=catalog?catalog.rows.flatMap(g=>{
  const e=clinical.get('/treatments/'+g.slug);
  return e===null?[]:[e?{...g,name:e.title,description:e.summary,questions:''}:g];
 }):[];
 const hidden=[...clinical].flatMap(([path,e])=>e?[]:[path]);
 return {managed,reviewed,guides,hidden};
});