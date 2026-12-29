import phases from 'next/constants.js';
import {templates} from './scripts/clinical-templates.mjs';
import {prepareSearchRuntime} from './scripts/prepare-search-runtime.mjs';
import {sources} from './scripts/search-sources.mjs';
import { searchBuild, searchHeaders, publicRedirects } from './src/lib/server/search-config.mjs';

// Only non-secret build decisions, never credentials.
const search = searchBuild(process.env);
export default function config(phase){
 if(phase===phases.PHASE_PRODUCTION_BUILD||phase===phases.PHASE_DEVELOPMENT_SERVER){
  prepareSearchRuntime({sources,templates,search});
 }
 return {
  env: {
    WELMITY_SEARCH_SOURCES:JSON.stringify(sources),
    WELMITY_CLINICAL_TEMPLATES:JSON.stringify(templates),
    WELMITY_OUTBOUND_BUILD: process.env.CONTEXT === 'production' ? process.env.DEPLOY_ID || '' : '',
    // Netlify exposes CONTEXT and NETLIFY at build time, not to the reporting Function.
    WELMITY_REPORTING_BUILD: process.env.NETLIFY === 'true' && process.env.CONTEXT === 'production' ? 'production' : '',
    WELMITY_SEARCH_BUILD: search,
  },
  trailingSlash: false,
  async headers() { return searchHeaders(search); },
  async redirects() { return publicRedirects(); },
 };
}