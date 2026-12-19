import AssignedInbox from './assigned-inbox';
import CommandProtected from '../command-protected';
export const metadata={title:'Assigned conversations | WELMITY',robots:{index:false,follow:false}};
export default function Page(){return <CommandProtected workspace="whatsapp-assigned"><AssignedInbox/></CommandProtected>}
