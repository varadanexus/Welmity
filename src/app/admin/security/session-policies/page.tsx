import Content from './page-content';
import {requireStaticPage} from '@/lib/admin/page-identity';
export default async function Page(){
 await requireStaticPage('security/session-policies');
 return <Content/>;
}
