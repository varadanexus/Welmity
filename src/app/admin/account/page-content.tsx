'use client';
import Link from 'next/link';
import {useCommandActor} from '../command-protected';

import OwnAccess from './own-access';
import {ownAccess} from '../../../lib/admin/modules';
import CommandIcon from '../command-icons';
export default function AccountPage(){
 const actor=useCommandActor();
 return <section className="wc-home"><header className="wc-page-heading"><div><small className="wc-kicker">WELMITY · MY ACCOUNT</small><h1>My account</h1><p>Your profile, access and sign-in security.</p></div></header>
 {actor?<><section className="wa-panel"><small className="wc-kicker">PROFILE</small><h2>{actor.display_name}</h2><dl><dt>Role</dt><dd>{actor.role_name}</dd>{actor.email&&<><dt>Email</dt><dd>{actor.email}</dd></>}</dl></section>
 {!actor.qa_account&&(actor.is_owner||actor.permissions.includes(ownAccess))&&<section className="wa-panel"><OwnAccess key={actor.id+actor.permissions.join(':')}/></section>}
 <section className="wa-panel"><h2>Sign-in and verification</h2><p>Use the verification options available in your account sidebar.</p><div className="wc-quick"><Link href="/admin?password=1" prefetch={false}><CommandIcon name="password" size={16}/>Change password</Link><Link href="/admin/security" prefetch={false}><CommandIcon name="security" size={16}/>Personal security</Link></div></section></>:<p role="status">Loading account…</p>}</section>;
}
