import {NextResponse} from 'next/server';
import {getPublicCms} from '../../../lib/cms-server';
export const dynamic='force-dynamic';
export async function GET(){const cms=await getPublicCms();return NextResponse.json(Object.fromEntries(Object.entries(cms).filter(([key])=>key.startsWith('nav.'))),{headers:{'Cache-Control':'public, max-age=0, s-maxage=30','X-Content-Type-Options':'nosniff'}});}
