export function productionTotp(env:Record<string,string|undefined>){
  return env.NODE_ENV==='production' && env.WELMITY_ADMIN_ORIGIN==='https://www.welmity.com'
    && env.WELMITY_ADMIN_PRODUCTION_TOTP_ENABLED==='true'
    && (env.CONTEXT===undefined || env.CONTEXT==='production');
}
