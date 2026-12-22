import Link from 'next/link';

const steps = [
 ['Discover','Write down what you want a specialist to clarify.','Prepare questions','/knowledge/prepare-for-specialist-review'],
 ['Explore','Check credentials and ask for each proposal in writing.','Compare options','/compare'],
 ['Coordinate','Confirm dates, travel requirements and an accessible place to stay.','Plan your stay','/travel-support'],
 ['Recover','Ask your care team how long to stay and when you can travel.','Review travel questions','/knowledge/questions-before-medical-travel'],
 ['Continue','Agree who will arrange follow-up and whom to call with concerns.','Plan follow-up','/knowledge/continuity-of-care'],
];
export function Timeline(){
 return <ol className="passage">{steps.map(([title,text,label,href],i)=><li key={title}>
   <span aria-hidden="true">0{i+1}</span><h3>{title}</h3><p>{text}</p>
   <Link className="editorial-link" href={href}>{label}</Link>
 </li>)}</ol>;
}