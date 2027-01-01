import {IdentityMark} from '@/components/portal/register';
import {Card} from '@/components/portal/ui';
import type {DoctorSession} from './navigation';

export default function Overview({data,go}:{data:DoctorSession;go:(id:string)=>void}){
 const selected=data.scopes.find(s=>s.id===data.workspace);
 return <><div className="dc-hero"><IdentityMark name={data.name}/><div><small>{data.reference||'APPLICANT'}</small>
  <h2>{data.name}</h2>{data.designation||'Professional workspace'}</div></div>
  {data.mode==='applicant'?<Card title="Free onboarding"><p>Affiliation confirmation is not required to apply. Professional access requires separate verification and an eligible confirmed affiliation. Applications are not yet open.</p></Card>:
   <div className="dc-columns"><Card title="Professional identity"><p>One permanent identity across all hospital affiliations.</p>
    <button onClick={()=>go('profile')}>View professional information →</button></Card>
    <Card title="Hospital context"><p>{selected?`${selected.name} · ${selected.status}`:data.scopes.length?`All visible affiliations · ${data.scopes.length}`:'No visible affiliations'}</p>
     <button onClick={()=>go('affiliations')}>View affiliations →</button></Card></div>}
 </>;
}