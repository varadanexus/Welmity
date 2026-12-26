import AssignedInbox from './assigned-inbox';
import CommandProtected from '../command-protected';

export default function Page(){return <CommandProtected workspace="whatsapp-assigned"><AssignedInbox/></CommandProtected>}
