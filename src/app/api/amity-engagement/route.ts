import {NextResponse} from 'next/server';
import {readPublicControl} from '../../../lib/admin/amity-production-db';
import {readPublicEngagement} from '../../../lib/admin/amity-engagement-db';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(){const settings=(process.env.NODE_ENV==='development'||(await readPublicControl())?.enabled===true)?await readPublicEngagement():null;return NextResponse.json({settings},{headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}});}
