import type {Metadata} from 'next';
export const metadata:Metadata={title:'Workspace | Welmity',robots:{index:false,follow:false}};
import {notFound,redirect} from 'next/navigation';
import {pageIdentity} from '../../../../lib/admin/page-identity';
import {canOpenDepartment,canRead,departments} from '../../command-navigation';
import AdminConsole from '../../workspace';

export default async function Page({params,searchParams}:PageProps<'/admin/workspaces/[workspace]'>){
 const [{workspace},{page:requested}]=await Promise.all([params,searchParams]);
 const dept=departments.find(d=>d.id===workspace);
 if(!dept||Array.isArray(requested))notFound();
 if(workspace==='amity-ai'&&['amity-leads','amity-live-enquiries'].includes(requested??''))redirect('/admin/workspaces/leads?page=leads-all');
 if(workspace==='administration'&&requested==='org')redirect('/admin/workspaces/administration?page=org-profile');
 const page=requested||(workspace==='leads'?'leads-overview':'');
 if(page&&!dept.pages.includes(page))notFound();
 const actor=await pageIdentity();
 if(!actor||!canOpenDepartment(actor,dept)||(page&&!canRead(actor,page)))notFound();
 if(workspace==='amity-ai'&&!page&&!actor.is_owner){const first=dept.pages.find(p=>canRead(actor,p));if(!first)notFound();redirect('/admin/workspaces/amity-ai?page='+encodeURIComponent(first));}
 if(workspace==='security')redirect('/admin/security');
 if(workspace==='whatsapp-assigned')redirect('/admin/whatsapp-assigned');
 return <AdminConsole workspaceId={workspace} initialPage={page}/>;
}
