import {templates} from './scripts/clinical-templates.mjs';
import {sources} from './scripts/search-sources.mjs';
import { searchBuild, searchHeaders, publicRedirects } from './src/lib/server/search-config.mjs';

// Only non-secret build decisions, never credentials.
const search = searchBuild(process.env);
export default {
  env: {
    WELMITY_SEARCH_SOURCES:JSON.stringify(sources),
    WELMITY_CLINICAL_TEMPLATES:JSON.stringify(templates),
    WELMITY_OUTBOUND_BUILD: process.env.CONTEXT === 'production' ? process.env.DEPLOY_ID || '' : '',
    WELMITY_SEARCH_BUILD: search,
  },
  trailingSlash: false,
  async headers() { return searchHeaders(search); },
  async redirects() { return publicRedirects(); },
};