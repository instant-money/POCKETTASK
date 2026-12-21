import {test} from 'node:test';
import assert from 'node:assert/strict';
import {code,validCode,hashPassword,verifyPassword,amountPaise,validEmail,email,validTelegram,telegram,telegramLink,secureEqual,safeOrigin} from '../lib/security.mjs';
test('unique-format registration codes',()=>{const set=new Set(Array.from({length:10000},()=>code()));assert.equal(set.size,10000);assert.ok([...set].every(validCode));});
test('email and Telegram validation',()=>{assert.equal(email(' Name@Example.COM '),'name@example.com');assert.ok(validEmail('name@example.com'));assert.equal(validEmail('name@foo'),false);assert.equal(telegram('@pocket_staff'),'pocket_staff');assert.ok(validTelegram('pocket_staff'));assert.equal(validTelegram('https://evil.com'),false);assert.equal(validTelegram('12345678'),false);});
test('Telegram link only carries the code, not customer name or email',()=>{const id='PT-ABCDEF123456',u=new URL(telegramLink('pocket_staff',id));assert.equal(u.hostname,'t.me');assert.equal(u.pathname,'/pocket_staff');assert.ok(u.searchParams.get('text').includes(id));assert.throws(()=>telegramLink('evil.com',id));});
test('amount validation uses exact integer paise',()=>{assert.equal(amountPaise('12.34'),1234);assert.equal(amountPaise('1.2'),120);for(const x of ['0','-1','1.999','1e4','NaN','10000000'])assert.equal(amountPaise(x),null);});
test('passwords are salted and verified',async()=>{const p='strong-test-only-password';const a=await hashPassword(p),b=await hashPassword(p);assert.notEqual(a,b);assert.equal(await verifyPassword(p,a),true);assert.equal(await verifyPassword('wrong password',a),false);});
test('API secret comparison and request origin',()=>{assert.ok(secureEqual('abc','abc'));assert.equal(secureEqual('abc','abcd'),false);assert.equal(safeOrigin(new Request('https://pocket.example/api/payment',{headers:{origin:'https://pocket.example'}})),true);assert.equal(safeOrigin(new Request('https://pocket.example/api/payment',{headers:{origin:'https://evil.example'}})),false);});
test('Telegram profile URLs are accepted without allowing arbitrary redirects',()=>{
  assert.equal(telegram('https://t.me/pocket_staff'),'pocket_staff');
  assert.equal(telegram('https://telegram.me/Pocket_Staff/'),'Pocket_Staff');
  for(const s of ['https://t.me.evil.test/pocket_staff','https://evil.test/pocket_staff','https://t.me@evil.test/pocket_staff','http://t.me/pocket_staff','https://t.me/pocket_staff?start=unexpected','https://t.me/+invite','https://t.me/pocket_staff/other'])assert.equal(telegram(s),'',s);
  assert.equal(new URL(telegramLink('https://t.me/pocket_staff','PT-ABCDEF123456')).pathname,'/pocket_staff');
});
