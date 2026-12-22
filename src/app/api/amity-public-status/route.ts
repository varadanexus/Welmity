import {publicWidgetEnabled} from '../../../lib/admin/amity-production-db';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(){
 const enabled=await publicWidgetEnabled();
 const messaging=enabled&&process.env.WELMITY_AMITY_MESSAGING==='true'&&process.env.AMITY_MANAGED_POLICY==='true';
 return Response.json({enabled,messaging},{headers:{'Cache-Control':'no-store, max-age=0','X-Content-Type-Options':'nosniff'}});
}
