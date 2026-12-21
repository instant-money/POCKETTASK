import {configureDb} from './db.mjs';
import {sha,secureEqual} from './security.mjs';
import api from './api.mjs';

// SHA-256 fingerprint of a random, restricted Pocket Task runtime credential.
// A fingerprint is not an authentication credential. The actual secret is in Netlify.
const FINGERPRINT='08c1ce3225b08d8ac228ae302a584e32f7ee9ddb669a6be6509df42febbaff66';
Deno.serve(async (req: Request) => {
  const password=req.headers.get('x-pt-database-key') || '';
  if (!password || password.length>128 || !secureEqual(sha(password),FINGERPRINT)) {
    return new Response(JSON.stringify({error:'Unauthorized'}),{status:401,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  }
  try {
    configureDb(password);
    return await api(req,{params:{route:new URL(req.url).pathname.split('/').pop()},ip:req.headers.get('x-pt-client-ip')||'proxy'});
  } catch {
    return new Response(JSON.stringify({error:'The service is temporarily unavailable.'}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  }
});
