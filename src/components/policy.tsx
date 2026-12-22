import SiteShell from './site-chrome';
import {Reading} from './reading';
import {Email} from './email';
import {policies,type Box} from '../lib/contacts';
import {clauses} from '../lib/policy-clauses';
export function Policy({slug}:{slug:keyof typeof policies}){
 const box:Box=slug==='grievance'?'grievances':slug==='accessibility'?'support':['privacy','patient-consent','data-protection','cookie-policy'].includes(slug)?'privacy':'legal';
 return <SiteShell><section className="parchment"><div className="wrap section"><p className="eyebrow">Legal &amp; Policy Centre</p><h1>{policies[slug]}</h1><p>WELMITY · Varada Nexus Private Limited</p><Email box={box}/></div></section><Reading sections={clauses[slug]} legal/><section className="wrap section no-print"><h2>Contact and related policies</h2><div className="tiles">{(['legal','privacy','compliance','security','grievances'] as const).map((k,i)=><div key={k}><strong>{['Legal correspondence','Privacy','Compliance','Security','Grievances'][i]}:</strong><Email box={k}/></div>)}</div><nav className="tiles">{Object.entries(policies).filter(([k])=>k!==slug).map(([k,v])=><a key={k} className="line" href={'/'+k}>{v} →</a>)}</nav></section></SiteShell>
}
