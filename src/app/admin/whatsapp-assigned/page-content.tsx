'use client';
import WhatsAppLiveInbox from '../whatsapp-live-inbox';
import '../whatsapp-workspace.css';
import '../communications-foundation.css';
import CommandProtected,{useCommandActor} from '../command-protected';

function AssignedInbox(){
 const actor=useCommandActor();
 if(!actor)return null;
 return <WhatsAppLiveInbox key={JSON.stringify([actor.id,actor.permissions,actor.whatsapp_staff_read])} staff={actor} assignedOnly/>;
}
export default function Page(){return <CommandProtected workspace="whatsapp-assigned"><AssignedInbox/></CommandProtected>}
