// Only literal editor tokens survive. Shared by draft restoration and provider submission.
export function cleanRich(v:string){
 return v.replace(/<[^<>]*>|</g,t=>/^<\/?(?:strong|em|b|i|u|p|br|div|ul|ol|li|blockquote|span|font|a)>$/i.test(t)||/^<font face="(Arial|Georgia|monospace)">$/i.test(t)||/^<(div|p|span) style="text-align: (center|left|right);">$/i.test(t)||/^<a href="https:\/\/[^<>"'\s\\]+">$/i.test(t)||/^<img src="data:image\/(png|jpeg);base64,[a-z0-9+/]+={0,2}">$/i.test(t)?t:t==='<'?'&lt;':'');
}
export function escaped(v:string){return v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/\r?\n/g,'<br>')}
