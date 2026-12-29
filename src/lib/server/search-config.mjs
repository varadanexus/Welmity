// Shared with next.config.mjs. Never read request headers to grant activation.
export const origin = 'https://www.welmity.com';
// Route admission only. The current published projection controls each edition.
/** @type {string[]} */
export const releasedLocales=['ar','fr','bn','ru','es','pt','sw','hi','ur'];
export const publicDatabase='https://gokdkwtgudroxvkmibmn.supabase.co';
/** @type {string[]} Former fixed public paths, never private routes. */
export const retiredPublicPaths=[];
export const publicPaths = [
  '/', '/about', '/contact', '/faq', '/how-it-works', '/our-approach', '/partners',
  '/services', '/second-opinion', '/travel-support', '/treatments', '/knowledge',
  '/destinations', '/why-india', '/destinations/india',
];
export const privateRoots = [
  'admin', 'ems', 'auth', 'login', 'logout', 'register', 'account', 'reset-password',
  'portals', 'portal', 'patient', 'hospital', 'referral', 'api', 'dev', 'test',
  'plan', 'partner-planner', 'compare', 'cost-planner', 'doctors', 'hospitals',
  'packages', 'pricing', 'procedures',
];

export function searchBuild(env) {
  if (env.NODE_ENV !== 'production' || env.NETLIFY !== 'true' ||
      env.CONTEXT !== 'production' || !env.DEPLOY_ID ||
      env.SITE_ID !== '02f41e9e-497c-4e0f-ab58-09821a4368ea') return 'preview';
  return env.WELMITY_SEARCH_INDEXING === 'enabled' &&
    env.WELMITY_USE_REMOTE_CATALOG==='true' && env.WELMITY_USE_REMOTE_CMS==='true' &&
    env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'')===publicDatabase &&
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_') ? 'active' : 'suspended';
}

export function searchHeaders(state) {
  const headers = [{key:'X-Robots-Tag', value:'noindex, nofollow, noarchive'}];
  if (state !== 'active') return [{source:'/:path*', headers}];
  return [
    ...privateRoots.map(root => ({source:`/${root}/:path*`, headers})),
    {source:'/:path*', missing:[{type:'host', value:'www\\.welmity\\.com'}], headers},
  ];
}

/** @typedef {{from:string, to:string, permanent:boolean}} RedirectRecord */
/** @param {RedirectRecord[]} records Reviewed legacy public aliases only. */
export function publicRedirects(records = []) {
  const sources = new Set();
  const aliases = records.map(({from, to, permanent}) => {
    // An alias cannot shadow live pages, target another alias or leave this site.
    if (!/^\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(from) || sources.has(from) ||
        privateRoots.includes(from.slice(1)) || publicPaths.includes(from) ||
        !publicPaths.includes(to) || typeof permanent !== 'boolean') {
      throw new Error('Invalid public SEO redirect');
    }
    sources.add(from);
    return {source:from, destination:to, permanent};
  });
  // Only public routes on the exact apex host. Never redirect API/portal traffic.
  const routes = [...publicPaths, '/treatments/:slug', '/specialities/:slug', '/knowledge/:slug'];
  routes.push(...releasedLocales.flatMap(lang=>routes.map(path=>`/${lang}${path==='/'?'':path}`)));
  return [...aliases, ...routes.map(source => ({
    source, has:[{type:'host', value:'welmity\\.com'}],
    destination:origin + source, permanent:true,
  }))];
}