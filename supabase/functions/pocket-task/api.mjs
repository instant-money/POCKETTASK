import {randomUUID} from 'node:crypto';
import {db,init,tx,rateLimit} from './db.mjs';
import {sha,token,code,email,validEmail,name,telegram,validTelegram,normalizeCode,validCode,validPassword,validUuid,hashPassword,verifyPassword,telegramLink,telegramProfileLink,amountPaise,safeOrigin} from './security.mjs';

export const config = {path:'/api/:route'};
const COOKIE='pt_session';
const validStaffPassword=p=>typeof p==='string'&&p.length>=8&&p.length<=128&&p.trim().length>=8;
const SESSION_SECONDS=60*60*12;
class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
function fail(status,message){throw new HttpError(status,message);}
function json(data,status=200,headers={}){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});}
const cookie = (req,value,age) => COOKIE+'='+value+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age+(new URL(req.url).protocol==='https:'?'; Secure':'');
function session(req){return (req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';}
async function body(req){
  if (!req.headers.get('content-type')?.toLowerCase().includes('application/json')) fail(415,'JSON content type required.');
  const raw=await req.text(); if(raw.length>12000)fail(413,'Request too large.');
  try{const b=JSON.parse(raw);if(!b||Array.isArray(b)||typeof b!=='object')throw Error();return b;}catch{fail(400,'Invalid request.');}
}
async function user(req){
  const t=session(req); if(!t || t.length>100)fail(401,'Please sign in.');
  const r=await db().query('SELECT s.id,s.name,s.email,s.role,s.telegram FROM pocket_task.sessions x JOIN pocket_task.staff s ON s.id=x.staff_id WHERE x.token_hash=$1 AND x.expires_at>now() AND s.active AND s.deleted_at IS NULL AND s.password_ready IS DISTINCT FROM false',[sha(t)]);
  if(!r.rowCount)fail(401,'Please sign in.');return r.rows[0];
}
function superOnly(u){if(u.role!=='super')fail(403,'Super administrator access required.');}
async function customer(c,u,codeValue,lock=false){
  const v=normalizeCode(codeValue);if(!validCode(v))fail(400,'Enter a valid Pocket Task registration code.');
  const r=await c.query(`SELECT x.*, s.name AS agent_name, p.name AS paid_by_name FROM pocket_task.customers x JOIN pocket_task.staff s ON x.assigned_to=s.id LEFT JOIN pocket_task.staff p ON x.paid_by=p.id WHERE x.code=$1 AND ($2='super' OR x.assigned_to=$3) ${lock?'FOR UPDATE OF x':''}`,[v,u.role,u.id]);
  if(!r.rowCount)fail(404,'Code not found or not assigned to your account.');return r.rows[0];
}
const ipKey = (context) => sha(context?.ip || 'local');
const moneyOutput = row=>({...row,amount_paise:Number(row.amount_paise)});
export default async function handler(req,context={}){
  const route=context.params?.route || new URL(req.url).pathname.split('/').pop();
  const method=req.method;
  try{
    if(!['GET','POST'].includes(method))fail(405,'Method not allowed.');
    if(method==='POST'&&!safeOrigin(req))fail(403,'Invalid request origin.');
    await init();
    if(route==='register' && method==='POST'){
      const b=await body(req), n=name(b.name), e=email(b.email);
      if(n.length<2||n.length>100||!validEmail(e)||b.consent!==true)fail(400,'Enter your full name, valid email, and consent to continue.');
      if(b.website)fail(400,'Invalid request.');
      if(!await rateLimit('register:'+ipKey(context),12,600))fail(429,'Too many registrations. Try again in a few minutes.');
      const result=await tx(async c=>{
        await c.query('SELECT pg_advisory_xact_lock(491672105)');
        const a=await c.query("SELECT id,name,telegram FROM pocket_task.staff WHERE role='agent' AND active AND deleted_at IS NULL AND password_ready IS DISTINCT FROM false AND telegram IS NOT NULL ORDER BY assignment_turn ASC, created_at ASC,id ASC LIMIT 1 FOR UPDATE");
        if(!a.rowCount)fail(503,'No representative is available right now. Please try again later.');
        const agent=a.rows[0];
        let customerCode;
        for(let i=0;i<8;i++){
          customerCode=code();
          const r=await c.query("INSERT INTO pocket_task.customers(id,code,name,email,assigned_to,telegram) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(code) DO NOTHING RETURNING id",[randomUUID(),customerCode,n,e,agent.id,agent.telegram]);
          if(r.rowCount)break;
          customerCode=null;
        }
        if(!customerCode)fail(503,'Please try again.');
        await c.query("UPDATE pocket_task.staff SET last_assigned=clock_timestamp(),assignment_turn=(SELECT coalesce(max(assignment_turn),0)+1 FROM pocket_task.staff WHERE role='agent') WHERE id=$1",[agent.id]);
        return {code:customerCode,name:n,email:e,agent_name:agent.name,telegram:agent.telegram,telegram_profile_url:telegramProfileLink(agent.telegram),telegram_url:telegramLink(agent.telegram,customerCode)};
      });
      return json(result,201);
    }
    if(route==='login' && method==='POST'){
      const b=await body(req), e=email(b.email);
      if(!validEmail(e)||typeof b.password!=='string'||b.password.length>128)fail(401,'Invalid email or password.');
      if(!await rateLimit('login-ip:'+ipKey(context),25,900)||!await rateLimit('login-account:'+sha(e),8,900))fail(429,'Too many login attempts. Try again in 15 minutes.');
      return await tx(async c=>{
        const r=await c.query('SELECT id,name,email,role,telegram,password_hash,active,password_ready FROM pocket_task.staff WHERE lower(email)=$1 AND deleted_at IS NULL FOR UPDATE',[e]);
        const row=r.rows[0];
        if(!row||!row.active||row.password_ready===false||!await verifyPassword(b.password,row.password_hash))fail(401,'Sign-in failed. Check your work email and exact password, or ask your administrator to enable the account and reset its password.');
        await c.query('DELETE FROM pocket_task.limits WHERE key=$1',['login-account:'+sha(e)]);
        if(row.role==='agent'&&row.password_ready===null)await c.query('UPDATE pocket_task.staff SET password_ready=true WHERE id=$1',[row.id]);
        const t=token();
        await c.query("INSERT INTO pocket_task.sessions(token_hash,staff_id,expires_at) VALUES($1,$2,now()+interval '12 hours')",[sha(t),row.id]);
        const {password_hash,active,password_ready,...profile}=row;return json({user:profile},200,{'Set-Cookie':cookie(req,t,SESSION_SECONDS)});
      });
    }
    if(route==='logout' && method==='POST'){
      const t=session(req);if(t)await db().query('DELETE FROM pocket_task.sessions WHERE token_hash=$1',[sha(t)]);
      return json({ok:true},200,{'Set-Cookie':cookie(req,'',0)});
    }
    if(route==='integration-stats' && method==='GET'){
      const match=(req.headers.get('authorization')||'').match(/^Bearer (pt_[a-f0-9]{64})$/);
      if(!match)fail(401,'Invalid integration key.');
      const key=await db().query('SELECT 1 FROM pocket_task.integration_keys WHERE key_hash=$1 AND active',[sha(match[1])]);
      if(!key.rowCount)fail(401,'Invalid integration key.');
      const r=await db().query("SELECT count(*)::int AS customers,count(*) FILTER(WHERE status='paid')::int AS paid,count(*) FILTER(WHERE status='unpaid')::int AS unpaid,coalesce(sum(amount_paise),0)::bigint AS collected_paise FROM pocket_task.customers");
      return json(r.rows[0]);
    }
    const u=await user(req);
    if(route==='me' && method==='GET')return json({user:u});
    if(route==='verify' && method==='POST'){
      const b=await body(req);
      if(!await rateLimit('verify:'+u.id,60,60))fail(429,'Too many attempts. Try again shortly.');
      const row=await tx(async c=>{
        const x=await customer(c,u,b.code,true);
        await c.query('UPDATE pocket_task.customers SET verified_at=coalesce(verified_at,now()),verified_by=coalesce(verified_by,$2),updated_at=now() WHERE id=$1',[x.id,u.id]);
        return customer(c,u,b.code);
      });
      return json({customer:moneyOutput(row)});
    }
    if(route==='payment' && method==='POST'){
      const b=await body(req);
      if(!['paid','unpaid'].includes(b.status))fail(400,'Select paid or unpaid.');
      const amount=b.status==='paid'?amountPaise(b.amount):0;
      if(amount===null)fail(400,'Enter a valid amount in INR, greater than zero.');
      const row=await tx(async c=>{
        const x=await customer(c,u,b.code,true);if(!x.verified_at)fail(409,'Verify this code before updating payment.');
        await c.query("UPDATE pocket_task.customers SET status=$2,amount_paise=$3,paid_by=CASE WHEN $2='paid' THEN $4::uuid ELSE NULL END,updated_at=now() WHERE id=$1",[x.id,b.status,amount,u.id]);
        await c.query('INSERT INTO pocket_task.payment_events(id,customer_id,actor_id,old_status,new_status,old_amount_paise,new_amount_paise) VALUES($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),x.id,u.id,x.status,b.status,x.amount_paise,amount]);
        return customer(c,u,b.code);
      });
      return json({customer:moneyOutput(row)});
    }
    if(route==='password' && method==='POST'){
      const b=await body(req);if(!(u.role==='agent'?validStaffPassword(b.new_password):validPassword(b.new_password)))fail(400,u.role==='agent'?'Use a password with 8–128 characters.':'Use a password with 12–128 characters.');
      if(!await rateLimit('password:'+u.id,5,900))fail(429,'Try again later.');
      const row=await db().query('SELECT password_hash FROM pocket_task.staff WHERE id=$1',[u.id]);
      if(!await verifyPassword(b.current_password,row.rows[0].password_hash))fail(400,'Current password is incorrect.');
      const hash=await hashPassword(b.new_password);
      await tx(async c=>{await c.query('UPDATE pocket_task.staff SET password_hash=$2 WHERE id=$1',[u.id,hash]);await c.query('DELETE FROM pocket_task.sessions WHERE staff_id=$1 AND token_hash<>$2',[u.id,sha(session(req))]);});
      return json({ok:true});
    }
    superOnly(u);
    if(route==='dashboard' && method==='GET'){
      const q=new URL(req.url).searchParams, page=Math.max(1,Math.min(100000,Number(q.get('page'))||1)), search=String(q.get('search')||'').trim().slice(0,100), status=q.get('status')||'all';
      const stats=await db().query("SELECT count(*)::int AS total,count(*) FILTER(WHERE status='paid')::int AS paid,count(*) FILTER(WHERE status='unpaid')::int AS unpaid,coalesce(sum(amount_paise),0)::bigint AS collected_paise,count(*) FILTER(WHERE verified_at IS NOT NULL)::int AS verified FROM pocket_task.customers");
      const agents=await db().query(`SELECT s.id,s.name,s.email,s.telegram,s.active,s.password_ready,s.created_at,
        (SELECT count(*)::int FROM pocket_task.customers c WHERE c.assigned_to=s.id) AS assigned,
        (SELECT count(*)::int FROM pocket_task.customers c WHERE c.assigned_to=s.id AND c.status='paid') AS paid,
        (SELECT coalesce(sum(amount_paise),0) FROM pocket_task.customers c WHERE c.paid_by=s.id AND c.status='paid') AS collected_paise
        FROM pocket_task.staff s WHERE s.role='agent' AND s.deleted_at IS NULL ORDER BY s.created_at DESC`);
      const where="WHERE ($1='' OR x.name ILIKE '%'||$1||'%' OR x.email ILIKE '%'||$1||'%' OR x.code ILIKE '%'||$1||'%') AND ($2='all' OR x.status=$2)";
      const params=[search,['paid','unpaid'].includes(status)?status:'all'];
      const customerRows=await db().query(`SELECT x.*, s.name AS agent_name,p.name AS paid_by_name FROM pocket_task.customers x JOIN pocket_task.staff s ON s.id=x.assigned_to LEFT JOIN pocket_task.staff p ON p.id=x.paid_by ${where} ORDER BY x.created_at DESC LIMIT 30 OFFSET $3`,[...params,(page-1)*30]);
      const count=await db().query('SELECT count(*)::int AS total FROM pocket_task.customers x '+where,params);
      const events=await db().query(`SELECT e.*, c.code,s.name AS actor_name FROM pocket_task.payment_events e JOIN pocket_task.customers c ON c.id=e.customer_id JOIN pocket_task.staff s ON s.id=e.actor_id ORDER BY e.created_at DESC LIMIT 50`);
      return json({stats:stats.rows[0],agents:agents.rows,customers:customerRows.rows.map(moneyOutput),total:count.rows[0].total,page,events:events.rows});
    }
    if(route==='staff-create' && method==='POST'){
      const b=await body(req), n=name(b.name),e=email(b.email),tg=telegram(b.telegram_link??b.telegram);
      if(n.length<2||n.length>100||!validEmail(e)||!validTelegram(tg))fail(400,'Enter valid name, email and Telegram profile link.');
      if(b.password&&!validStaffPassword(b.password))fail(400,'Use a password of 8–128 characters (12+ recommended).');
      const pending=!b.password,hash=await hashPassword(b.password||token()),id=randomUUID();
      try{await tx(async c=>{
        await c.query('SELECT pg_advisory_xact_lock(491672105)');
        await c.query("INSERT INTO pocket_task.staff(id,name,email,password_hash,role,telegram,password_ready) VALUES($1,$2,$3,$4,'agent',$5,$6)",[id,n,e,hash,tg,!pending]);
      });}catch(e){if(e.code==='23505')fail(409,'Email or Telegram link is already registered.');throw e;}
      return json({ok:true,id,password_pending:pending,staff:{id,name:n,email:e,telegram:tg,active:true,password_ready:!pending,assigned:0,paid:0,collected_paise:0}},201);
    }
    if(route==='staff-update' && method==='POST'){
      const b=await body(req),tg=telegram(b.telegram_link??b.telegram),n=name(b.name);
      if(!validUuid(b.id)||!validTelegram(tg)||n.length<2||n.length>100||(b.active!==undefined&&typeof b.active!=='boolean'))fail(400,'Enter a valid name and Telegram profile link.');
      if(b.password&&!validStaffPassword(b.password))fail(400,'Use a password of 8–128 characters.');
      const hash=b.password?await hashPassword(b.password):null;
      try{const staff=await tx(async c=>{
        await c.query('SELECT pg_advisory_xact_lock(491672105)');
        const row=await c.query("SELECT active FROM pocket_task.staff WHERE id=$1 AND role='agent' AND deleted_at IS NULL FOR UPDATE",[b.id]);if(!row.rowCount)fail(404,'Receptionist not found.');
        const active=b.active??row.rows[0].active;
        const r=await c.query("UPDATE pocket_task.staff SET name=$2,telegram=$3,active=$4,password_hash=coalesce($5,password_hash),password_ready=CASE WHEN $5::text IS NOT NULL THEN true ELSE password_ready END WHERE id=$1 RETURNING id,name,email,telegram,active,password_ready",[b.id,n,tg,active,hash]);
        if(!active||hash)await c.query('DELETE FROM pocket_task.sessions WHERE staff_id=$1',[b.id]);
        return r.rows[0];
      });return json({ok:true,staff});}catch(e){if(e.code==='23505')fail(409,'Telegram link is already registered.');throw e;}
    }
    if(route==='staff-status' && method==='POST'){
      const b=await body(req);if(!validUuid(b.id)||typeof b.active!=='boolean')fail(400,'Select a receptionist and status.');
      const staff=await tx(async c=>{
        await c.query('SELECT pg_advisory_xact_lock(491672105)');
        const r=await c.query("UPDATE pocket_task.staff SET active=$2 WHERE id=$1 AND role='agent' AND deleted_at IS NULL RETURNING id,name,email,telegram,active,password_ready",[b.id,b.active]);
        if(!r.rowCount)fail(404,'Receptionist not found.');
        if(!b.active)await c.query('DELETE FROM pocket_task.sessions WHERE staff_id=$1',[b.id]);
        return r.rows[0];
      });return json({ok:true,staff});
    }
    if(route==='staff-delete' && method==='POST'){
      const b=await body(req);if(!validUuid(b.id))fail(400,'Select a receptionist.');
      await tx(async c=>{
        await c.query('SELECT pg_advisory_xact_lock(491672105)');
        const r=await c.query("SELECT id,email FROM pocket_task.staff WHERE id=$1 AND role='agent' AND deleted_at IS NULL FOR UPDATE",[b.id]);
        if(!r.rowCount)fail(404,'Receptionist not found.');
        await c.query("UPDATE pocket_task.staff SET active=false,deleted_at=now(),password_ready=false,email='deleted-'||id::text||'@archive.invalid',telegram=NULL,password_hash='deleted' WHERE id=$1",[b.id]);
        await c.query('DELETE FROM pocket_task.sessions WHERE staff_id=$1',[b.id]);
        await c.query('DELETE FROM pocket_task.limits WHERE key=$1',['login-account:'+sha(r.rows[0].email)]);
      });return json({ok:true,id:b.id});
    }
    if(route==='staff-reset-password' && method==='POST'){
      const b=await body(req);if(!validUuid(b.id)||!validStaffPassword(b.new_password))fail(400,'Choose 8–128 characters (12+ recommended).');
      if(!await rateLimit('staff-reset:'+u.id,30,60))fail(429,'Too many resets. Try again shortly.');
      const hash=await hashPassword(b.new_password);
      const staff=await tx(async c=>{
        await c.query('SELECT pg_advisory_xact_lock(491672105)');
        const r=await c.query("UPDATE pocket_task.staff SET password_hash=$2,password_ready=true WHERE id=$1 AND role='agent' AND deleted_at IS NULL RETURNING id,name,email,telegram,active,password_ready",[b.id,hash]);
        if(!r.rowCount)fail(404,'Receptionist not found.');
        await c.query('DELETE FROM pocket_task.sessions WHERE staff_id=$1',[b.id]);
        await c.query('DELETE FROM pocket_task.limits WHERE key=$1',['login-account:'+sha(r.rows[0].email)]);
        return r.rows[0];
      });return json({ok:true,staff});
    }
    fail(404,'Not found.');
  }catch(e){if(e instanceof HttpError)return json({error:e.message},e.status);console.error('Pocket Task backend:',e.code||e.name||'Error');return json({error:'The service is temporarily unavailable. Please try again later.'},503);}
}
