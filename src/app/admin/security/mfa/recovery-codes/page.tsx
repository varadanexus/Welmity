import Content from './page-content';
import {requireStaticPage} from '@/lib/admin/page-identity';
export default async function Page(){
 await requireStaticPage('security/mfa/recovery-codes');
 return <Content/>;
}
