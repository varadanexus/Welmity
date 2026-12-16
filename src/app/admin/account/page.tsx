'use client';
import Link from 'next/link';
import {useCommandActor} from '../command-protected';
import CommandIcon from '../command-icons';
export default function AccountPage(){const actor=useCommandActor();return <section className="wc-home"><div className="wc-page-heading"><div><span className="wc-kicker">WELMITY · MY ACCOUNT</span><h1>Account information</h1><p>Manage your own administrator account.</p></div></div>{actor?<div className="wa-panel"><h2>{actor.display_name}</h2><p>{actor.role_name}</p>{actor.email&&<p>{actor.email}</p>}<p>Use the account sidebar for available verification options.</p><div className="wc-quick"><Link href="/admin?password=1" prefetch={false}><CommandIcon name="password" size={16}/>Change password</Link><Link href="/admin/security" prefetch={false}><CommandIcon name="security" size={16}/>Security Centre</Link></div></div>:<p role="status">Loading account…</p>}</section>}
