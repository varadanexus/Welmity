// Isolated real React component, synthetic data, browser network disabled except fixture responses.
import {createRequire} from 'node:module';
import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),swc=require('next/dist/build/swc');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=mkdtempSync(path.join(tmpdir(),'welmity-l12b-'));
const source=file=>readFileSync(new URL('../../src/app/admin/'+file,import.meta.url),'utf8');
await swc.loadBindings();
let bundle=`const process={env:{NODE_ENV:'production'}},modules={},cache={};function require(id){if(!cache[id]){const m=cache[id]={exports:{}};modules[id](m,m.exports,require)}return cache[id].exports}`;
function add(id,js){bundle+=`\nmodules[${JSON.stringify(id)}]=function(module,exports,require){\n${js}\n};`}
for(const [name,file] of Object.entries({react:'react','react/jsx-runtime':'react-jsx-runtime','react-dom':'react-dom','react-dom/client':'react-dom-client',scheduler:'scheduler'})){
 add(name,readFileSync(path.join(path.dirname(require.resolve(name.split('/')[0])),'cjs',file+'.production.js'),'utf8'));
}
for(const file of ['command-icons','whatsapp-live-templates']){
 const {code}=await swc.transform(source(file+'.tsx'),{jsc:{target:'es2022',parser:{syntax:'typescript',tsx:true},transform:{react:{runtime:'automatic'}}},module:{type:'commonjs'}});
 add('./'+file,code);
}
add('./whatsapp-live-templates.css','');
bundle+=`require('react-dom/client').createRoot(document.getElementById('root')).render(require('react').createElement(require('./whatsapp-live-templates').default))`;
const now=new Date().toISOString();
const items=Array.from({length:14},(_,i)=>({id:String(i),sid:'HX'+'0'.repeat(31)+i.toString(16),name:'Sample '+i,whatsappName:['appointment_reminder','travel_update','welcome_note','callback_confirmation','partner_update'][i]||'notice_'+i,category:i%3?'marketing':'utility',status:['approved','pending','rejected','paused','disabled','approved','approved'][i%7],language:i%2?'hi':'en',kinds:['twilio/quick-reply'],seen:now,revision:1,purpose:i===0?'appointment_coordination':null,detail:{variables:['1'],components:[{kind:'twilio/quick-reply',supported:true,header:'Visit reminder',body:'Hello {{1}}, please confirm your appointment.',footer:'Example only',buttons:[{type:'QUICK_REPLY',title:'Confirm'}],media:0}]}}));
const browser=await chromium.launch({headless:true});
try{
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:width===390?844:980}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(4500);
  let sync=0,missing=false;
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!=='https://fixture.invalid')return route.abort();
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><style>body{font-family:Arial;background:#f6f9fa;margin:16px}</style><main id="root"></main>'});
   if(url.pathname!=='/api/welmity-whatsapp-templates')return route.abort();
   if(route.request().method()==='POST'){sync++;return route.fulfill({json:{ok:true}})}
   const records=missing?[{...items[0],missing:true},...items.slice(1)]:items;
   return route.fulfill({json:{items:url.searchParams.has('id')?[records[0]]:records,success:now,events:[{started:now,outcome:'success'}],history:[{revision:1,category:'utility',status:'approved',recorded:now}]}});
  });
  await page.goto('https://fixture.invalid/');await page.addStyleTag({content:source('whatsapp-live-templates.css')});await page.addScriptTag({content:bundle});
  await page.locator('.wlt-row').first().waitFor();assert.equal(await page.locator('.wlt-row').count(),10);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:path.join(out,`manager-${width}.png`),fullPage:true});
  await page.getByText('Next',{exact:true}).click();assert.equal(await page.locator('.wlt-row').count(),4);
  await page.getByRole('searchbox').fill('appointment');assert.equal(await page.locator('.wlt-row').count(),1);
  await page.getByLabel('categories').selectOption('marketing');await page.getByText('Clear filters').click();
  await page.getByText('Sync with Twilio').click();await page.waitForTimeout(120);assert.equal(sync,1);
  await page.locator('.wlt-row').first().click();await page.getByText(/Hello Sample 1/).waitFor();
  assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.screenshot({path:path.join(out,`detail-${width}.png`)});await page.keyboard.press('Escape');await page.locator('dialog').waitFor({state:'detached'});
  const approved=page.locator('.wlt-metrics strong').nth(1),before=Number(await approved.textContent());
  missing=true;await page.getByText('Sync with Twilio').click();await page.getByText('Stale evidence',{exact:true}).waitFor();
  assert.equal(Number(await approved.textContent()),before-1);
  assert.equal(await page.locator('.wlt-metrics strong').first().textContent(),String(items.length));
  assert.deepEqual(errors,[]);await page.close();
 }
 console.log('PASS: desktop/mobile manager, pagination, filtering, sync, drawer, preview, keyboard dismissal. Screenshots:',out);
}finally{await browser.close()}