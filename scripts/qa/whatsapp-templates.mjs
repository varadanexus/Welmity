// Isolated real React component, synthetic data, browser network disabled except fixture responses.
import {createRequire} from 'node:module';
import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),swc=require('next/dist/build/swc');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=mkdtempSync(path.join(tmpdir(),'welmity-l12b1-'));
const source=file=>readFileSync(new URL('../../src/app/admin/'+file,import.meta.url),'utf8');
await swc.loadBindings();
let bundle=`const process={env:{NODE_ENV:'production'}},modules={},cache={};function require(id){if(!cache[id]){const m=cache[id]={exports:{}};modules[id](m,m.exports,require)}return cache[id].exports}`;
function add(id,js){bundle+=`\nmodules[${JSON.stringify(id)}]=function(module,exports,require){\n${js}\n};`}
for(const [name,file] of Object.entries({react:'react','react/jsx-runtime':'react-jsx-runtime','react-dom':'react-dom','react-dom/client':'react-dom-client',scheduler:'scheduler'})){
 add(name,readFileSync(path.join(path.dirname(require.resolve(name.split('/')[0])),'cjs',file+'.production.js'),'utf8'));
}
for(const file of ['command-icons','whatsapp-live-templates','whatsapp-template-editor','../../lib/admin/whatsapp-template-builder','../../lib/admin/whatsapp-template-messaging']){
 const {code}=await swc.transform(source(file+(file.startsWith('.')?'.ts':'.tsx')),{jsc:{target:'es2022',parser:{syntax:'typescript',tsx:true},transform:{react:{runtime:'automatic'}}},module:{type:'commonjs'}});
 add(file.startsWith('.')?file:'./'+file,code);
}
add('./whatsapp-live-templates.css','');
bundle+=`require('react-dom/client').createRoot(document.getElementById('root')).render(require('react').createElement(require('./whatsapp-live-templates').default))`;
const now=new Date().toISOString();
const items=Array.from({length:14},(_,i)=>({id:String(i),sid:'HX'+'0'.repeat(31)+i.toString(16),name:'Sample '+i,whatsappName:['appointment_reminder','travel_update','welcome_note','callback_confirmation','partner_update'][i]||'notice_'+i,category:i%3?'marketing':'utility',status:['approved','pending','rejected','paused','disabled','approved','approved'][i%7],language:i%2?'hi':'en',kinds:['twilio/quick-reply'],seen:now,revision:1,purpose:i===0?'appointment_coordination':null,detail:{variables:['1'],components:[{kind:'twilio/quick-reply',supported:true,header:'Visit reminder',body:'Hello {{1}}, please confirm your appointment.',footer:'Example only',buttons:[{type:'QUICK_REPLY',title:'Confirm'}],media:0}]}}));
const browser=await chromium.launch({headless:true});
try{
 for(const width of [1920,1440,1280,1262,1024,768,390,360]){
  const page=await browser.newPage({viewport:{width,height:width===390?844:980}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(4500);
  let sync=0,missing=false,drafts=[],writes=0;
  const shot=async name=>{
   assert.ok(await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog,.wlt-work,.wlt-panel,fieldset')].every(el=>el.scrollWidth<=el.clientWidth+1)),`${width} ${name} overflow`);
   await page.screenshot({path:path.join(out,`${name}-${width}.png`),fullPage:!await page.locator('dialog').count()});
  };
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!=='https://fixture.invalid')return route.abort();
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><style>body{font-family:Arial;background:#f6f9fa;margin:16px}</style><main id="root"></main>'});
   if(url.pathname==='/whatsapp-glyph.svg')return route.fulfill({contentType:'image/svg+xml',body:source('../../../public/whatsapp-glyph.svg')});
   if(url.pathname!=='/api/welmity-whatsapp-templates')return route.abort();
   if(route.request().headers()['x-welmity-action']==='draft'){
    const b=route.request().postDataJSON();if(b.action==='submit')writes++;
    const recovery=b.action==='reconcile'||b.action==='submit';
    const retryEligible=b.action==='reconcile';
    drafts=[{...drafts[0],...b,id:'demo',created:now,updated:now,state:retryEligible?'created':recovery?'approval_unknown':'draft',revision:(b.revision||0)+1,outcome:retryEligible?'retryable':recovery?'uncertain':'saved',retryEligible,
     ...(recovery&&{sid:'HX'+'3'.repeat(32),history:[{revision:5,at:now,state:'approval_unknown',outcome:'uncertain',diagnostic:{stage:'approval',kind:'timeout',http:504}}]})}];
    return route.fulfill({json:{draft:drafts[0]}});
   }
   if(route.request().method()==='POST'){sync++;return route.fulfill({json:{ok:true}})}
   const records=missing?[{...items[0],missing:true},...items.slice(1)]:items;
   return route.fulfill({json:{drafts,enabled:true,infrastructure:true,items:url.searchParams.has('id')?[records[0]]:records,success:now,events:[{started:now,outcome:'success'}],history:[{revision:1,category:'utility',status:'approved',recorded:now}]}});
  });
  await page.goto('https://fixture.invalid/');await page.addStyleTag({content:source('whatsapp-live-templates.css')});await page.addScriptTag({content:bundle});
  await page.locator('.wlt-row').first().waitFor();assert.equal(await page.locator('.wlt-row').count(),10);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await shot('manager');
  await page.getByText('Next',{exact:true}).click();assert.equal(await page.locator('.wlt-row').count(),4);
  await page.getByRole('searchbox').fill('appointment');assert.equal(await page.locator('.wlt-row').count(),1);
  if(await page.locator('.wlt-expand').isVisible())await page.locator('.wlt-expand').click();
  await page.getByLabel('categories').selectOption('marketing');await page.getByText('No matching templates').waitFor();await page.getByText('Clear filters').click();
  for(const btn of await page.locator('.wlt-metrics button').all())await btn.click();
  await page.getByText('All Templates').click();
  if(await page.locator('.wlt-expand').isVisible())await page.locator('.wlt-expand').click();
  await page.getByLabel('Sort by').selectOption('Name Z–A');assert.match(await page.locator('.wlt-row').first().innerText(),/Welcome/);await page.getByLabel('Sort by').selectOption('Default');
  await page.getByText('Sync with Twilio').click();await page.waitForTimeout(120);assert.equal(sync,1);
  await page.locator('[popoverTarget]').first().press('Enter');await page.locator('.wlt-menu:visible').getByText('View details').click();await page.locator('dialog dl').waitFor();await shot('details');
  await page.locator('dialog').getByText('Preview',{exact:true}).click();await page.getByText(/Hello Sample 1/).waitFor();
  assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.screenshot({path:path.join(out,`detail-${width}.png`)});await page.keyboard.press('Escape');await page.locator('dialog').waitFor({state:'detached'});
  const approved=page.locator('.wlt-metrics strong').nth(1),before=Number(await approved.textContent());
  missing=true;await page.getByText('Sync with Twilio').click();await page.getByText('Stale evidence',{exact:true}).waitFor();
  assert.equal(Number(await approved.textContent()),before-1);
  assert.equal(await page.locator('.wlt-metrics strong').first().textContent(),String(items.length));
  await page.getByText('Create Template',{exact:true}).click();const dlg=page.locator('dialog');
  await dlg.getByLabel('Template name').fill('visit_reminder');
  await dlg.getByLabel('Message body').fill('Hello ');await dlg.getByText('Insert Variable').first().click();await page.waitForTimeout(60);await dlg.getByLabel('Message body').press('End');await page.keyboard.insertText(', please confirm your upcoming visit.');
  await shot('builder');await dlg.getByLabel('Local label').fill('Guest');await dlg.getByLabel('Sample value').fill('Sample Guest');await shot('variables');
  await dlg.getByText('Save Draft').click();await dlg.getByText('Review & Submit').click();await shot('variable-review');await dlg.getByText('Back',{exact:true}).click();
  await dlg.getByLabel('Content type').selectOption('whatsapp/card');await dlg.getByLabel('Remove {{1}}').click();await dlg.getByLabel('Message body').fill('Please confirm your upcoming visit.');await dlg.getByLabel('Text header').fill('Visit reminder');
  await dlg.getByText('Quick reply',{exact:true}).click();assert.ok(await dlg.getByText('Website URL',{exact:true}).isDisabled());await dlg.getByLabel('Quick reply title').fill('Confirm');await shot('buttons');
  page.once('dialog',d=>d.dismiss());await page.keyboard.press('Escape');assert.ok(await dlg.isVisible());
  if(await dlg.locator('.wlt-toggle').isVisible()){await dlg.locator('.wlt-toggle').click();await shot('mobile-preview');await dlg.locator('.wlt-toggle').click()}
  await dlg.getByText('Save Draft').click();await dlg.getByText('Review & Submit').click();await shot('review');assert.equal(writes,0);
  await dlg.getByText('Back',{exact:true}).click();await dlg.getByLabel('Close editor').click();await page.getByText('Edit draft',{exact:true}).waitFor();await shot('drafts');
  await page.getByText('Edit draft',{exact:true}).click();await dlg.getByText('Review & Submit').click();await dlg.getByText('Submit for WhatsApp Approval').click();await dlg.waitFor({state:'detached'});assert.equal(writes,1);
  await page.getByText('View submission history').click();await page.getByText('HTTP 504').waitFor();
  assert.equal(await page.getByText('Retry approval',{exact:true}).count(),0);await shot('verification');
  await page.getByText('Check provider status',{exact:true}).click();await page.getByText('Retry approval',{exact:true}).click();
  await dlg.getByText('Review & Submit').click();await dlg.getByText(/Reuse HX/).waitFor();assert.equal(writes,1);await shot('reuse');
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS: desktop/mobile manager, pagination, filtering, sync, drawer, preview, keyboard dismissal. Screenshots:',out);
}finally{await browser.close()}