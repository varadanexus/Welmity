// Literal editor values only: no CSS functions other than numeric rgb, URLs or custom attributes.
function formatting(tag:string){
 if(/^<font(?: (?:face="(?:Arial|Georgia|monospace)"|size="[1-7]"|color="#[a-f\d]{6}")){1,3}>$/i.test(tag))return true;
 const match=tag.match(/^<(?:span|div|p|b|i|u|li|ol|ul|font)(?: (?:face="(?:Arial|Georgia|monospace)"|size="[1-7]"|color="#[a-f\d]{6}")){0,3} style="([^"<>]{1,240})">$/i);
 return !!match&&match[1].split(';').every(s=>!s.trim()||/^(?:(?:background-color|color):\s*(?:#[a-f\d]{6}|rgb\(\d{1,3},\s*\d{1,3},\s*\d{1,3}\))|text-align:\s*(?:left|center|right)|font-family:\s*(?:Arial|Georgia|monospace)|font-size:\s*(?:xx-small|x-small|small|medium|large|x-large|xx-large))$/i.test(s.trim()));
}
export function mailLink(value:string){
 const url=value.trim();
 if(/[\x00-\x1f\x7f<>"\\]/.test(url))return '';
 if(/^tel:/i.test(url))return /^tel:\+?(?=[\d(). -]*\d)[\d(). -]+(?:;ext=\d+)?$/i.test(url)?url.replaceAll(' ',''):'';
 if(/\s/.test(url)||!URL.canParse(url))return '';
 if(/^https?:\/\/[^/?#]/i.test(url)&&new URL(url).hostname)return url;
 return /^mailto:[^@?,]+@[^@?,]+(?:,[^@?,]+@[^@?,]+)*(?:\?.*)?$/i.test(url)&&!/%0[ad]/i.test(url)?url:'';
}
function anchor(tag:string){
 const href=/^<a href="([^"<>]+)">$/i.exec(tag)?.[1];
 return !!href&&href===href.trim()&&!!mailLink(href.replaceAll('&amp;','&'));
}
export function cleanRich(v:string){
 return v.replace(/<[^<>]*>|</g,t=>/^<\/?(?:strong|em|b|i|u|p|br|div|ul|ol|li|blockquote|span|font|a)>$/i.test(t)||formatting(t)||anchor(t)||/^<img src="data:image\/(png|jpeg);base64,[a-z0-9+/]+={0,2}">$/i.test(t)?t:t==='<'?'&lt;':'');
}
export function escaped(v:string){return v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/\r?\n/g,'<br>')}
