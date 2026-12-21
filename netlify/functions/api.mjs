import localApi from '../../lib/api.mjs';
import {safeOrigin} from '../../lib/security.mjs';
import {sessionCookie} from '../../lib/session-cookie.mjs';
export const config={path:'/api/:route'};

export default async function handler(req,context={}){
  const secret=process.env.POCKET_TASK_DB_SECRET;
  const endpoint=process.env.POCKET_TASK_EDGE_URL;
  if(!secret || !endpoint) return localApi(req,context);
  const route=context.params?.route || new URL(req.url).pathname.split('/').pop();
  const json=(error,status)=>new Response(JSON.stringify({error}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  if(!['GET','POST'].includes(req.method))return json('Method not allowed.',405);
  if(!/^[a-z-]{1,40}$/.test(route))return json('Not found.',404);
  if(req.method==='POST'&&!safeOrigin(req))return json('Invalid request origin.',403);
  const url=new URL(endpoint.replace(/\/$/,'')+'/'+route);
  if(url.protocol!=='https:'||url.hostname!=='dgydvoyjehbfcdttjfap.supabase.co')return json('Service configuration unavailable.',503);
  url.search=new URL(req.url).search;
  const headers={'x-pt-database-key':secret,'x-pt-client-ip':context.ip||'netlify'};
  for(const k of ['cookie','authorization','content-type']){const value=req.headers.get(k);if(value)headers[k]=value;}
  const body=req.method==='POST'?await req.text():undefined;
  if(body&&body.length>12000)return json('Request too large.',413);
  try{
    const r=await fetch(url,{method:req.method,headers,body,redirect:'error',signal:AbortSignal.timeout(20000)});
    const outgoing=new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    const cookie=sessionCookie(r.headers,route,r.status);
    if(route==='login' && r.status===200 && !cookie) return json('Sign-in session could not be established. Please try again.',503);
    if(cookie)outgoing.set('Set-Cookie',cookie);
    return new Response(await r.text(),{status:r.status,headers:outgoing});
  }catch{return json('The service is temporarily unavailable. Please try again later.',503);}
}
