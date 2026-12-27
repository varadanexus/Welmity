import './security.css';
import type {ReactNode} from 'react';
import CommandProtected from '../command-protected';
export default function Layout({children}:{children:ReactNode}){return <CommandProtected workspace="security">{children}</CommandProtected>;}
