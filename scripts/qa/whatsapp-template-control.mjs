// Synthetic browser fixtures only. Reuse the template harness's React/SWC loader.
import {createRequire} from 'node:module';
import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),swc=require('next/dist/build/swc');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=mkdtempSync(path.join(tmpdir(),'welmity-l12b11-'));
const source=file=>readFileSync(new URL('../../src/app/admin/'+file,import.meta.url),'utf8');
await swc.loadBindings();
let bundle=`const process={env:{NODE_ENV:'production'}},modules={},cache={};function require(id){if(!cache[id]){const m=cache[id]={exports:{}};modules[id](m,m.exports,require)}return cache[id].exports}`;
function add(id,js){bundle+=`\nmodules[${JSON.stringify(id)}]=function(module,exports,require){\n${js}\n};`}
for(const [name,file] of Object.entries({react:'react','react/jsx-runtime':'react-jsx-runtime','react-dom':'react-dom','react-dom/client':'react-dom-client',scheduler:'scheduler'})){
 add(name,readFileSync(path.join(path.dirname(require.resolve(name.split('/')[0])),'cjs',file+'.production.js'),'utf8'));
}
const files=['command-icons','command-home','command-shell','whatsapp-operations','whatsapp-dashboard','whatsapp-live-templates','whatsapp-template-editor'];
for(const file of [...files,'../../lib/admin/whatsapp-template-builder','../../lib/admin/whatsapp-live-controls','../../lib/admin/whatsapp-pages']){
 const {code}=await swc.transform(source(file+(file.startsWith('.')?'.ts':'.tsx')),{jsc:{target:'es2022',parser:{syntax:'typescript',tsx:true},transform:{react:{runtime:'automatic'}}},module:{type:'commonjs'}});
 add(file.startsWith('.')?file:'./'+file,code);
}
// Unmounted routes and Next links have no network or application bindings in this fixture.
add('next/link',`module.exports=({prefetch,...props})=>require('react').createElement('a',props)`);
add('next/navigation',`module.exports={usePathname:()=>location.pathname,useRouter:()=>({})}`);
add('./command-help',`exports.resolvePageHelp=()=>({title:'Help',steps:[]})`);
add('./whatsapp-inbound',`exports.useWhatsAppInbound=()=>({data:null})`);
add('./command-navigation',`const p=require('../../lib/admin/whatsapp-pages'),ds=[{id:'whatsapp',category:'Communications',title:'WhatsApp',description:'Conversation operations',pages:p.whatsappPages.map(x=>x.id)}];
 module.exports={accountItems:[],securityItems:[],departments:ds,visibleDepartments:()=>ds,departmentItems:()=>p.whatsappPages.map(x=>({...x,label:x.label||x.title||x.id,href:p.whatsappPageHref(x.id)})),departmentHref:()=>'/admin/workspaces/whatsapp',canRead:()=>false}`);
