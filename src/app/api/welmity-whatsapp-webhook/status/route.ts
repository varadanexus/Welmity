// Reserved status callback route. Do not register it with Twilio.
// Intentionally reads no request body, signature, environment or database.
function unavailable(){return new Response(null,{status:404,headers:{'Cache-Control':'no-store, private','X-Robots-Tag':'noindex, nofollow'}});}
export function GET(){return unavailable();}
export function POST(){return unavailable();}
