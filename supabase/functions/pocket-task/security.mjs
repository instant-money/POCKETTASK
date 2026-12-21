import {Buffer} from 'node:buffer';
import {randomBytes, scrypt, timingSafeEqual, createHash} from 'node:crypto';
import {promisify} from 'node:util';
const derive = promisify(scrypt);
export const sha = value => createHash('sha256').update(String(value)).digest('hex');
export const token = () => randomBytes(32).toString('base64url');
export const code = () => 'PT-' + randomBytes(6).toString('hex').toUpperCase();
export const email = v => String(v ?? '').trim().toLowerCase();
export const validEmail = v => v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export const name = v => String(v ?? '').trim().replace(/\s+/g,' ');
export const validTelegram = v => /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(v);
export function telegram(v) {
  const raw=String(v ?? '').trim();
  const legacy=raw.replace(/^@/,'');
  if(validTelegram(legacy))return legacy;
  try {
    const u=new URL(raw);
    if(u.protocol!=='https:' || !['t.me','telegram.me'].includes(u.hostname.toLowerCase()) || u.username || u.password || u.port || u.hash || u.search)return '';
    const match=u.pathname.match(/^\/([A-Za-z][A-Za-z0-9_]{4,31})\/?$/);
    return match?match[1]:'';
  } catch {return '';}
}
export function telegramProfileLink(v) {
  const username=telegram(v);
  if(!validTelegram(username))throw Error('Invalid Telegram profile link');
  return 'https://t.me/'+username;
}
export const normalizeCode = v => String(v ?? '').trim().toUpperCase();
export const validCode = v => /^PT-[A-F0-9]{12}$/.test(v);
export const validPassword = v => typeof v === 'string' && v.length >= 12 && v.length <= 128;
export const validUuid = v => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password,salt,64);
  return 'scrypt:' + salt + ':' + key.toString('hex');
}
export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || password.length > 128) return false;
  const [,salt,key] = String(stored || '').split(':');
  if (!salt || !/^[a-f0-9]{128}$/.test(key || '')) return false;
  const actual = await derive(password, salt, 64);
  return timingSafeEqual(actual, Buffer.from(key,'hex'));
}
export function secureEqual(a,b) {
  return typeof a === 'string' && typeof b === 'string' && timingSafeEqual(Buffer.from(sha(a),'hex'),Buffer.from(sha(b),'hex'));
}
export function telegramLink(username, customerCode) {
  if (!validCode(customerCode)) throw Error('Invalid Telegram destination');
  return telegramProfileLink(username) + '?text=' + encodeURIComponent('Hello Pocket Task! My registration code is ' + customerCode + '.');
}
export function amountPaise(value) {
  const s = String(value ?? '').trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  const [whole,decimal=''] = s.split('.');
  const paise = Number(whole)*100+Number(decimal.padEnd(2,'0'));
  return paise > 0 && paise <= 999999999 ? paise : null;
}
export function safeOrigin(req) {
  const o = req.headers.get('origin');
  return !o || o === new URL(req.url).origin;
}
