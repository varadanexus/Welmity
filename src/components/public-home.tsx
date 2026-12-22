'use client';

import {SymbolIcon} from './symbol';
import type { ReactNode } from 'react';

type IconName = 'tooth'|'kidney'|'lungs'|'motion'|'scope'|'robot'|'home'|'arrow'|'globe'|'heart'|'shield'|'brain'|'bone'|'digest'|'spark'|'eye'|'people'|'calendar'|'check'|'search'|'menu'|'close'|'plus'|'pin'|'plane'|'message'|'chevron';
export function Icon({name, size=24}: {name:IconName;size?:number}) {
  if(name==='plane')return <SymbolIcon name="plane" size={size}/>;
  const paths: Record<IconName, ReactNode> = {
    tooth:<path d="M12 5C6 1 2 5 4 11c1 2 1 10 4 10 2 0 1-8 4-8s2 8 4 8c3 0 3-8 4-10 2-6-2-10-8-6Zm0 0 3 2"/>,
    kidney:<path d="M10 8C10 1 3 3 3 10c0 6 6 8 7 3m4-5c0-7 7-5 7 2 0 6-6 8-7 3M8 10c4 0 2 7 2 11m6-11c-4 0-2 7-2 11"/>,
    lungs:<path d="M12 2v8l-5 4m5-4 5 4M9 7C5 6 1 18 3 20c2 1 7-1 7-4v-3m5-6c4-1 8 11 6 13-2 1-7-1-7-4v-3"/>,
    motion:<><circle cx="14" cy="4" r="2"/><path d="m4 12 4-4 5 1 3 4 5-2M12 9l-3 6 6 2-1 5M9 15l-3 5H2"/></>,
    scope:<path d="M7 3H4v5a5 5 0 0 0 10 0V3h-3M9 13v3a5 5 0 0 0 10 0v-3m0 0a2 2 0 1 0 0-4 2 2 0 1 0 0 4"/>,
    robot:<><circle cx="9" cy="8" r="3"/><path d="M3 21h12M5 21l2-11m4 1 2 10M11 6l6-3 3 4-7 4m5-3 1 5-3 3m3-3 3 2"/></>,
    home:<path d="m3 10 9-7 9 7v11h-6v-7H9v7H3Z"/>, arrow:<><path d="M5 12h14M13 6l6 6-6 6"/></>, globe:<><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5 7h14M5 17h14"/></>,
    heart:<><path d="M20.8 8.6c0 4.3-8.8 10-8.8 10S3.2 12.9 3.2 8.6a4.7 4.7 0 0 1 8.8-2.2 4.7 4.7 0 0 1 8.8 2.2Z"/><path d="M6 11h3l2-3 2 6 2-3h3"/></>,
    shield:<><path d="M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6Z"/><path d="m8 12 3 3 5-6"/></>,
    brain:<><path d="M12 5a4 4 0 0 0-7 2 4 4 0 0 0-1 6 4 4 0 0 0 3 6c2 1 5-1 5-3V5Zm0 0a4 4 0 0 1 7 2 4 4 0 0 1 1 6 4 4 0 0 1-3 6c-2 1-5-1-5-3M7 10l2 2m8-2-2 2"/></>,
    bone:<path d="M7 4a3 3 0 0 0-4 4 3 3 0 0 0 4 4l5 5a3 3 0 0 0 4 4 3 3 0 0 0 4-4 3 3 0 0 0-4-4l-5-5a3 3 0 0 0-4-4Z"/>,
    digest:<path d="M10 3v6c0 2 3 3 4 1 1-2 5-2 6 1 2 5-3 10-8 10-5 0-8-4-7-8 1-3 3-4 3-7V3"/>,
    spark:<><path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z"/><path d="M20 3v4m-2-2h4"/></>,
    eye:<><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>,
    people:<><circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2"/></>,
    calendar:<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5"/></>,
    check:<path d="m5 12 4 4L19 6"/>, search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>, menu:<path d="M4 6h16M4 12h16M4 18h16"/>, close:<path d="m6 6 12 12M18 6 6 18"/>, plus:<path d="M12 5v14M5 12h14"/>,
    pin:<><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2"/></>, plane:null, message:<path d="M4 4h16v12h-9l-5 4v-4H4Z M8 8h8m-8 4h5"/>, chevron:<path d="m6 9 6 6 6-6"/>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

