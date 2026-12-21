const app=document.querySelector('#app'), $=(s,r=document)=>r.querySelector(s);
const money=v=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(v||0)/100);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>v?new Date(v).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'}):'—';
const telegramProfile=v=>{const raw=String(v??'').trim(),m=raw.match(/^(?:(?:https?:\/\/)?(?:t\.me|telegram\.me)\/|@)?([A-Za-z][A-Za-z0-9_]{4,31})\/?$/i);return m?'https://t.me/'+m[1]:'';};
const telegramLabel=v=>{const link=telegramProfile(v);return link?'<a class="telegram-link" href="'+esc(link)+'" rel="noopener noreferrer">'+esc(link)+'</a>':'—';};
const tag=(s)=>'<span class="tag '+(s==='paid'?'paid':s==='active'?'paid':s==='inactive'?'inactive':'')+'">'+esc(s)+'</span>';
let state={user:null,tab:'customers',page:1,search:'',filter:'all',verified:null,data:null}, redirectTimer=null,tickTimer=null;
$('#year').textContent=new Date().getFullYear();
$('#admin-toggle').addEventListener('click',()=>{const menu=$('#admin-menu'),isHidden=menu.classList.toggle('hidden');$('#admin-toggle').setAttribute('aria-expanded',String(!isHidden));});
document.addEventListener('click',e=>{if(!e.target.closest('.top-right')){$('#admin-menu').classList.add('hidden');$('#admin-toggle').setAttribute('aria-expanded','false');}});
async function api(route,method='GET',data){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
  try{const r=await fetch('/api/'+route,{method,headers:method==='POST'?{'Content-Type':'application/json'}:{},body:method==='POST'?JSON.stringify(data||{}):undefined,credentials:'same-origin',signal:controller.signal}).catch(()=>{throw Error('Connection unavailable. Check your internet and refresh the dashboard before retrying.');});
  let j;try{j=await r.json()}catch{throw Error('Connection unavailable. Please try again.')}
  if(!r.ok){const err=Error(j.error||'Something went wrong.');err.status=r.status;throw err;}return j;}finally{clearTimeout(timer);}
}
function errorBox(target,message,success=false){target.textContent=message;target.className=success?'notice':'error';}
function buttonBusy(button,busy,text){button.disabled=busy;if(!button.dataset.label)button.dataset.label=button.textContent;button.textContent=busy?text:button.dataset.label;}
function clearRedirect(){clearTimeout(redirectTimer);clearInterval(tickTimer);}
function landing(){
  clearRedirect();app.innerHTML=`<section class="landing"><div class="hero"><div class="small-pill"><span class="live-dot"></span> Your next step starts here</div><h1>Let's get<br> <span>connected.</span></h1><p class="lead">Register in seconds and meet your dedicated Pocket Task representative on Telegram.</p><div class="steps">
  <div class="step"><div class="step-icon">✎</div><div><strong>Enter your details</strong><small>Just your name and email address</small></div></div>
  <div class="step"><div class="step-icon">#</div><div><strong>Get your personal code</strong><small>A unique reference for your registration</small></div></div>
  <div class="step"><div class="step-icon">➤</div><div><strong>Connect on Telegram</strong><small>We'll match you with a representative</small></div></div>
  </div></div><div class="form-wrap"><section class="card form-card" id="registration-card"><h2>Start here</h2><p class="sub">Complete the form to receive your unique code.</p><form id="register-form"><div class="field"><label for="customer-name">Full name</label><input id="customer-name" name="name" autocomplete="name" placeholder="Enter your full name" minlength="2" maxlength="100" required></div><div class="field"><label for="customer-email">Email address</label><input id="customer-email" name="email" type="email" autocomplete="email" placeholder="you@example.com" maxlength="254" required></div><div class="trap" aria-hidden="true"><input name="website" tabindex="-1" autocomplete="off"></div><label class="consent"><input type="checkbox" name="consent" required><span>I agree to share my name and email with Pocket Task for my registration and follow-up. I will be redirected to Telegram and can choose whether to send my code.</span></label><div id="register-error" class="hidden" role="status"></div><button class="primary block submit" type="submit">Get my unique code <span>→</span></button></form><p class="form-caption">No password required. Your personal code is generated securely.</p></section></div></section>`;
  $('#register-form').addEventListener('submit',async e=>{
    e.preventDefault();const f=e.currentTarget,b=$('button[type=submit]',f),d=new FormData(f);buttonBusy(b,true,'Generating your code…');try{
      const result=await api('register','POST',{name:d.get('name'),email:d.get('email'),consent:d.get('consent')==='on',website:d.get('website')});
      showResult(result);
    }catch(err){errorBox($('#register-error'),err.message);buttonBusy(b,false);}
  });
}
function showResult(r){
  const card=$('#registration-card');if(!card)return;
  if(!/^https:\/\/t\.me\/[A-Za-z][A-Za-z0-9_]{4,31}\?text=/.test(r.telegram_url))throw Error('Invalid destination. Contact support.');
  card.innerHTML=`<div class="success-card"><div class="success-circle">✓</div><h2>You're registered!</h2><p class="sub">Keep your code handy and send it to your representative.</p><div class="code-box"><small>YOUR UNIQUE CODE</small><strong class="code" id="unique-code">${esc(r.code)}</strong><button class="small-button" id="copy-code">Copy code</button></div><div class="meta"><div><span>Name</span><strong>${esc(r.name)}</strong></div><div><span>Email</span><strong>${esc(r.email)}</strong></div><div><span>Representative</span><strong>${esc(r.agent_name)}</strong></div><div><span>Telegram link</span><strong>${telegramLabel(r.telegram_profile_url??r.telegram)}</strong></div></div><a class="primary block telegram-btn submit" href="${esc(r.telegram_url)}">➤ Open Telegram now</a><div class="countdown"></div><p class="count-label" id="count-label">Redirecting in 4 seconds…</p><button class="small-button" id="stop-redirect">Stay on this page</button></div>`;
  $('#copy-code').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(r.code);$('#copy-code').textContent='Copied!';}catch{$('#copy-code').textContent='Select and copy the code';}});
  $('#stop-redirect').addEventListener('click',()=>{clearRedirect();$('.countdown').classList.add('hidden');$('#count-label').textContent='Redirect paused. Open Telegram when ready.';$('#stop-redirect').disabled=true;});
  let left=4;tickTimer=setInterval(()=>{left--;const el=$('#count-label');if(el&&left>0)el.textContent='Redirecting in '+left+' second'+(left===1?'':'s')+'…';},1000);
  redirectTimer=setTimeout(()=>{clearRedirect();if($('#count-label'))$('#count-label').textContent='Opening Telegram…';location.assign(r.telegram_url);},4000);
}
function login(message=''){
  clearRedirect();app.innerHTML=`<section class="login-layout"><div class="card login-card"><h1>Staff sign in</h1><p class="sub">Sign in to your Pocket Task workspace.</p><form id="login-form"><div class="field"><label for="login-email">Work email</label><input type="email" id="login-email" name="email" autocomplete="username" required></div><div class="field"><label for="login-pass">Password</label><input type="password" id="login-pass" name="password" autocomplete="current-password" required></div><div id="login-error" class="${message?'notice':'hidden'}" role="status">${esc(message)}</div><button class="primary block" type="submit">Sign in →</button></form><a class="back" href="#">← Customer registration</a></div></section>`;
  $('#login-form').addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,d=new FormData(f),b=$('button',f);buttonBusy(b,true,'Signing in…');try{const r=await api('login','POST',Object.fromEntries(d));state.user=r.user;state.tab=r.user.role==='super'?(location.hash==='#staff'?'staff':'customers'):'verify';await renderDashboard();}catch(err){errorBox($('#login-error'),err.message);buttonBusy(b,false);}});
}
async function admin(){
  clearRedirect();app.innerHTML='<div class="loading">Opening staff portal…</div>';
  try{const r=await api('me');state.user=r.user;state.tab=r.user.role==='super'?(location.hash==='#staff'?'staff':'customers'):'verify';await renderDashboard();}catch{login();}
}
function stats(d){return `<section class="stats"><div class="stat"><span>Total customers</span><strong>${esc(d.total)}</strong></div><div class="stat"><span>Paid</span><strong>${esc(d.paid)}</strong></div><div class="stat"><span>Unpaid</span><strong>${esc(d.unpaid)}</strong></div><div class="stat"><span>Total collected</span><strong>${money(d.collected_paise)}</strong></div></section>`;}
async function renderDashboard(){
  if(!state.user)return login();
  const u=state.user,superUser=u.role==='super';
  const tabs=superUser?[['customers','Customers'],['staff','Staff & Telegram'],['verify','Verify code'],['payments','Payment history'],['password','Password']]:[['verify','Verify code'],['password','Password']];
  app.innerHTML=`<section class="dashboard"><div class="dash-heading"><div><span class="role">${superUser?'Super administrator':'Receptionist'}</span><h1>${superUser?'Pocket Task dashboard':'Code verification'}</h1><p>Signed in as ${esc(u.name)}</p></div><div class="toolbar"><button class="secondary" id="refresh">Refresh</button><button class="secondary" id="logout">Sign out</button></div></div><nav class="tabs">${tabs.map(([key,label])=>`<button class="tab ${state.tab===key?'active':''}" data-tab="${key}">${label}</button>`).join('')}</nav><div id="dashboard-content"><div class="loading">Loading…</div></div></section>`;
  document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{state.tab=b.dataset.tab;state.verified=null;renderDashboard();}));
  $('#refresh').addEventListener('click',renderDashboard);$('#logout').addEventListener('click',async()=>{try{await api('logout','POST');state={user:null,tab:'customers',page:1,search:'',filter:'all',verified:null,data:null};login('Signed out.');}catch(err){alert(err.message);}});
  try{
    if(state.tab==='verify'){showVerify();return;}if(state.tab==='password'){showPassword();return;}
    if(!superUser)return;
    state.data=await api('dashboard?'+new URLSearchParams({page:String(state.page),search:state.search,status:state.filter}));
    const content=$('#dashboard-content');if(!content)return;
    if(state.tab==='customers')showCustomers();else if(state.tab==='staff')showStaff();else if(state.tab==='payments')showPayments();
  }catch(err){if(err.status===401){state.user=null;return login();}errorBox($('#dashboard-content'),err.message);}
}
function showCustomers(){
  const d=state.data;
  $('#dashboard-content').innerHTML=stats(d.stats)+`<section class="card panel"><div class="panel-head"><h2>Customer registrations</h2><form id="search-form" class="search"><input class="search-input" name="search" value="${esc(state.search)}" placeholder="Search name, email, code"><select class="search-input" name="status"><option value="all">All statuses</option><option value="paid" ${state.filter==='paid'?'selected':''}>Paid</option><option value="unpaid" ${state.filter==='unpaid'?'selected':''}>Unpaid</option></select><button class="secondary">Filter</button></form></div><div class="table-wrap"><table class="data-table"><thead><tr><th>Customer</th><th>Code</th><th>Assigned to</th><th>Verified</th><th>Payment</th><th>Amount</th><th>Registered</th><th></th></tr></thead><tbody>${d.customers.map(c=>`<tr><td><strong>${esc(c.name)}</strong><small>${esc(c.email)}</small></td><td><strong>${esc(c.code)}</strong></td><td>${esc(c.agent_name)}<small>${telegramLabel(c.telegram)}</small></td><td>${c.verified_at?'<span class="tag paid">Yes</span>':'—'}</td><td>${tag(c.status)}${c.paid_by_name?'<small>'+esc(c.paid_by_name)+'</small>':''}</td><td>${money(c.amount_paise)}</td><td>${fmt(c.created_at)}</td><td><button class="small-button" data-code="${esc(c.code)}">Open</button></td></tr>`).join('')}</tbody></table>${d.customers.length?'':'<div class="empty">No matching customer registrations.</div>'}</div><div class="pagination"><button id="prev" class="secondary" ${d.page<=1?'disabled':''}>Previous</button><span>Page ${d.page} of ${Math.max(1,Math.ceil(d.total/30))}</span><button id="next" class="secondary" ${d.page*30>=d.total?'disabled':''}>Next</button></div></section>`;
  $('#search-form').addEventListener('submit',e=>{e.preventDefault();const d=new FormData(e.currentTarget);state.search=d.get('search');state.filter=d.get('status');state.page=1;renderDashboard();});
  $('#prev').onclick=()=>{state.page--;renderDashboard();};$('#next').onclick=()=>{state.page++;renderDashboard();};
  document.querySelectorAll('[data-code]').forEach(b=>b.onclick=()=>{state.tab='verify';state.verified=null;renderDashboard();$('#verify-code').value=b.dataset.code;$('#verify-code').focus();});
}
function showStaff(edit=null,reset=null,notice=''){
  const d=state.data;
  const form=reset?`<h2>Reset password</h2><p class="sub">Set a new password for ${esc(reset.name)} (${esc(reset.email)}). Previous passwords and login sessions will stop working.</p><form id="reset-form" class="staff-form"><div class="field"><label for="reset-password">New password</label><input type="password" id="reset-password" name="new_password" autocomplete="new-password" minlength="12" maxlength="128" required></div><div class="field"><label for="confirm-password">Confirm new password</label><input type="password" id="confirm-password" name="confirm_password" autocomplete="new-password" minlength="12" maxlength="128" required></div><div class="action-row"><button class="primary" type="submit">Reset Password</button><button type="button" class="secondary" id="cancel-edit">Cancel</button></div></form>`
    :`<h2>${edit?'Edit receptionist':'Add receptionist'}</h2><p class="sub">Paste a public Telegram profile link (https://t.me/username). You can also paste t.me/username or @username. Active receptionists receive customers in turn.</p><form class="staff-form" id="staff-form" novalidate><div class="field"><label for="staff-name">Name</label><input id="staff-name" name="name" required maxlength="100" value="${esc(edit?.name)}"></div><div class="field"><label for="staff-email">Work email</label><input id="staff-email" name="email" type="email" required value="${esc(edit?.email)}" ${edit?'disabled':''}></div><div class="field"><label for="staff-telegram">Telegram Link (URL)</label><input id="staff-telegram" name="telegram_link" type="text" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="https://t.me/username" required value="${esc(telegramProfile(edit?.telegram))}"></div>${edit?`<label class="consent"><input type="checkbox" name="active" ${edit.active?'checked':''}>Active — included in customer rotation</label>`:''}<div class="action-row"><button class="primary" type="submit">${edit?'Save changes':'Add receptionist'}</button>${edit?'<button type="button" class="secondary" id="cancel-edit">Cancel</button>':''}</div></form>`;
  $('#dashboard-content').innerHTML=stats(d.stats)+`<section class="card panel">${form}<div id="staff-error" class="${notice?'notice':'hidden'}" role="status" aria-live="polite">${esc(notice)}</div></section><section class="card panel"><h2>Receptionists & Telegram routing</h2><p class="sub">Every active Telegram link receives one registration before the cycle repeats.</p><div class="table-wrap"><table class="data-table"><thead><tr><th>Representative</th><th>Telegram link</th><th>Status</th><th>Assigned</th><th>Paid customers</th><th>Collected by staff</th><th>Actions</th></tr></thead><tbody>${d.agents.map(a=>`<tr><td><strong>${esc(a.name)}</strong><small>${esc(a.email)}</small></td><td>${telegramLabel(a.telegram)}</td><td>${tag(a.active?'active':'inactive')}</td><td>${a.assigned}</td><td>${a.paid}</td><td>${money(a.collected_paise)}</td><td><div class="staff-actions"><button class="small-button" data-edit="${esc(a.id)}">Edit</button><button class="small-button" data-reset="${esc(a.id)}">Reset Password</button></div></td></tr>`).join('')}</tbody></table>${d.agents.length?'':'<div class="empty">Add your first receptionist to start accepting registrations.</div>'}</div></section>`;
  if($('#cancel-edit'))$('#cancel-edit').onclick=()=>showStaff();
  document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>showStaff(d.agents.find(a=>a.id===b.dataset.edit)));
  document.querySelectorAll('[data-reset]').forEach(b=>b.onclick=()=>{showStaff(null,d.agents.find(a=>a.id===b.dataset.reset));$('#reset-password').focus();});
  if(reset){
    $('#reset-form').onsubmit=async e=>{
      e.preventDefault();const f=e.currentTarget,b=$('button',f),data=Object.fromEntries(new FormData(f));
      if(data.new_password!==data.confirm_password){errorBox($('#staff-error'),'Passwords do not match.');return;}
      buttonBusy(b,true,'Resetting…');
      try{await api('staff-reset-password','POST',{id:reset.id,new_password:data.new_password});await renderDashboard();if(state.tab==='staff')showStaff(null,null,'Password reset successfully. Share the new password privately with the receptionist.');}
      catch(err){errorBox($('#staff-error'),err.message);buttonBusy(b,false);}
    };
    return;
  }
  $('#staff-form').onsubmit=async e=>{
    e.preventDefault();const f=e.currentTarget,b=$('button[type=submit]',f),data=Object.fromEntries(new FormData(f)),status=$('#staff-error');
    data.name=String(data.name||'').trim().replace(/\s+/g,' ');
    if(!edit)data.email=String(data.email||'').trim().toLowerCase();
    data.telegram_link=telegramProfile(data.telegram_link);
    const invalid=(field,message)=>{errorBox(status,message);$(field,f)?.focus();};
    if(data.name.length<2||data.name.length>100)return invalid('#staff-name','Enter a name between 2 and 100 characters.');
    if(!edit&&(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)||data.email.length>254))return invalid('#staff-email','Enter a valid work email, for example name@example.com.');
    if(!data.telegram_link)return invalid('#staff-telegram','Enter a public Telegram profile link, such as https://t.me/username or @username. Private invite links are not supported.');
    const others=d.agents.filter(a=>a.id!==edit?.id);
    if(!edit&&others.some(a=>String(a.email).toLowerCase()===data.email))return invalid('#staff-email','This email is already saved. Use Edit or Reset Password on the existing receptionist.');
    if(others.some(a=>telegramProfile(a.telegram).toLowerCase()===data.telegram_link.toLowerCase()))return invalid('#staff-telegram','This Telegram link is already saved. Use a different link or edit the existing receptionist.');
    if(edit){data.id=edit.id;data.active=f.active.checked;}
    buttonBusy(b,true,'Saving…');status.className='hidden';
    let r;
    try{r=await api(edit?'staff-update':'staff-create','POST',data);}
    catch(err){
      if(err.status===401){state.user=null;return login('Your session expired. Sign in again.');}
      errorBox(status,err.message);buttonBusy(b,false);return;
    }
    // A successful database write is final; a dashboard refresh failure must not imply the save failed.
    if(state.tab!=='staff'||!f.isConnected)return;
    const saved=edit?{...edit,name:data.name,telegram:data.telegram_link,active:data.active}:{id:r.id,name:data.name,email:data.email,telegram:data.telegram_link,active:true,assigned:0,paid:0,collected_paise:0};
    state.data={...d,agents:edit?d.agents.map(a=>a.id===edit.id?saved:a):[...d.agents,saved]};
    const message=edit?'Receptionist updated successfully.':'Receptionist added successfully! '+data.name+' is now in the Telegram rotation. Use Reset Password in the list to enable staff sign-in.';
    showStaff(null,null,message);
    $('#staff-error').scrollIntoView({block:'nearest'});
  };

}
function showVerify(){
  $('#dashboard-content').innerHTML=`<div class="verify-wrap"><section class="card panel"><h2>Verify customer code</h2><p class="sub">Enter the unique Pocket Task code shared by the customer. ${state.user.role==='agent'?'Only customers assigned to you can be verified.':''}</p><form id="verify-form" class="verify-row"><div class="field"><label for="verify-code">Registration code</label><input id="verify-code" name="code" placeholder="PT-XXXXXXXXXXXX" required autocomplete="off" maxlength="16" value="${esc(state.verified?.code)}"></div><button class="primary" type="submit">Verify code</button></form><div class="hidden" id="verify-error" role="status"></div><div id="detail"></div></section></div>`;
  $('#verify-form').onsubmit=async e=>{e.preventDefault();const b=$('button',e.currentTarget);buttonBusy(b,true,'Verifying…');$('#verify-error').className='hidden';$('#detail').innerHTML='';state.verified=null;try{const r=await api('verify','POST',{code:$('#verify-code').value});state.verified=r.customer;customerDetail();}catch(err){errorBox($('#verify-error'),err.message);}finally{buttonBusy(b,false);}};
  if(state.verified)customerDetail();
}
function customerDetail(){
  const c=state.verified;
  $('#detail').innerHTML=`<div class="customer-detail"><span class="tag paid">✓ Code verified</span><h3>${esc(c.name)}</h3><div class="meta"><div><span>Email</span><strong>${esc(c.email)}</strong></div><div><span>Code</span><strong>${esc(c.code)}</strong></div><div><span>Assigned to</span><strong>${esc(c.agent_name)}</strong></div><div><span>Payment status</span>${tag(c.status)}</div><div><span>Current amount</span><strong>${money(c.amount_paise)}</strong></div></div><form id="payment-form"><div class="field"><label for="amount">Payment amount (INR)</label><input type="number" name="amount" id="amount" min=".01" max="9999999.99" step=".01" value="${c.amount_paise?Number(c.amount_paise)/100:''}" placeholder="0.00"></div><div class="action-row"><button class="success-btn" type="submit">Mark paid</button><button class="danger" type="button" id="mark-unpaid">Mark unpaid</button></div></form><div id="payment-error" class="hidden" role="status"></div></div>`;
  $('#payment-form').onsubmit=e=>{e.preventDefault();payment('paid');};$('#mark-unpaid').onclick=()=>{if(c.status==='paid'&&!confirm('Mark this customer unpaid and clear the recorded amount?'))return;payment('unpaid');};
}
async function payment(status){
  const btns=[...$('#payment-form').querySelectorAll('button')];btns.forEach(b=>b.disabled=true);
  try{const r=await api('payment','POST',{code:state.verified.code,status,amount:$('#amount').value});state.verified=r.customer;customerDetail();errorBox($('#payment-error'),'Payment status updated.',true);}catch(err){errorBox($('#payment-error'),err.message);btns.forEach(b=>b.disabled=false);}
}
function showPayments(){
  const d=state.data;
  $('#dashboard-content').innerHTML=stats(d.stats)+`<section class="card panel"><h2>Payment activity</h2><p class="sub">Most recent 50 payment updates, including who made each change.</p><div class="table-wrap"><table class="data-table"><thead><tr><th>Code</th><th>Changed by</th><th>Previous status</th><th>New status</th><th>New amount</th><th>Time</th></tr></thead><tbody>${d.events.map(x=>`<tr><td><strong>${esc(x.code)}</strong></td><td>${esc(x.actor_name)}</td><td>${tag(x.old_status)}<small>${money(x.old_amount_paise)}</small></td><td>${tag(x.new_status)}</td><td>${money(x.new_amount_paise)}</td><td>${fmt(x.created_at)}</td></tr>`).join('')}</tbody></table>${d.events.length?'':'<div class="empty">No payment activity yet.</div>'}</div></section>`;
}
function showPassword(){
  $('#dashboard-content').innerHTML=`<section class="card panel verify-wrap"><h2>Change password</h2><form id="password-form" class="password-form"><div class="field"><label>Current password</label><input type="password" name="current_password" autocomplete="current-password" required></div><div class="field"><label>New password</label><input type="password" name="new_password" autocomplete="new-password" minlength="12" maxlength="128" required></div><div class="action-row"><button class="primary" type="submit">Update password</button></div></form><div id="password-error" class="hidden" role="status"></div></section>`;
  $('#password-form').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,b=$('button',f);buttonBusy(b,true,'Updating…');try{await api('password','POST',Object.fromEntries(new FormData(f)));f.reset();errorBox($('#password-error'),'Password updated.',true);}catch(err){errorBox($('#password-error'),err.message);}finally{buttonBusy(b,false);}};
}
function route(){if(location.hash==='#admin'||location.hash==='#staff')admin();else landing();}
window.addEventListener('hashchange',route);route();
