import Content from './page-content';
import {requireStaticPage} from '@/lib/admin/page-identity';
export const metadata={title:'Assigned conversations | WELMITY',robots:{index:false,follow:false}};
export default async function Page(){
 await requireStaticPage('whatsapp-assigned');
 return <Content/>;
}
