'use client';
import {useState,type ReactNode} from 'react';
import {Card,Modal} from '@/components/portal/ui';
import {Fields} from '@/components/portal/register';

// Presentation slots only. M07 must supply purpose-limited projections, never directory records.
type Appointment={patient:string;hospital:string;branch:string;date:string;time:string;zone:string;kind:string;status:string};
type AssignedPatient={name:string;context:string;demographics:string};
function Choices({label,options,value,onSelect}:{label:string;options:string[];value:string;onSelect:(v:string)=>void}){
 return <div className="dc-choices" role="group" aria-label={label}>{options.map(x=><button key={x} aria-pressed={x===value} onClick={()=>onSelect(x)}>{x}</button>)}</div>;
}
function RecordCard({title,children,detail}:{title:string;children:ReactNode;detail?:ReactNode}){
 const [open,show]=useState(false);
 return <Card title={title}>{children}{detail&&<><button onClick={()=>show(true)}>View Patient</button>
  {open&&<Modal title={title} close={()=>show(false)}>{detail}</Modal>}</>}</Card>;
}
export function AppointmentCard({item,patient}:{item:Appointment;patient?:ReactNode}){
 return <RecordCard title={item.patient} detail={patient}>
  <Fields items={{Hospital:item.hospital,Branch:item.branch,Date:item.date,Time:item.time,'Time zone':item.zone,Consultation:item.kind,Status:item.status}}/>
  {!patient&&<button disabled>View Patient</button>}<button disabled>Join Consultation</button>
 </RecordCard>;
}
export function PatientCard({patient}:{patient:AssignedPatient}){
 return <RecordCard title={patient.name} detail={<PatientWorkspace patient={patient}/>}><p>{patient.context}</p></RecordCard>;
}
export function ReportPreview({children}:{children?:ReactNode}){
 return <section aria-label="Secure report preview" className="dc-preview">{children??'Secure in-app preview unavailable.'}</section>;
}
const chart:Record<string,string>={
 Summary:'Relevant history, allergies and current medicines',Reports:'Patient, hospital and WELMITY reports, laboratory investigations and imaging',
 History:'Prior consultations and prescriptions',Notes:'Clinical notes, assessment, diagnosis, treatment and follow-up instructions',Rx:'Consultation prescription'
};
function PatientWorkspace({patient}:{patient:AssignedPatient}){
 const [tab,select]=useState('Summary');
 return <div className="dc-stack"><p>{patient.demographics}</p><Choices label="Patient record" options={Object.keys(chart)} value={tab} onSelect={select}/>
  <p>{chart[tab]} · Unavailable</p>{tab==='Reports'&&<ReportPreview/>}{tab==='Rx'&&<PrescriptionFields/>}</div>;
}
// Not mounted as a live call. No media APIs, meeting tokens, URLs or device discovery.
export function ConsultationPanel({reports,notes,prescription}:{reports?:ReactNode;notes?:ReactNode;prescription?:ReactNode}){
 return <div className="dc-stack"><p role="status">Connection unavailable · Patient and appointment verification required.</p>
  <div className="dc-choices">{['Camera','Microphone','Speaker','Devices','Full screen','Reconnect','Low bandwidth','End consultation'].map(x=><button disabled key={x}>{x}</button>)}</div>
  {reports}{notes}{prescription}</div>;
}
function PrescriptionFields(){
 return <div className="dc-stack"><p>Available only from a verified consultation when prescribing is enabled.</p>
  <fieldset disabled className="dc-stack"><legend>Prescription · Unavailable</legend>
   <p>Requires confirmed patient and consultation identity, doctor registration and consent.</p>
   {['Medicine name and strength','Dose','Route','Frequency','Duration','Administration instructions','Investigations and clinical advice','Follow-up instructions'].map(x=><label key={x}>{x}<input autoComplete="off" readOnly value=""/></label>)}
   <button disabled>Sign and issue</button>
  </fieldset></div>;
}
function Prescriptions(){
 const [tab,select]=useState('Drafts');
 return <><Choices label="Prescription status" options={['Drafts','Issued']} value={tab} onSelect={select}/>
  <Card title={tab}><p>Prescription records are unavailable. Creation and signing are disabled.</p><button disabled>New prescription</button>
   <details><summary>Prescription information</summary><PrescriptionFields/></details></Card></>;
}
function Appointments(){
 const [period,choose]=useState('Today'),[view,select]=useState('List');
 return <><Choices label="Appointment period" options={['Today','Upcoming','Completed','Cancelled','Rescheduled']} value={period} onSelect={choose}/>
  <Choices label="Appointment view" options={['List','Calendar']} value={view} onSelect={select}/>
  <Card title={`${period} · ${view}`}><p>{view==='List'?'Appointment details':'Appointment calendar'} unavailable. WELMITY will coordinate assignments and consultation times.</p>
   <details><summary>Video consultation controls · Unavailable</summary><ConsultationPanel/></details></Card></>;
}
export default function Clinical({page}:{page:string}){
 if(page==='appointments')return <Appointments/>;
 if(page==='prescriptions')return <Prescriptions/>;
 return <Card title="Assigned patients"><p>Patient access is not yet available. Only patients assigned to you by WELMITY will appear here.</p>
  <details><summary>Patient workspace · Unavailable</summary><ul>{Object.values(chart).map(x=><li key={x}>{x}</li>)}</ul><ReportPreview/></details></Card>;
}