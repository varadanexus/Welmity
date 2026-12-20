import type {Attachment} from './whatsapp-attachment-cards';
export type State='pending'|'ignored'|'converted';
export type Filter=State|'all';
export type Contact={
 id:string;reference:string;phone_suffix:string;state:State;
 conversation_id:string|null;recipient_id:string|null;first_inbound_at:string;last_inbound_at:string;
 inbound_count:number;revision:number;reviewed_at:string|null;converted_at:string|null;review_current:boolean;
};
type Message={attachments?:Attachment[];id:string;text:string|null;contentAvailable:boolean;contentRemoved?:boolean;occurredAt:string};
type Event={id:string;event_type:string;revision:number;created_at:string;num_media:number|null};
export type Snapshot={
 ok:true;control:{inboxEnabled:boolean;captureEnabled:boolean;conversionEnabled:boolean};
 items:Contact[];hasMore:boolean;selected:Contact|null;messages:Message[];events:Event[];
 hasOlder:boolean;hasOlderEvents:boolean;
};
export type Operation='review'|'ignore'|'convert';
export const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const date=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const natural=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const optionalDate=(v:unknown)=>v===null||date(v);
const optionalId=(v:unknown)=>v===null||uuid(v);
export const stateLabel:Record<State,string>={pending:'Pending review',ignored:'Ignored',converted:'Converted'};
export const eventLabel:Record<string,string>={created:'First inbound recorded',inbound_seen:'Inbound recorded',reviewed:'Owner reviewed',ignored:'Owner ignored',converted:'Converted to recipient'};
export function time(v:string|null){return v&&date(v)?new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';}
function contact(v:unknown):v is Contact{
 return record(v)&&uuid(v.id)&&typeof v.reference==='string'&&/^WA-UNK-[0-9A-F]{12}$/.test(v.reference)&&
  typeof v.phone_suffix==='string'&&/^\d{4}$/.test(v.phone_suffix)&&
  (v.state==='pending'||v.state==='ignored'||v.state==='converted')&&
  optionalId(v.conversation_id)&&optionalId(v.recipient_id)&&date(v.first_inbound_at)&&date(v.last_inbound_at)&&
  natural(v.inbound_count)&&v.inbound_count>=1&&natural(v.revision)&&optionalDate(v.reviewed_at)&&optionalDate(v.converted_at)&&
  typeof v.review_current==='boolean'&&(v.state==='converted'?uuid(v.recipient_id)&&date(v.converted_at):v.recipient_id===null&&v.converted_at===null);
}
function message(v:unknown):v is Message{
 return record(v)&&uuid(v.id)&&date(v.occurredAt)&&typeof v.contentAvailable==='boolean'&&
  (v.contentRemoved===undefined||typeof v.contentRemoved==='boolean')&&
  (v.contentRemoved!==true||v.contentAvailable===false)&&
  (v.contentAvailable?typeof v.text==='string':v.text===null);
}
function event(v:unknown):v is Event{
 return record(v)&&uuid(v.id)&&typeof v.event_type==='string'&&Object.prototype.hasOwnProperty.call(eventLabel,v.event_type)&&
  natural(v.revision)&&date(v.created_at)&&(v.num_media===null||(natural(v.num_media)&&v.num_media<=10));
}
export function snapshot(v:unknown,selectedId:string):v is Snapshot{
 return record(v)&&v.ok===true&&record(v.control)&&
  typeof v.control.inboxEnabled==='boolean'&&typeof v.control.captureEnabled==='boolean'&&typeof v.control.conversionEnabled==='boolean'&&
  Array.isArray(v.items)&&v.items.every(contact)&&v.items.length<=100&&
  (v.selected===null||(contact(v.selected)&&v.selected.id===selectedId))&&
  (v.control.inboxEnabled?(!selectedId?v.selected===null:contact(v.selected)):v.selected===null)&&
  Array.isArray(v.messages)&&v.messages.every(message)&&v.messages.length<=100&&
  Array.isArray(v.events)&&v.events.every(event)&&v.events.length<=100&&
  typeof v.hasMore==='boolean'&&typeof v.hasOlder==='boolean'&&typeof v.hasOlderEvents==='boolean'&&
  (v.selected!==null||(v.messages.length===0&&v.events.length===0))&&
  (v.control.inboxEnabled||(v.items.length===0&&!v.control.conversionEnabled));
}
export const safeError=(v:unknown,fallback:string)=>record(v)&&typeof v.error==='string'&&v.error.length<=240?v.error:fallback;


export function reviewAvailability(data:Snapshot|null,loading:boolean,busy:boolean,error:string,category:string){
 const current=data?.selected??null;
 const canReview=!!(data?.control.inboxEnabled&&current?.state==='pending'&&!loading&&!busy&&!error);
 const canConvert=!!(canReview&&data?.control.conversionEnabled&&current?.review_current&&['patient','partner','general'].includes(category));
 return {canReview,canConvert};
}
