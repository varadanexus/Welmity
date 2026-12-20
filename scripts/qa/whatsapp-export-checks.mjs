import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {contactsFile,archive} from '../../src/lib/admin/whatsapp-export.ts';
const report=readFileSync(new URL('../../src/lib/admin/whatsapp-report.ts',import.meta.url),'utf8');
const {protect}=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(report.replace(/^import .*;\r?\n/,''))).toString('base64'));
const decode=data=>new TextDecoder().decode(data);
const rows=['=SUM(1,2)',' \t@cmd','-2','+23','\r=1','भारत 王 李 😊','أحمد','Zoë'].map(name=>({name,phone:'+999999999',notes:'line\r\nBEGIN:VCARD'}));
const get=format=>contactsFile({columns:['name','phone','notes'],format,rows});
for(const format of ['csv','xlsx','vcf']){
 const text=decode(get(format));assert(text.includes('भारत 王 李 😊')&&text.includes('أحمد')&&text.includes('Zoë'));
 if(format==='csv'){for(const {name} of rows.slice(0,5))assert(text.includes(`"'${name}"`));assert(text.includes(`"'+999999999"`));}
 if(format==='xlsx')assert(text.includes('inlineStr')&&!text.includes('<f>')&&text.includes('+999999999'));
 if(format==='vcf')assert.equal(text.split('\r\n').filter(x=>x==='BEGIN:VCARD').length,8);
 const password='Synthetic Only '+format,sealed=await protect(get(format),password);
 await assert.rejects(protect(sealed,password+'!',true));assert.deepEqual(await protect(sealed,password,true),get(format));
 console.log('PASS',format,'Unicode, formatting, protected round trip and wrong password denial');
}
assert.throws(()=>archive({'../secret':'no'}));console.log('PASS path traversal denied');
