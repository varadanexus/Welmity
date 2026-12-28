// Embed only the production build's non-secret deploy ID, not runtime credentials.
export default {
  env: {WELMITY_OUTBOUND_BUILD: process.env.CONTEXT === 'production' ? process.env.DEPLOY_ID || '' : ''}
};