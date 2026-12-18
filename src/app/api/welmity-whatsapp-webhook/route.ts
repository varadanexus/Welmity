// Reserved operational endpoint. Do not configure Twilio to call this route.
// Intentionally reads no request body, header, credentials, or database.
function unavailable(){return new Response(null,{status:404,headers:{'Cache-Control':'no-store, private','X-Robots-Tag':'noindex, nofollow'}});}
export function GET(){return unavailable();}
export function POST(){return unavailable();}
