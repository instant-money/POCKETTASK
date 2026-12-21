import test from 'node:test';
import assert from 'node:assert/strict';
import {sessionCookie} from '../lib/session-cookie.mjs';
const token='a'.repeat(43);
test('only application cookie is reissued on the Netlify host',()=>{
  const headers=new Headers();
  headers.append('Set-Cookie','pt_session='+token+'; Max-Age=43200; HttpOnly; Path=/; Secure; SameSite=Strict');
  headers.append('Set-Cookie','__cf_bm=third-party; Domain=.supabase.co; Path=/; Secure; HttpOnly');
  const result=sessionCookie(headers,'login',200);
  assert.match(result,/^pt_session=a{43}; /);
  assert.match(result,/HttpOnly; Secure; SameSite=Strict; Path=\//);
  assert.doesNotMatch(result,/Domain|third-party|__cf_bm/);
});
test('handles a gateway header that combines cookies',()=>{
  const headers={get:()=> '__cf_bm=third-party; Expires=Wed, 21 Oct 2026 00:00:00 GMT; Domain=.supabase.co, pt_session='+token+'; Path=/; Secure'};
  assert.ok(sessionCookie(headers,'login',200)?.startsWith('pt_session='+token));
});
test('missing, invalid and non-login cookies are not forwarded',()=>{
  const h=new Headers({'Set-Cookie':'pt_session=invalid; Domain=.supabase.co'});
  assert.equal(sessionCookie(h,'login',200),null);
  assert.equal(sessionCookie(h,'login',401),null);
  assert.equal(sessionCookie(h,'me',200),null);
  assert.match(sessionCookie(h,'logout',200),/Max-Age=0/);
});
