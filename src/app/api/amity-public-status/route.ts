import {publicWidgetEnabled} from '../../../lib/admin/amity-production-db';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(){return Response.json({enabled:await publicWidgetEnabled()},{headers:{'Cache-Control':'no-store, max-age=0','X-Content-Type-Options':'nosniff'}});}
