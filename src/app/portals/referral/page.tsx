import {redirect} from 'next/navigation';
import {gateway} from '@/lib/external-portals';
export default function Page(){redirect(gateway('referral'))}
