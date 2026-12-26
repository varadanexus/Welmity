import type {ReactNode} from 'react';
import {editable,issues,type Draft} from '../../lib/admin/whatsapp-template-builder';
export function DraftRow({draft,name,meta,status,children,diagnostic}:{draft:Draft;name:string;meta?:ReactNode;status:string;children:ReactNode;diagnostic?:ReactNode}){
 return <div className="wlt-draft"><div><b>{name||'Untitled draft'}</b> · v{draft.revision}{meta}</div>
 <div className="wlt-recovery"><strong>{status}</strong>{editable(draft)&&<small>{issues(draft.form).length?'Validation required':'Ready for submission'}</small>}{diagnostic}</div><div className="wlt-actions">{children}</div></div>;
}

export function TemplateTable({children,scoped=false}:{children:ReactNode;scoped?:boolean}){
 const columns=['Template name','Category',...(!scoped?['Language']:[]),'Content','Approval',...(!scoped?['Mapping','Last sync']:[]),'Actions'];
 return <table><thead><tr>{columns.map(v=><th scope="col" key={v}>{v}</th>)}</tr></thead><tbody>{children}</tbody></table>;
}

export function TemplatePages({count,current,pages,go}:{count:number;current:number;pages:number;go:(page:number)=>void}){
 return <footer><small>{count} results · Page {current+1} of {pages}</small><button type="button" disabled={!current} onClick={()=>go(current-1)}>Previous</button><button type="button" disabled={current+1>=pages} onClick={()=>go(current+1)}>Next</button></footer>;
}