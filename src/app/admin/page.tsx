import type {Metadata} from 'next';
import AdminConsole from './workspace';
import './admin.css';
export const metadata:Metadata={title:'Administration | Welmity',robots:{index:false,follow:false}};
export default function Page(){return <AdminConsole/>}
