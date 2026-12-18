// Owner-only configuration metadata. Never return credentials or provider identifiers.
// Existing OTP delivery and all operational WhatsApp sending remain independent.
if (typeof window !== 'undefined') throw new Error('Server-only module');
type Env = Record<string, string | undefined>;
export function whatsappReadiness(env: Env = process.env) {
  const sid = (key: string, prefix: string) => new RegExp('^' + prefix + '[a-fA-F0-9]{32}$').test(env[key]?.trim() ?? '');
  const checks = {
    account: sid('WELMITY_TWILIO_ACCOUNT_SID', 'AC'),
    apiKey: sid('WELMITY_TWILIO_API_KEY_SID', 'SK'),
    apiSecret: Boolean(env.WELMITY_TWILIO_API_KEY_SECRET?.trim()),
    sender: /^whatsapp:\+[1-9]\d{7,14}$/.test(env.WELMITY_WHATSAPP_FROM?.trim() ?? ''),
    otpTemplate: sid('WELMITY_TWILIO_WHATSAPP_CONTENT_SID', 'HX')
  };
  return {
    provider: 'Twilio' as const,
    checks,
    transportConfigured: checks.account && checks.apiKey && checks.apiSecret && checks.sender,
    otpTransportFlag: env.WELMITY_WHATSAPP_ENABLED === 'true',
    mobileVerificationFlag: env.WELMITY_ADMIN_MOBILE_VERIFICATION_ENABLED === 'true',
    providerVerified: false as const,
    operationsEnabled: false as const
  };
}
