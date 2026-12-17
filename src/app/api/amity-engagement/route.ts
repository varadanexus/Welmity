import {NextResponse} from 'next/server';
import {readPublicEngagement} from '../../../lib/admin/amity-engagement-db';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(){const settings=process.env.NODE_ENV==='development'?await readPublicEngagement():null;return NextResponse.json({settings},{headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}});}
