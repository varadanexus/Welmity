import {archive,contactsFile,type Packet} from './whatsapp-export';
const enc=new TextEncoder();
const b=(s:string)=>enc.encode(s);
const decode=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
// Each browser-shaped page is a JPEG XObject. No external font or rendering requests.
async function report(p:Packet,signal:AbortSignal){
 const canvas=document.createElement('canvas');canvas.width=1240;canvas.height=1754;
 const ctx=canvas.getContext('2d')!;ctx.scale(2,2);
 const pages:Uint8Array[]=[];let y=0;
 function text(s:string,x:number,line:number,color:string,font='13px system-ui'){
  ctx.fillStyle=color;ctx.font=font;ctx.fillText(s,x,line,530);
 }
 function begin(){
  ctx.fillStyle='white';ctx.fillRect(0,0,620,877);ctx.fillStyle='#0c3049';ctx.fillRect(0,0,620,62);
  text('WELMITY     /     WhatsApp',38,39,'white','bold 19px system-ui');
  text(p.title,38,90,'#074b50','bold 16px system-ui');text(`${p.range}    •    Exported ${p.date}`,38,113,'#365666','11px system-ui');
  text(`CONFIDENTIAL   •   Authorized use only                                         Page ${pages.length+1}`,38,851,'#365666','12px system-ui');y=147;
 }
 async function finish(){
  if(pages.length>=100)throw Error('Over 100 pages. Select a smaller range.');
  pages.push(decode(canvas.toDataURL('image/jpeg',.89).split(',')[1]));await new Promise(r=>setTimeout(r,0));signal.throwIfAborted();
 }
 begin();
 for(const m of p.messages){
  if(y>770){await finish();begin();}
  text([m.time,m.sender,m.status].filter(Boolean).join('   /   '),38,y,m.sender==='Incoming'?'#086e62':'#275a97','bold 12px system-ui');y+=22;
  ctx.font='13px system-ui';
  for(const part of [m.text,...m.files].join('\n').split('\n')){
   let line='',width=0;
   for(const ch of part){const w=ctx.measureText(ch).width;if(width+w>520){text(line,48,y,'#193649');y+=19;line='';width=0;if(y>810){await finish();begin();ctx.font='13px system-ui';}}line+=ch;width+=w;}
   text(line,48,y,'#193649');y+=19;if(y>810){await finish();begin();ctx.font='13px system-ui';}
  }y+=12;
 }
 await finish();
 const parts:Uint8Array[]=[],offsets:number[]=[];let len=0;
 function add(x:string|Uint8Array){const v=typeof x==='string'?b(x):x;parts.push(v);len+=v.length;}
 function obj(s:string,data?:Uint8Array){offsets.push(len);add(`${offsets.length} 0 obj\n<<${s}${data?' /Length '+data.length:''}>>\n`);if(data){add('stream\n');add(data);add('\nendstream\n');}add('endobj\n');}
 add('%PDF-1.4\n');obj('/Type /Catalog /Pages 2 0 R');obj(`/Type /Pages /Count ${pages.length} /Kids [${pages.map((_,i)=>`${3+i*3} 0 R`).join(' ')}]`);
 pages.forEach((img,i)=>{obj(`/Type /Page /Parent 2 0 R /MediaBox [0 0 620 877] /Resources << /XObject << /I ${4+i*3} 0 R >> >> /Contents ${5+i*3} 0 R`);obj('/Type /XObject /Subtype /Image /Width 1240 /Height 1754 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',img);obj('',b('q 620 0 0 877 0 0 cm /I Do Q'));});
 const start=len;add(`xref\n0 ${offsets.length+1}\n0000000000 65535 f \n${offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')}trailer\n<< /Size ${offsets.length+1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
 const out=new Uint8Array(len);let pos=0;for(const part of parts){out.set(part,pos);pos+=part.length;}return out;
}
export async function renderFile(p:Packet,signal:AbortSignal){
 if(p.rows)return contactsFile(p);
 const {files,name,format,...info}=p;
 const manifest=files.map(({path,state})=>({path,state}));
 const json=JSON.stringify({...info,manifest},null,2);
 const txt=['WELMITY • CONFIDENTIAL',p.title,p.date,p.range,...p.messages.map(m=>[m.time,m.sender,m.status,m.text,...m.files].filter(Boolean).join(' | ')),...manifest.map(m=>m.path+': '+m.state)].join('\r\n');
 if(format==='txt'||format==='json')return b(format==='txt'?txt:json);
 const pdf=await report(p,signal);if(format==='pdf')return pdf;
 if(format!=='zip')throw Error('Unknown format');
 const root=name.slice(0,-4)+'/';const entries:Record<string,string|Uint8Array>={[root+'Conversation.pdf']:pdf,[root+'Conversation.txt']:txt,[root+'Conversation.json']:json,[root+'Manifest.json']:JSON.stringify(manifest,null,2)};
 for(const f of files)if(f.bytes)entries[root+f.path]=decode(f.bytes);
 return archive(entries);
}
export async function protect(data:Uint8Array,password:string,unlock=false){
 if(password.length<12||data.length>48*1024*1024)throw Error('Use at least 12 characters. Maximum file size 48 MiB.');
 const c=crypto.subtle,header=unlock?data.slice(0,32):crypto.getRandomValues(new Uint8Array(32));
 if(!unlock)header.set(b('WLM1'));else if(new TextDecoder().decode(header.slice(0,4))!=='WLM1')throw Error('Not a WELMITY file.');
 const base=await c.importKey('raw',b(password),'PBKDF2',false,['deriveKey']);
 const key=await c.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:header.slice(4,20)},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const params={name:'AES-GCM',iv:header.slice(20),additionalData:header};
 if(unlock)return new Uint8Array(await c.decrypt(params,key,data.slice(32)));
 const encrypted=await c.encrypt(params,key,data.slice());const out=new Uint8Array(32+encrypted.byteLength);out.set(header);out.set(new Uint8Array(encrypted),32);return out;
}