// Do not relay third-party gateway cookies, including multiple cookies combined
// into a single Set-Cookie header. Reissue only the app's own opaque session token.
export function sessionCookie(headers, route, status) {
  if (status !== 200) return null;
  if (route === 'logout') return 'pt_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0';
  if (route !== 'login') return null;
  const values = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
  if (!values.length) {
    const value = headers.get('set-cookie');
    if (value) values.push(value);
  }
  for (const value of values) {
    const match = value.match(/(?:^|,\s*)pt_session=([A-Za-z0-9_-]{43})(?=;|$|,)/);
    if (match) return 'pt_session='+match[1]+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=43200';
  }
  return null;
}
