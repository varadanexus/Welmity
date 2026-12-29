import {canRead,departmentHref,moduleHref,visibleDepartments,type CommandActor,type Department} from './command-navigation';
import {allowedPage} from '../../lib/admin/page-policy';

export type View='Dashboard'|'Grid'|'List';
export type Preferences={view:View;pins:string[];recent:string[];closed:string[]};
const storage=(id:string)=>'welmity.cc01.'+id;
// Cache only the current authorization projection, never business data.
const registry=new WeakMap<CommandActor,Department[]>();
export function directory(actor:CommandActor){
 const cached=registry.get(actor);
 if(cached)return cached;
 const items=visibleDepartments(actor).filter(d=>d.id!=='security'||allowedPage(actor,'security'));
 registry.set(actor,items);return items;
}
export function destination(actor:CommandActor,d:Department){
 if(d.id==='leads'&&!canRead(actor,'leads-overview')){
  const page=d.pages.find(id=>canRead(actor,id));if(page)return moduleHref(page);
 }
 return departmentHref(d.id);
}
export function preferences(actor:CommandActor):Preferences{
 const items=directory(actor),ids=items.map(d=>d.id);
 let p:Partial<Preferences>={};
 try{if(actor.id)p=JSON.parse(localStorage.getItem(storage(actor.id))||'{}')??{}}catch{/* Storage may be disabled. */}
 const valid=(list:unknown,allowed=ids):string[]=>Array.isArray(list)?[...new Set<string>(list.filter(v=>allowed.includes(v)))]:[];
 return {view:p.view==='Grid'||p.view==='List'?p.view:'Dashboard',pins:valid(p.pins),recent:valid(p.recent).slice(0,5),closed:valid(p.closed,items.map(d=>d.category))};
}
export function persist(actor:CommandActor,p:Preferences){
 try{if(actor.id)localStorage.setItem(storage(actor.id),JSON.stringify(p))}catch{/* Keep current component state. */}
}
export function remember(actor:CommandActor,id:string){
 if(!actor.id||!directory(actor).some(d=>d.id===id))return;
 const p=preferences(actor);persist(actor,{...p,recent:[id,...p.recent.filter(x=>x!==id)].slice(0,5)});
}