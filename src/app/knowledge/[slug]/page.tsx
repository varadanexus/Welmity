import type { Metadata } from 'next';
import {notFound} from 'next/navigation';
import {articles} from '../../../lib/knowledge';
import {PublicPage,LinkCards} from '../../../components/public-page';
type Props={params:Promise<{slug:string}>};
export function generateStaticParams(){return articles.map(x=>({slug:x.slug}))}
export async function generateMetadata({params}:Props):Promise<Metadata>{const {slug}=await params;const x=articles.find(a=>a.slug===slug);return x?{title:`${x.title} | Welmity`,description:x.summary}:{title:'Guide not found | Welmity'}}
export default async function Page({params}:Props){const {slug}=await params;const x=articles.find(a=>a.slug===slug);if(!x)notFound();return <PublicPage eyebrow={x.category.toUpperCase()} title={x.title} description={x.summary} trail={{label:'Knowledge centre',href:'/knowledge'}}><article className="wrap section guide-body content-narrow">{x.sections.map(([title,body])=><section key={title}><h2>{title}</h2><p>{body}</p></section>)}<div className="guide-notice"><strong>Important</strong><p>General planning information only. Discuss clinical decisions with qualified healthcare professionals.</p></div></article><section className="wrap section short-section"><h2 style={{marginBottom:24}}>Related reading</h2><LinkCards items={articles.filter(a=>a.slug!==slug).slice(0,3).map(a=>({title:a.title,text:a.summary,href:`/knowledge/${a.slug}`}))}/></section></PublicPage>}
