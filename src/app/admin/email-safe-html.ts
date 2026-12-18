// Untrusted email markup is parsed in an inert template, rebuilt using a narrow
// allowlist, then displayed ONLY in a sandboxed, opaque-origin iframe.
const tags=new Set('div p span h1 h2 h3 h4 h5 h6 b strong i em u s strike small big sub sup br hr blockquote pre code ul ol li dl dt dd table thead tbody tfoot tr td th caption colgroup col center font'.split(' '));
const drop=new Set('script style head title meta link base iframe frame frameset object embed applet svg math template form input button select textarea option video audio source track canvas noscript picture'.split(' '));
const voidTags=new Set(['br','hr','col']);
const styles=new Set('color background background-color display font-family font-size font-weight font-style line-height letter-spacing text-align text-decoration text-transform vertical-align white-space word-break overflow-wrap width min-width max-width height max-height margin margin-top margin-right margin-bottom margin-left padding padding-top padding-right padding-bottom padding-left border border-top border-right border-bottom border-left border-color border-width border-style border-radius border-collapse border-spacing table-layout box-sizing text-indent list-style-type font-variant direction border-top-color border-right-color border-bottom-color border-left-color border-top-width border-right-width border-bottom-width border-left-width border-top-style border-right-style border-bottom-style border-left-style border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius min-height font stretch text-decoration-line text-decoration-color text-decoration-style word-spacing overflow-x overflow-y list-style margin-block padding-block'.split(' '));
const escape=(v:string)=>v.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const attr=(k:string,v:string)=>` ${k}="${escape(v)}"`;
export function safeImageSource(value:string,remote:boolean):string|null{
 if(value.length>560000)return null;
 value=value.trim();
 if(/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(value))value=value.replace(/\s/g,'');
 if(/^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(value))return value;
 if(!remote||value.length>2048)return null;
 try{const u=new URL(value);const host=u.hostname.toLowerCase().replace(/\.$/,'');
  // No relative URLs, HTTP, credentials, custom ports, numeric hosts, or obvious local domains.
  if(u.protocol!=='https:'||u.username||u.password||u.port||!host.includes('.')||/^[\d.]+$/.test(host)||host.includes(':')||/(^|\.)(localhost|local|internal|invalid|test|home|lan)$/.test(host))return null;
  return u.href;
 }catch{return null;}
}
export function safeInlineStyle(value:string){
 return value.slice(0,4000).split(';').map(part=>{const i=part.indexOf(':');if(i<1)return '';const key=part.slice(0,i).trim().toLowerCase(),val=part.slice(i+1).trim();
  // No CSS escapes, functions, URLs, imports, custom properties, layout overlays or expressions.
  const simple=val.replace(/(?:rgba?|hsla?)\(\s*[-+0-9.% ,/]+\)/gi,'color');
  if(!styles.has(key)||!val||val.length>180||!/^[-a-zA-Z0-9#%.,'" /+]+$/.test(simple)||/(?:url|expression|javascript|behavior|@import)/i.test(val))return '';
  if(key==='display'&&!/^(?:block|inline|inline-block|table|table-row|table-cell|none|table-row-group)$/i.test(val))return '';
  if((key==='overflow-x'||key==='overflow-y')&&!/^(?:visible|hidden|auto|scroll)$/i.test(val))return '';
  return key+':'+val;
 }).filter(Boolean).join(';');
}
export function safeEmailDocument(raw:string,remote=false,doc:Document=document,inlineImages:Record<string,string>={}){
 if(raw.length>300000)throw Error('HTML preview too large');
 const t=doc.createElement('template');t.innerHTML=raw;
 let nodes=0,images=0;
 function render(node:Node,depth=0):string{
  if(++nodes>12000||depth>80)return '';
  if(node.nodeType===3)return escape(node.textContent??'');
  if(node.nodeType!==1)return '';
  const el=node as Element;const tag=el.localName.toLowerCase();
  if(el.namespaceURI!=='http://www.w3.org/1999/xhtml'||drop.has(tag))return '';
  if(tag==='img'){
   if(++images>60)return '';
   const alt=(el.getAttribute('alt')??'Image').slice(0,300);
   const values=['src','data-src','data-original','originalsrc','data-original-src','data-cid','cid','contentid','data-contentid'].map(k=>el.getAttribute(k)?.trim()??'').filter(Boolean);
   // Match the same canonical identifiers as the server; never navigate to the source as an authenticated URL.
   const keys=(raw:string)=>{const set=new Set<string>();const add=(v:string)=>{v=v.trim().replace(/^cid:/i,'').replace(/^<|>$/g,'');if(v&&v.length<=300&&!/[\s<>\u0000-\u001f]/.test(v))set.add(v);};add(raw);try{add(decodeURIComponent(raw));}catch{}try{const u=new URL(raw,'https://mail.zoho.in');for(const [k,v] of u.searchParams)if(/^(?:contentid|cid|inlineid)$/i.test(k))add(v);const last=u.pathname.split('/').pop()??'';if(/__inline__img__src/i.test(last)){add(last);try{add(decodeURIComponent(last));}catch{}}}catch{}return [...set];};
   let embedded='';for(const value of values){for(const id of keys(value)){if(Object.hasOwn(inlineImages,id)){const candidate=safeImageSource(inlineImages[id],false);if(candidate)embedded=candidate;}}if(embedded)break;}
   // Prefer genuine embedded raster content, then direct sources, then lazy-image attributes.
   // Protocol-relative public images are promoted to HTTPS only after explicit consent.
   const candidates=values.map(v=>v.startsWith('//')?'https:'+v:v);
   const src=embedded||candidates.map(v=>safeImageSource(v,remote)).find(Boolean);
   if(!src){const external=candidates.some(v=>/^https:/i.test(v)),cid=values.some(v=>/^cid:|__inline__img__src/i.test(v));const explanation=cid?'Embedded image unavailable':external&&!remote?'External image blocked':external?'External image unavailable':'Image source not provided or unsupported';return '<span class="image-placeholder" title="'+explanation+'">'+escape(alt||'Image')+' · '+explanation+'</span>';}
   const w=el.getAttribute('width')??'',h=el.getAttribute('height')??'';
   // Skip common tiny tracking pixels even after opt-in; tracking cannot be fully prevented.
   if((/^\d+$/.test(w)&&Number(w)<=2)||(/^\d+$/.test(h)&&Number(h)<=2))return '';
   const imgStyle=safeInlineStyle(el.getAttribute('style')??'');
   return '<img'+attr('src',src)+attr('alt',alt)+(imgStyle?attr('style',imgStyle):'')+( /^\d{1,4}%?$/.test(w)?attr('width',w):'')+( /^\d{1,4}$/.test(h)?attr('height',h):'')+' referrerpolicy="no-referrer" loading="lazy" decoding="async">';
  }
  const inside=Array.from(el.childNodes).map(n=>render(n,depth+1)).join('');
  // Links are deliberately converted into non-interactive text. No navigation or forms.
  if(tag==='a'){const style=safeInlineStyle(el.getAttribute('style')??'');const classes=el.getAttribute('class')??'';const valid=classes.length<=400&&/^[a-zA-Z0-9_ -]+$/.test(classes);return '<a'+attr('class','mail-link'+(valid?' '+classes:''))+(style?attr('style',style):'')+'>'+inside+'</a>';}
  if(!tags.has(tag))return inside;
  let a='';const id=el.getAttribute('id')??'';if(id.length<=120&&/^[a-zA-Z0-9_-]+$/.test(id))a+=attr('id',id);const classes=el.getAttribute('class')??'';if(classes.length<=400&&/^[a-zA-Z0-9_ -]+$/.test(classes))a+=attr('class',classes);const style=safeInlineStyle(el.getAttribute('style')??'');if(style)a+=attr('style',style);
  for(const key of ['width','height','cellpadding','cellspacing','border','colspan','rowspan','span']){const v=el.getAttribute(key);if(v&&/^\d{1,4}%?$/.test(v))a+=attr(key,v);}
  for(const key of ['align','valign','dir']){const v=el.getAttribute(key);if(v&&/^(left|right|center|justify|top|middle|bottom|ltr|rtl|auto)$/i.test(v))a+=attr(key,v);}
  for(const key of ['bgcolor','color','face','size']){const v=el.getAttribute(key);if(v&&v.length<=80&&/^[-a-zA-Z0-9#%, '".]+$/.test(v))a+=attr(key,v);}
  return '<'+tag+a+'>'+(voidTags.has(tag)?'':inside+'</'+tag+'>');
 }
 const body=Array.from(t.content.childNodes).map(n=>render(n)).join('');
 // Constructed stylesheets do not attach to the parent document. Retain only simple style rules.
 const rules:string[]=[];try{for(const el of Array.from(t.content.querySelectorAll('style')).slice(0,12)){const rawCss=el.textContent??'';if(rawCss.length>50000||/@import/i.test(rawCss))continue;const sheet=new CSSStyleSheet();sheet.replaceSync(rawCss);for(const rule of Array.from(sheet.cssRules).slice(0,300)){if(rule.type!==1)continue;const r=rule as CSSStyleRule;const selector=r.selectorText;if(selector.length>180||!/^[-a-zA-Z0-9_ .,#>+~*]+$/.test(selector)||rules.length>=300)continue;const style=safeInlineStyle(r.style.cssText);if(style)rules.push(selector+'{'+style+'}');}}}catch{/* CSS unavailable: inline styles still render */}
 const policy=`default-src 'none'; script-src 'none'; object-src 'none'; frame-src 'none'; connect-src 'none'; font-src 'none'; style-src 'unsafe-inline'; img-src data:${remote?' https:':''}; base-uri 'none'; form-action 'none'; media-src 'none'`;
 return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+policy+'"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html{color-scheme:light}body{margin:0;padding:16px 20px;background:white;color:#222;font:14px/1.45 Arial,sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}pre{white-space:pre-wrap}blockquote{border-left:3px solid #d5e4e8;margin-left:0;padding-left:12px}.image-placeholder{display:inline-block;padding:5px 10px;border:1px dashed #b7c9ce;color:#627580;font-size:12px}.mail-link{color:#176e91;text-decoration:underline}hr{border:0;border-top:1px solid #dbe5e9}</style><style>'+rules.join('')+'</style></head><body>'+body+'</body></html>';
}
