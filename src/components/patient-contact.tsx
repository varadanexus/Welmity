'use client';

import Link from 'next/link';
import {useState} from 'react';
import AmityLiveEnquiry from './amity-live-enquiry';
import {Icon} from './public-home';

const topics = [
  {
    title: 'Finding the right care',
    detail: 'Ask about specialist experience, facilities and language support.',
    href: '/treatments', action: 'Browse care guides'
  },
  {
    title: 'Understanding treatment costs',
    detail: 'Separate hospital charges from travel, accommodation and companion costs.',
    href: '/cost-planner', action: 'Build a private budget'
  },
  {
    title: 'Preparing for a second opinion',
    detail: 'List your questions. Ask the specialist how to share records securely.',
    href: '/second-opinion', action: 'Request a specialist review'
  },
  {
    title: 'Planning travel with family',
    detail: 'Check companion beds, accessible transport and the cost of changing both tickets.',
    href: '/travel-support', action: 'Explore travel support'
  }
];

export default function PatientContact({contactPage=false}:{contactPage?:boolean}){
  const [selected,setSelected]=useState(0);
  const topic=topics[selected];
  return <section id="callback" className={contactPage?'patient-contact contact-page':'patient-contact'} aria-labelledby="contact-title">
    {contactPage&&<nav className="wrap contact-trail" aria-label="Breadcrumb"><Link href="/">Home</Link> / <span aria-current="page">Contact</span></nav>}
    <div className="wrap contact-layout">
      <div className="contact-copy">
        <p className="eyebrow">Patients &amp; families</p>
        {contactPage?<h1 id="contact-title">Contact and assistance</h1>:<h2 id="contact-title">What do you need help with?</h2>}
        <p>Choose a topic to find your next step.</p>
        <div className="contact-topics" role="group" aria-label="Planning topics">
          {topics.map((item,i)=><button type="button" key={item.href}
            aria-pressed={selected===i} aria-controls="topic-guide" onClick={()=>setSelected(i)}>
              <span aria-hidden="true">0{i+1}</span>{item.title}
          </button>)}
        </div>
        <div id="topic-guide" aria-live="polite">
          <p key={topic.href}>{topic.detail}</p>
          <Link href={topic.href} className="editorial-link">{topic.action} <Icon name="arrow" size={18}/></Link>
        </div>
        {contactPage&&<p className="partner-route"><Link href="/partners#hospitals">Hospitals</Link> · <Link href="/partners#referrals">Referral partners</Link></p>}
      </div>
      <div className="request-area">
        <AmityLiveEnquiry source="contact" service={contactPage?"contact":"callback"}/>
      </div>
    </div>
  </section>;
}
