import {cookie,hash,binding as sessionBinding} from '@/lib/server/external-session';
import {NextRequest,NextResponse} from 'next/server';
import {adminOrigin,transaction} from '@/lib/admin/db';
import {eligibleEmail} from '@/lib/admin/email-otp';
import {parseUpload} from '@/lib/admin/confidential-drive';
import {forms,pages} from '@/lib/partner';
import {dateOK,validShape,windowProblem,describe,type WindowChange} from '@/lib/schedule-request';
import {supportDrive} from '@/lib/server/support-drive';
import {fields,sections,validate} from '@/lib/institution';
import {readLimited} from '@/lib/admin/drive-documents';
import {navigation} from '../../portals/hospital/navigation';

const reply=(v:unknown,status=200)=>NextResponse.json(v,{status,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff'}});
const bad=(error:string,status=400)=>reply({error},status);
class ScheduleValidation extends Error{}
type TicketRow=Record<string,any>;
function ticketSummary(x:TicketRow){
 const p=x.payload||{},payload:TicketRow={};
 for(const k of ['subject','document_title','caption','name','department','change_type','new_doctor_name','branch_name','action','reason','message','responsibility','request','appointment','description','designation','proposal']){
  if(typeof p[k]==='string')payload[k]=p[k].slice(0,180);
 }
 if(p.change_type==='Schedule change'){
  const windows=p.schedule_context?.windows;
  if(Array.isArray(windows))payload.schedule_context={windows:windows.slice(0,40).map(({key,day,start_time,end_time,zone,mode,duration_minutes,starts_on,expires_on}:TicketRow)=>({key,day,start_time,end_time,zone,mode,duration_minutes,starts_on,expires_on}))};
  if(validShape(p.changes))payload.changes=p.changes.map((w:WindowChange)=>({...w,notes:'',exceptions:''}));
 }
 return {id:x.id,rev:x.rev,area:x.area,happened:x.happened,state:x.state,feedback:!!x.feedback,payload,baseline:{name:x.baseline?.name,consultation_hours:x.baseline?.consultation_hours}};
}
function session(v:unknown,token:string){
 const res=reply(v);res.cookies.set(cookie,token,{secure:true,httpOnly:true,sameSite:'strict',path:'/',maxAge:token?28800:0});return res;
}
export async function POST(r:NextRequest){
 let requestOp='';
 try{
  const transfer=r.headers.get('x-support-file')==='1';
  if(r.headers.get('origin')!==adminOrigin().origin||r.headers.get('content-type')!=='application/json')return bad('Unavailable.',403);
  const raw=(await readLimited(r,transfer?2810000:740000)).toString('utf8');
  const b=JSON.parse(raw),op=String(b.op),page=String(b.page);requestOp=op;
  if(transfer){
   const sessionToken=r.cookies.get(cookie)?.value;
   if(!sessionToken||sessionBinding(sessionToken)!==b.binding)return bad('Sign in required.',401);
   if(op!=='supportFile'||page!=='contact'||b.task!=='upload'&&raw.length>18000)return bad('Invalid attachment request.');
   return reply(await supportDrive(transaction,hash(sessionToken),b));
  }
  if(raw.length>18000&&!(op==='submit'&&page==='files'))return bad('Request too large.');
  if(op==='issue'||op==='verify')return bad('Use the external login gateway.',403);
  const token=r.cookies.get(cookie)?.value;
  if(!token)return bad('Sign in required.',401);
  if(b.requestKey!==undefined&&(typeof b.requestKey!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(b.requestKey)))return bad('Invalid draft key.');
  if(op==='institution'){
   if(sessionBinding(token)!==b.binding)return bad('Sign in again.',401);
   const {section,task}=b;
   if(typeof section!=='string'||!Object.hasOwn(sections,section)||!['read','save','submit','withdraw'].includes(task))return bad('Unknown section.');
   const values:Record<string,string>={};
   if(task==='save'||task==='submit'){
    for(const key of [...(fields[section]||[]),'ref'])values[key]=String(b.values?.[key]??'').trim();
    const problem=validate(section,values,task==='submit');if(problem)return bad(problem);
   }
   const result=await transaction(async c=>(await c.query('select welmity_admin.institution($1,$2,$3::jsonb) result',[hash(token),task,JSON.stringify({...b,values})])).rows[0].result);
   if(task==='read'&&b.summaries===true&&Array.isArray(result?.history))result.history=result.history.map(ticketSummary);
   if(task==='read'&&b.id&&Array.isArray(result?.history))return reply({history:result.history});
   return reply(result);
  }
  if(!Object.hasOwn(pages,page)&&page!=='registration')return bad('Unknown page.');
  const input:Record<string,unknown>={page,id:b.id,rev:b.rev,membership:b.membership,version:b.version,revision:b.revision,q:String(b.q??'').trim().slice(0,100),offset:b.offset,reference:b.reference,display:String(b.display??'').trim()};
  if(page==='doctors'){
   input.doctorView=['invite','affiliations','schedules'].includes(b.doctorView)?b.doctorView:'doctors';
   input.doctorFilter=String(b.doctorFilter??'').trim().slice(0,100);
  }
  if(op==='submit'||op==='save'){
   input.requestKey=b.requestKey;
   if(!Object.hasOwn(forms,page))return bad('Not editable.');
   const values:Record<string,string>={};
   const change=page==='doctors'&&!!b.values?.change_type;
   const simulation=page==='doctors'&&b.practiceDoctors===true;
   if(page==='doctors')input.practiceDoctors=simulation;
   const keys=change?['change_type','affiliation_id','record_version','effective_date','proposal','reason']:forms[page];
   for(const k of keys){
    if(simulation&&k==='professional_email')continue;
    const v=String(b.values?.[k]??'').trim();
     if(simulation&&v.includes('@'))return bad('TEST · Use fictional information without email addresses.');
     const max=['description','message','proposal'].includes(k)?2000:['address','website','schedule','reason'].includes(k)?500:['city','state','hospital_type'].includes(k)?100:150;
     if(v.length>max)return bad(`${k.replaceAll('_',' ')}: maximum ${max} characters.`);values[k]=v;
   }
   if(change){
    if(values.change_type==='Schedule change'&&b.values.changes===undefined&&!b.id)return bad('Select the existing affiliation and propose consultation windows.',409);
    if(values.change_type==='Schedule change'&&b.values.changes!==undefined){
     const changes=b.values.changes;
     if(!validShape(changes)||simulation&&JSON.stringify(changes).includes('@'))return bad('Check the requested windows.');
     values.effective_date=changes.map(x=>x.from).filter(Boolean).sort()[0]||'';
     values.proposal=changes.map(x=>describe(x)).join('\n');
     Object.assign(values,{changes});
    }
    if(values.change_type==='Affiliation change'&&b.values.amendment!==undefined){
     for(const k of ['amendment','department','designation','expires_on']){
      const s=String(b.values[k]??'').trim();if(s.length>150||simulation&&s.includes('@'))return bad('Check the proposed affiliation.');values[k]=s;
     }
     if(op==='submit'&&(!['Amend','End affiliation'].includes(values.amendment)||!values.department||!values.designation||values.expires_on&&(!dateOK(values.expires_on)||values.expires_on<values.effective_date)))return bad('Check appointment, department and dates.');
     if(!values.proposal)values.proposal=values.amendment;
    }
    if(!['Affiliation change','Schedule change'].includes(values.change_type)||!/^[a-f0-9-]{36}$/.test(values.affiliation_id)||!/^[a-f0-9]{32}$/.test(values.record_version))return bad('Select a confirmed affiliation.');
    if(values.effective_date&&!dateOK(values.effective_date))return bad('Choose an effective date.');
   }
   if(op==='submit'){
    const optional=['branch_name','website','renewal_date','state','hospital_type'];
    if(page==='doctors'&&!change){
     optional.push('doctor');if(values.doctor){optional.push('new_doctor_name','professional_email');values.new_doctor_name='';if(!simulation)values.professional_email=''}
     else if(simulation)optional.push('professional_email');
     else if(!eligibleEmail('live',values.professional_email,false))return bad('Enter the doctor’s work email.');
    }
    const missing=keys.find(k=>!optional.includes(k)&&!values[k]);if(missing)return bad(`Complete ${missing.replaceAll('_',' ')}.`);
    if(page==='registration'&&values.authority!=='Confirmed')return bad('Confirm your authority.');
    if(['registration','profile'].includes(page)&&!/^[A-Z]{2}$/.test(values.country))return bad('Use a two-letter country code.');
    if(values.website){let url;try{url=new URL(values.website)}catch{return bad('Check website.')};if(url.protocol!=='https:'||url.username||url.password)return bad('Enter an HTTPS website without credentials.')}
    if(page==='files'){
     const file=parseUpload({filename:'submission.pdf',data:b.data,size:b.size,offset:0,sha256:b.digest},()=>{throw Error()});
     if(file.size>524288||file.bytes.length!==file.size||hash(file.bytes)!==file.hash)return bad('Check PDF and size.');
     input.data=b.data;input.digest=file.hash;values.sha256=file.hash;
    }
   }
   input.values=values;
  }
  if(op==='read'||op==='resume'){
   if(op==='read'&&typeof b.submission==='string'&&/^[a-f0-9-]{36}$/.test(b.submission))input.submission=b.submission;
   input.requestsOffset=b.requestsOffset;
   input.filter=String(b.filter??'').trim().slice(0,100);
   if(['Draft','Submitted','Correction','Approved','Declined'].includes(b.status))input.status=b.status;
   if(typeof b.history==='string'&&/^[a-f0-9-]{36}$/.test(b.history))input.history=b.history;
  }
  const binding=sessionBinding(token);
  if(op!=='resume'&&b.binding!==binding)return bad('Account changed. Reload to continue.',401);
  const data=await transaction(async c=>{
   if(op==='submit'&&page==='contact'){
    const manifest=b.manifest??[];
    if(!Array.isArray(manifest)||manifest.length>5||manifest.some(x=>typeof x!=='string'||!/^[a-f0-9-]{36}$/.test(x)))throw Error();
    await c.query("select set_config('welmity.support_manifest',$1,true)",[JSON.stringify(manifest)]);
   }
   const invoke=async(action:string,params:Record<string,unknown>)=>(await c.query('select welmity_admin.partner_portal($1,$2,$3::jsonb) result',[action,hash(token),JSON.stringify(params)])).rows[0].result;
   let destination:string|undefined;
   if(op==='resume'&&typeof b.destination==='string'){
    // Resolve the session first; the URL never grants a page or a branch.
    const membership=typeof b.membership==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(b.membership)?b.membership:undefined;
    let shell=await invoke('read',{page:'account',membership});
    const staleWorkspace=!shell&&!!membership;
    if(staleWorkspace)shell=await invoke('read',{page:'account'});
    if(!shell)return null;
    const g=shell.scope;
    const entry=g&&!staleWorkspace?navigation(g).flatMap(s=>s.items).find(i=>!i.reason&&i.id===b.destination):undefined;
    destination=g?entry?.id||'dashboard':b.destination==='account'?'account':'registration';
    if((g?.site&&Object.hasOwn(sections,destination))||entry?.page==='account'||destination==='account')return {...shell,destination};
    if(!entry&&g){input.offset=0;input.requestsOffset=0;delete input.status;delete input.filter}
    input.membership=g?.id;input.page=entry?.page||destination;
    input.doctorView=['invite','affiliations','schedules'].includes(destination)?destination:'doctors';
   }
   const row=await invoke(destination?'read':op,input);
   if(row&&destination)row.destination=destination;
   if((op==='read'||op==='resume')&&Array.isArray(row?.requests))row.requests=row.requests.map(ticketSummary);
   if(row?.page==='doctors'&&input.page==='doctors'){
    const invite=input.doctorView==='invite',key=invite?'matches':'affiliations';
    // jsonb_agg returns null for zero rows. Live invitations need a search first.
    if(row[key]===null||(invite&&!row.test&&String(input.q).length<3&&row.matches===undefined))row[key]=[];
    if(!Array.isArray(row[key])||row[key].some((x:Record<string,unknown>)=>
     !x||!(invite?x.slug:x.affiliation_id)||(input.doctorView==='schedules'&&!Array.isArray(x.windows))
    ))throw Error('Incomplete doctor register');
   }
   if(row&&op==='submit'&&page==='doctors'&&b.values?.change_type==='Schedule change'&&b.values.changes!==undefined){
    const problem=windowProblem(b.values.changes,row.scheduleCheck);
    if(problem)throw new ScheduleValidation(problem);
   }
   if(row)delete row.scheduleCheck;
   if(row?.timeline&&page==='contact'&&input.history)row.timeline=(await c.query("select welmity_admin.support_file($1,'history',$2::jsonb) result",[hash(token),JSON.stringify({ticket:input.history,membership:input.membership,rev:b.historyRev})])).rows[0].result;
   return row;
  });
  if(!data)return bad('Session expired or access changed.',401);
  if(op==='agreement'&&(!data.text||hash(data.text)!==data.digest))return bad('Frozen agreement unavailable.');
  if(op==='file'&&hash(Buffer.from(data.data,'base64'))!==data.digest)return bad('Unavailable version.');
  return ['logout','everywhere'].includes(op)?session({},''):reply({...data,binding});
  }catch(e){
   if(e instanceof Error&&['Incomplete schedule projection','Incomplete doctor register'].includes(e.message))return bad('Unable to load the complete doctor register. Refresh and try again.',503);
   if(e instanceof ScheduleValidation)return bad(e.message);
   if(e instanceof Error&&e.message==='Structured windows required')return bad('Open Consultation Schedules to select the windows for this change.',409);
   const code=String((e as {code?:unknown})?.code??'');
   if(e instanceof Error&&e.message==='Doctor record changed')return bad('The affiliation or schedule has changed. Refresh the register and start a new proposal.',409);
   if(e instanceof Error&&e.message==='Pending doctor change')return bad('You already have an open request for this change. Check My submissions.',409);
   if(['P0002','40001','23505'].includes(code))return bad('Request already saved or changed. Refresh the register and resume the latest revision.',409);
   if(requestOp==='institution'){
    if(code==='42501'||code.startsWith('28'))return bad('Access denied.',403);
    if(code==='22P02'||code==='22023')return bad('Check the hospital details and selected record.');
    const reason=code==='P0001'&&e instanceof Error?e.message:'';
    if(reason==='Limit reached')return bad('The daily request limit has been reached. Try again later.',429);
    if(reason==='Duplicate branch'||code==='23505')return bad('Check for an existing record before submitting again.',409);
    if(reason==='Refresh proposal'||reason==='Stale draft')return bad('The hospital record has changed. Refresh it before continuing.',409);
    if(reason==='Check files'||reason==='Check media')return bad('Check the selected files and media action.');
    if(code==='57014')return bad('This section took too long to respond. Retry.',504);
    return bad('The hospital workspace is temporarily unavailable. Retry.',503);
   }
   return bad('Unable to complete this request. Check access, revision and submitted details before retrying.',409)
  }
}