for(const [,id] of [...bundle.matchAll(/require\("(\.\/[^"\n]+)"\)/g)])if(!bundle.includes(`modules[${JSON.stringify(id)}]=`))add(id,'module.exports=()=>null');
bundle+=`\nconst h=require('react').createElement,actor={display_name:'QA Owner',role_name:'Owner',permissions:[],is_owner:true},page=new URLSearchParams(location.search).get('page')||'',workspace=location.pathname==='/admin'?'command':'whatsapp';
require('react-dom/client').createRoot(document.querySelector('main')).render(h(require('./command-shell').default,{actor,page,workspace},workspace==='command'?h(require('./command-home').default,{actor,workspace,stats:[]}):h(require('./whatsapp-dashboard').default,{page:page==='whatsapp-inbox'?'':page})));`;
const css=['admin','command-centre','department-kpis','communications-foundation','whatsapp-workspace','whatsapp-operations','whatsapp-live-templates'].map(n=>source(n+'.css')).join('\n');
const control={master_enabled:false,inbound_enabled:false,outbound_enabled:false,freeform_enabled:false,template_enabled:false,inbound_attachments_enabled:false,outbound_attachments_enabled:false,daily_limit_enabled:true,recipient_limit_enabled:true,budget_enabled:true,daily_limit:25,recipient_daily_limit:3,revision:0,real_contacts_enabled:false};
const now=new Date().toISOString(),browser=await chromium.launch({headless:true});
try{for(const width of [1440,390]){
 const page=await browser.newPage({viewport:{width,height:width===390?844:1024}});page.setDefaultTimeout(5000);
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 let gate={application:false,infrastructure:true,revision:0,history:[]},posts=0;
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!=='https://fixture.invalid')return route.abort();
  if(req.resourceType()==='document')return route.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0;font-family:Arial}</style><main></main>'});
  if(u.pathname==='/whatsapp-glyph.svg')return route.fulfill({contentType:'image/svg+xml',body:source('../../../public/whatsapp-glyph.svg')});
  if(u.pathname==='/api/welmity-whatsapp-live')return route.fulfill({json:{control,templates:[],features:{},metrics:{},errors:[]}});
  if(u.pathname==='/api/welmity-admin')return route.fulfill({json:{available:true,callbackOpen:0,operationsEnabled:false,recent:[],counts:{total:10,open:3,waiting:2,closed:4,archived:1}}});
  if(u.pathname!=='/api/welmity-whatsapp-templates')return route.abort();
  if(req.method()==='POST'){
   assert.equal(req.headers()['x-welmity-action'],'template-control');const v=req.postDataJSON();posts++;
   gate={...gate,application:v.enabled,revision:posts,history:[{actor:'QA Owner',at:now,previous:!v.enabled,value:v.enabled,revision:posts,id:String(posts),outcome:'applied'}]};
  }
  if(req.method()==='POST'||u.searchParams.has('view'))return route.fulfill({json:gate});
  const form={name:'visit_update',category:'UTILITY',language:'en',kind:'twilio/text',body:'Your sample visit is confirmed.',header:'',footer:'',fields:[],buttons:[]};
  return route.fulfill({json:{enabled:false,infrastructure:true,drafts:[{form,id:'qa',revision:1,state:'draft',created:now,updated:now,outcome:'saved'}],items:[{id:'qa',name:'visit_update',whatsappName:'visit_update',kinds:['twilio/text'],status:'approved',language:'en',category:'utility',seen:now}],events:[{outcome:'success',started:now}],success:now}});
 });
 async function show(query){await page.goto('https://fixture.invalid/admin'+(query===null?'':'/workspaces/whatsapp?page='+query));await page.addStyleTag({content:css});await page.addScriptTag({content:bundle})}
 async function shot(name){await page.waitForTimeout(250);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:path.join(out,`${name}-${width}.png`)})}
 async function masks(selector){const els=page.locator(selector);await els.first().waitFor();assert.ok(await els.evaluateAll(list=>list.every(el=>{const s=getComputedStyle(el);return s.maskImage.includes('whatsapp-glyph.svg')&&s.backgroundColor===s.color&&s.color===getComputedStyle(el.parentElement).color&&el.clientWidth===el.clientHeight&&el.clientWidth>0}))) }
 await show(null);const brand=page.locator('.wc-card-icon image');await brand.waitFor();assert.equal(await brand.getAttribute('href'),'/whatsapp-glyph.svg');await brand.scrollIntoViewIfNeeded();await shot('command');
 await show('whatsapp-inbox');await masks('.wk-icon svg[style*="mask"]');assert.equal(await page.locator('.wk-icon svg').first().evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(0, 122, 120)');await shot('dashboard');
 if(width<820)await page.getByLabel('Expand navigation').click();await masks('.wc-sidebar a[aria-current] svg');await masks('.wc-sidebar a:not([aria-current]) svg[style*="mask"]');await shot('sidebar');
 const settings='whatsapp-operations&section=templates';await show(settings);const panel=page.getByRole('region',{name:'Template Management'});await panel.getByText('Disabled by Operations Control.').waitFor();await panel.scrollIntoViewIfNeeded();await shot('operations-disabled');
 page.once('dialog',d=>d.dismiss());await panel.getByRole('switch').click();assert.equal(posts,0);page.once('dialog',d=>d.accept());await panel.getByRole('switch').click();await panel.getByText('Template creation and approval enabled.').waitFor();await panel.scrollIntoViewIfNeeded();await shot('operations-enabled');
 await panel.getByRole('switch').click();await panel.getByText('Disabled by Operations Control.').waitFor();assert.equal(posts,2);gate.infrastructure=false;await show(settings);await panel.getByText(/infrastructure capability disabled/).waitFor();await panel.scrollIntoViewIfNeeded();await shot('infrastructure-off');
 await show('whatsapp-live-templates');await masks('.wlt header svg[style*="mask"]');await page.locator('.wlt-row').waitFor();await shot('manager');await page.getByText('Drafts',{exact:true}).click();await page.getByText('Edit draft',{exact:true}).click();await page.getByText('Submit for Approval').click();assert.ok(await page.getByText('Confirm submission').isDisabled());await page.locator('dialog').getByText(/disabled in Operations Control/).waitFor();await shot('builder-disabled');await page.close();
}}finally{await browser.close()}
console.log('PASS synthetic management, review and icon fixtures:',out);