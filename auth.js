/* auth.js - ONE login for every Lyrium page (index, pay, calendar, support, staff).
   Load it right AFTER the supabase-js <script>. Edit it here once and every page changes.
   Access levels:  1 Player · 20 Support · 30 Support Director · 50 Staff · 60 Owner  */
(function(){
const SB_URL='https://ayegdpqhtlldbsqjdmcf.supabase.co';
const SB_KEY='sb_publishable_L-JgodpPKAQoYyGrkbkimw_e1vhQ039';
const MAIL_DOMAIN='gmail.com';                         // usernames become username@this-domain behind the scenes
const OWNER_NAME='Ekko', OWNER_EMAIL='PASTE_OWNER_EMAIL'; // same as support.html: the Owner may type this username instead of the email
const STORE='lyrium-auth';                             // ONE session shared by all pages
const LOGIN='Login.html', HOME='index.html';
const NAMES={1:'Player',20:'Support',30:'Support Director',50:'Staff',60:'Owner'};
const PAGE_MIN={'index.html':1,'profile.html':1,'pay.html':1,'lyrium-calendar.html':1,'support.html':20,'staff.html':50};

let sb=null;
try{sb=window.supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:STORE}})}catch(e){console.warn(e)}
window.LYR_SB=sb;

const here=()=>(location.pathname.split('/').pop()||HOME);
const mailOf=u=>{u=String(u||'').trim();return (u.toLowerCase()===OWNER_NAME.toLowerCase()&&!/PASTE_/.test(OWNER_EMAIL))?OWNER_EMAIL:u.includes('@')?u:u.toLowerCase()+'@'+MAIL_DOMAIN};
const fileOf=n=>String(n||'').split('?')[0];
const safeNext=n=>{n=String(n||'');const f=fileOf(n),q=n.slice(f.length);return /^[A-Za-z0-9_-]+\.html$/.test(f)&&f!==LOGIN&&(q===''||/^\?[A-Za-z0-9_=&.%-]{1,300}$/.test(q))?n:''};   // keeps ?k=KEY (support / pay private links)
const goLogin=msg=>{const p=new URLSearchParams();const n=here();if(n!==LOGIN)p.set('next',n+location.search);if(msg)p.set('msg',msg);location.replace(LOGIN+(p.toString()?'?'+p:''))};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

async function session(){   // a stored login is never dropped because of one slow read
  let has=false;try{has=!!localStorage.getItem(STORE)}catch(e){}
  for(let k=0;k<3;k++){
    try{const r=await sb.auth.getSession();if(r.data&&r.data.session)return r.data.session;if(!has)return null}catch(e){console.warn('getSession',e)}
    await sleep(400*(k+1));
  }
  return null;
}
let _acc=null,_gone=false;
async function wipe(){   // drop the saved login of a deleted / invalid account (this browser only)
  try{await sb.auth.signOut({scope:'local'})}catch(e){}
  try{localStorage.removeItem(STORE);localStorage.removeItem('sup-last-act');sessionStorage.removeItem('sup-dc-skip');sessionStorage.removeItem('lyr-dc-skip')}catch(e){}
}
function access(force){   // -> {username, access, level, name} or null when signed out. Throws if the server cannot be reached.
  if(_acc&&!force)return _acc;
  return _acc=(async()=>{
    const s=await session();if(!s)return null;
    let r=null;
    for(let k=0;k<3;k++){r=await sb.rpc('lyrium_my_access');if(!r.error)break;await sleep(700*(k+1))}
    if(r.error){_acc=null;throw r.error}
    if(!r.data)return null;
    if(r.data.deleted){_gone=true;await wipe();return null}   // deleted account: forget it completely
    const lv=+r.data.access||1;
    return {username:r.data.username,access:lv,level:lv,name:NAMES[lv]||'Player',user:s.user};
  })().catch(e=>{_acc=null;throw e});
}
function reveal(){document.documentElement.classList.remove('lyr-wait')}
function fail(msg){   // server unreachable: keep the login, offer Try again
  reveal();
  const d=document.createElement('div');
  d.style.cssText='position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;gap:14px;align-items:center;justify-content:center;background:#050506;color:#f4f4f5;font:600 15px Lato,system-ui,sans-serif;text-align:center;padding:20px';
  d.innerHTML='<div>'+(msg||'Could not reach the server.')+' Your login is still saved.</div><button type="button" style="padding:10px 22px;border-radius:8px;border:2px solid #d9a441;background:#8e0a08;color:#fff;font:700 15px Lato,sans-serif;cursor:pointer">Try again</button>';
  d.querySelector('button').onclick=()=>location.reload();
  document.body.appendChild(d);
}
async function guard(min){   // call at the top of every page: LYR.guard(1)  (player+)  /  20 support  /  50 staff
  if(!sb){fail('Supabase is not available.');return null}
  min=min||PAGE_MIN[here()]||1;
  let a;
  try{a=await access()}catch(e){console.warn(e);fail(/function|schema cache|could not find/i.test(e.message||'')?'Run supabase-access.sql in Supabase first.':'Could not reach the server.');return null}
  if(!a){goLogin(_gone?'This account no longer exists. Please sign in again.':'');return null}
  if(a.level<min){location.replace(HOME+'?denied=1');return null}
  reveal();
  sb.auth.onAuthStateChange(ev=>{if(ev==='SIGNED_OUT')goLogin(_gone?'This account no longer exists. Please sign in again.':'')});
  const recheck=async()=>{if(document.hidden)return;try{const x=await access(true);if(!x)goLogin(_gone?'This account no longer exists. Please sign in again.':'')}catch(e){}};   // deleted while the page is open -> back to Login
  setInterval(recheck,60000);document.addEventListener('visibilitychange',recheck);
  return a;
}
async function logout(){
  try{await sb.auth.signOut()}catch(e){}
  try{localStorage.removeItem('sup-last-act');sessionStorage.removeItem('sup-dc-skip');sessionStorage.removeItem('lyr-dc-skip')}catch(e){}
  _acc=null;location.replace(LOGIN);
}
function avatarOf(a){   // Discord picture if linked, else the profile picture, else ''
  const u=a&&a.user||{},d=(u.identities||[]).find(i=>i.provider==='discord');
  return (d&&d.identity_data&&d.identity_data.avatar_url)||(u.user_metadata&&u.user_metadata.avatar_url)||'';
}
function settings(a){   // Settings window: change your own password
  if(document.getElementById('lyrSet'))return;
  const e=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const o=document.createElement('div');o.id='lyrSet';
  o.innerHTML='<div class="sd" role="dialog" aria-modal="true" aria-labelledby="lyrSetT"><div class="sh"><h2 id="lyrSetT">Settings</h2><button type="button" class="x" aria-label="Close">&#10005;</button></div>'
   +'<div class="acct"><h3>Account</h3>'
   +'<label>Email</label><div class="ro" id="lyrEm">'+e((a.user&&a.user.email)||mailOf(a.username))+'</div>'
   +'<label for="lyrIgn">In-game name</label><div class="igr"><input type="text" id="lyrIgn" maxlength="40" autocomplete="off" placeholder="Your in-game name" value="'+e(ignOf(a))+'"><button type="button" class="sv" id="lyrIgnS">Save</button></div><p class=\"msg\" id=\"lyrIm\" role=\"status\" aria-live=\"polite\" style=\"margin:6px 0 0\"></p>'
   +'<label>Password</label><div class="ro">&bull;&bull;&bull;&bull;&bull;&bull;&bull;&bull;</div>'
   +'<p class="hint" style="margin:6px 0 0">For your security, passwords are stored encrypted and can\'t be shown. You can set a new one below.</p></div>'
   +'<form novalidate autocomplete="off"><h3>Change password</h3><p class="hint">Signed in as <b class="lyr-g lyr-g-'+gradOf(a)+'">'+e(nameOf(a))+'</b>. Use at least 6 characters.</p>'
   +'<label for="lyrP0">Current password</label><input type="password" id="lyrP0" autocomplete="current-password">'
   +'<label for="lyrP1">New password</label><input type="password" id="lyrP1" autocomplete="new-password">'
   +'<label for="lyrP2">Confirm new password</label><input type="password" id="lyrP2" autocomplete="new-password">'
   +'<label class="sp"><input type="checkbox" id="lyrP3"> Show passwords</label>'
   +'<button type="submit" class="go">Update password</button><p class="msg" id="lyrSm" role="status" aria-live="polite"></p></form></div>';
  document.body.appendChild(o);
  const f=o.querySelector('form'),m=o.querySelector('#lyrSm'),go=o.querySelector('.go'),prev=document.activeElement;
  const q=id=>o.querySelector('#'+id);
  const say=(t,ok)=>{m.textContent=t;m.className='msg'+(ok?' ok':'')};
  const done=()=>{o.remove();document.removeEventListener('keydown',kd);document.body.style.overflow='';prev&&prev.focus&&prev.focus()};
  const kd=ev=>{
    if(ev.key==='Escape'){done();return}
    if(ev.key==='Tab'){const x=[...o.querySelectorAll('button,input')].filter(i=>!i.disabled);const a0=x[0],z=x[x.length-1];
      if(ev.shiftKey&&document.activeElement===a0){ev.preventDefault();z.focus()}else if(!ev.shiftKey&&document.activeElement===z){ev.preventDefault();a0.focus()}}
  };
  document.addEventListener('keydown',kd);document.body.style.overflow='hidden';
  o.addEventListener('mousedown',ev=>{if(ev.target===o)done()});
  o.querySelector('.x').onclick=done;
  q('lyrIgnS').onclick=async()=>{
    const v=q('lyrIgn').value.trim().slice(0,40),b=q('lyrIgnS');
    const sayI=(t,ok)=>{const n=q('lyrIm');n.textContent=t;n.className='msg'+(ok?' ok':'')};
    b.disabled=true;sayI('Saving…');
    try{
      const u=await sb.auth.updateUser({data:{ign:v}});
      if(u.error){sayI(u.error.message||'Could not save your in-game name.');b.disabled=false;return}
      if(a.user){a.user.user_metadata=Object.assign({},a.user.user_metadata,{ign:v})}
      sayI(v?'In-game name saved.':'In-game name cleared.',true);
    }catch(x){sayI('Could not reach the server. Try again.')}
    b.disabled=false;
  };
  q('lyrIgn').addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();q('lyrIgnS').click()}});
  q('lyrP3').onchange=ev=>['lyrP0','lyrP1','lyrP2'].forEach(id=>q(id).type=ev.target.checked?'text':'password');
  f.onsubmit=async ev=>{
    ev.preventDefault();
    const cur=q('lyrP0').value,nw=q('lyrP1').value,cf=q('lyrP2').value;
    if(!cur)return say('Enter your current password.');
    if(nw.length<6)return say('The new password must be at least 6 characters.');
    if(nw!==cf)return say('The new passwords do not match.');
    if(nw===cur)return say('Choose a password that is different from the current one.');
    go.disabled=true;say('Checking…');
    try{
      const em=(a.user&&a.user.email)||mailOf(a.username);
      const r=await sb.auth.signInWithPassword({email:em,password:cur});
      if(r.error){say('Your current password is wrong.');go.disabled=false;return}
      const u=await sb.auth.updateUser({password:nw});
      if(u.error){say(u.error.message||'Could not change the password.');go.disabled=false;return}
      f.reset();say('Password updated. Use it the next time you sign in.',true);
    }catch(x){say('Could not reach the server. Try again.')}
    go.disabled=false;
  };
  setTimeout(()=>q('lyrP0').focus(),60);
}
function nameOf(a){return a?(a.level>=60?OWNER_NAME:a.username):''}   // the Owner always shows as Ekko
function gradOf(a){   // colour of the username
  const n=String(nameOf(a)).toLowerCase();
  if(['ekko','sancty','kaioken','frost'].indexOf(n)>-1)return n;
  const l=a&&a.level||1;return l>=30&&l<50?'director':l>=20&&l<30?'support':'player';
}
function ignOf(a){   // in-game name saved on the account (Settings > Account), else ''
  const m=a&&a.user&&a.user.user_metadata;return String((m&&m.ign)||'').trim();
}
function discordOf(a){   // Discord name if the account is linked, else ''
  const d=((a&&a.user&&a.user.identities)||[]).find(i=>i.provider==='discord'),x=d&&d.identity_data;
  return x?((x.custom_claims&&x.custom_claims.global_name)||x.full_name||x.name||x.user_name||''):'';
}
function bar(a){   // premium top bar on every shop page: links, sliding gold indicator, profile dropdown (My Records · Settings · Log out)
  if(!a||document.getElementById('lyrNav'))return;
  const e=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const css=`
:root{--lyr-nav:64px;--lyr-ease:cubic-bezier(.2,.8,.2,1)}
body{padding-top:var(--lyr-nav)!important}
#lyrNav{position:fixed;top:0;left:0;right:0;z-index:50;height:var(--lyr-nav);display:flex;align-items:center;gap:20px;padding:0 clamp(12px,3vw,28px);
 font:600 14px Lato,system-ui,sans-serif;color:#ececf1;isolation:isolate;
 background:rgba(9,9,15,.5);-webkit-backdrop-filter:blur(28px) saturate(1.9);backdrop-filter:blur(28px) saturate(1.9);
 box-shadow:0 1px 0 rgba(255,255,255,.06) inset,0 10px 40px rgba(0,0,0,.25);transition:background .35s,box-shadow .35s;animation:lyrDrop .8s var(--lyr-ease) backwards}
#lyrNav::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;opacity:.9;
 background:radial-gradient(34% 160% at 10% -20%,rgba(124,92,255,.34),transparent 62%),radial-gradient(30% 160% at 48% -30%,rgba(0,208,190,.22),transparent 62%),radial-gradient(30% 160% at 90% -20%,rgba(255,172,64,.26),transparent 62%);
 background-size:140% 100%;animation:lyrAurora 18s ease-in-out infinite alternate}
#lyrNav::after{content:"";position:absolute;left:0;right:0;bottom:0;height:1px;pointer-events:none;
 background:linear-gradient(90deg,transparent,rgba(160,130,255,.7),rgba(0,220,200,.7),rgba(255,190,90,.8),transparent);background-size:200% 100%;opacity:.7;animation:lyrLine 9s linear infinite}
#lyrNav.sc{background:rgba(7,7,12,.72);box-shadow:0 1px 0 rgba(255,255,255,.06) inset,0 14px 44px rgba(0,0,0,.5)}
@keyframes lyrDrop{from{transform:translateY(-100%);opacity:0}}
@keyframes lyrAurora{to{background-position:100% 0}}
@keyframes lyrLine{to{background-position:200% 0}}
#lyrNav a,#lyrNav button{-webkit-tap-highlight-color:transparent}
#lyrNav :focus-visible{outline:2px solid #ffe9a8;outline-offset:3px;border-radius:8px}
#lyrNav .nb{display:flex;align-items:center;gap:10px;text-decoration:none;color:#ffe3a0;font:800 15px Cinzel,Georgia,serif;letter-spacing:2px;white-space:nowrap;padding:4px 2px}
#lyrNav .nb svg{width:28px;height:28px;flex:none;filter:drop-shadow(0 0 10px rgba(255,200,90,.5));transition:transform .6s var(--lyr-ease)}
#lyrNav .nb:hover svg{transform:rotate(180deg) scale(1.08)}
#lyrNav .nl{position:relative;display:flex;align-items:center;gap:2px;height:100%;flex:1;min-width:0;overflow-x:auto;scrollbar-width:none}
#lyrNav .nl::-webkit-scrollbar{display:none}
#lyrNav a.l{position:relative;display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 14px;border-radius:10px;color:#a9a9b6;text-decoration:none;white-space:nowrap;transition:color .25s,background-color .25s}
#lyrNav a.l svg{width:17px;height:17px;flex:none;opacity:.85}
#lyrNav a.l:hover{color:#fff;background:rgba(255,255,255,.06)}
#lyrNav a.l.on{color:#fff}
#lyrNav .ind{position:absolute;left:0;bottom:0;height:2px;width:0;border-radius:2px;opacity:0;pointer-events:none;background:linear-gradient(90deg,#a98bff,#38e0d0,#ffc46b);box-shadow:0 0 14px 1px rgba(120,220,220,.55)}
#lyrNav .ind.rd{transition:transform .5s cubic-bezier(.65,0,.2,1),width .5s cubic-bezier(.65,0,.2,1),opacity .3s}
#lyrNav .mw{position:relative;flex:none}
#lyrNav .me{display:flex;align-items:center;gap:10px;padding:4px 2px;margin:0;border:0;background:none;border-radius:8px;cursor:pointer;color:#ececf1;font:inherit;text-align:left}
#lyrNav .av{width:32px;height:32px;border-radius:50%;flex:none;background:#26262d center/cover no-repeat;display:inline-flex;align-items:center;justify-content:center;font:800 13px Cinzel,serif;color:#ffe3a0;box-shadow:0 0 0 1px rgba(255,255,255,.22);transition:box-shadow .3s}
#lyrNav .me:hover .av,#lyrNav .me[aria-expanded=true] .av{box-shadow:0 0 0 1px rgba(255,255,255,.5),0 0 16px rgba(160,140,255,.45)}
#lyrNav .me .tx{display:block;line-height:1.15}
#lyrNav .me .tx b{display:block;font-size:14px;max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;transition:filter .25s}
#lyrNav .me:hover .tx b{filter:brightness(1.25)}
#lyrNav .me .tx small{display:block;font-size:10.5px;font-weight:700;color:#9b9ba8;letter-spacing:.4px}
#lyrNav .me .cv{width:15px;height:15px;flex:none;opacity:.6;transition:transform .3s var(--lyr-ease),opacity .2s}
#lyrNav .me:hover .cv{opacity:1}
#lyrNav .me[aria-expanded=true] .cv{transform:rotate(180deg);opacity:1}
#lyrNav .pm{position:absolute;top:calc(100% + 12px);right:0;width:262px;padding:6px;border-radius:16px;
 background:linear-gradient(180deg,rgba(255,255,255,.08),rgba(255,255,255,0) 38%),rgba(14,14,21,.68);-webkit-backdrop-filter:blur(30px) saturate(1.9);backdrop-filter:blur(30px) saturate(1.9);
 border:1px solid rgba(255,255,255,.13);box-shadow:0 26px 60px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.12);
 transform-origin:calc(100% - 28px) -8px;opacity:0;visibility:hidden;transform:translateY(-8px) scale(.96);pointer-events:none;
 transition:opacity .18s ease,transform .28s var(--lyr-ease),visibility 0s linear .28s}
#lyrNav .pm.open{opacity:1;visibility:visible;transform:none;pointer-events:auto;transition-delay:0s}
#lyrNav .ph{display:flex;align-items:center;gap:12px;padding:10px 10px 12px}
#lyrNav .ph .av{width:42px;height:42px;font-size:17px}
#lyrNav .ph b{display:block;font-size:15px;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#lyrNav .ph small{display:inline-block;margin-top:4px;padding:1px 9px;border-radius:999px;font-size:10px;font-weight:800;letter-spacing:.5px;color:#d9d9e4;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.14)}
#lyrNav .sep{height:1px;margin:4px 6px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.16),transparent)}
#lyrNav .mi{display:flex;align-items:center;gap:12px;width:100%;padding:10px 12px;border:0;border-radius:10px;background:transparent;color:#ececf1;font:600 14px Lato,system-ui,sans-serif;text-decoration:none;cursor:pointer;text-align:left;transition:background-color .18s,color .18s,transform .18s var(--lyr-ease)}
#lyrNav .mi svg{width:18px;height:18px;flex:none;opacity:.8}
#lyrNav .mi:hover,#lyrNav .mi:focus-visible{background:rgba(255,255,255,.09);color:#fff;transform:translateX(2px)}
#lyrNav .mi.out{color:#ff9d8f}
#lyrNav .mi.out:hover,#lyrNav .mi.out:focus-visible{background:rgba(240,74,53,.16);color:#ffbab0}
/* ---- navigation bar: same look as the shop (index.html): solid dark panel, gold line, red active tab. No aurora / neon. ---- */
#lyrNav,#lyrNav.sc{background:#0b0b0d;-webkit-backdrop-filter:none;backdrop-filter:none;border-bottom:2px solid #d9a441;box-shadow:0 6px 18px rgba(0,0,0,.6)}
#lyrNav::before,#lyrNav::after{display:none}
#lyrNav .nb{color:#f0b640}
#lyrNav .nb svg{filter:none}
#lyrNav a.l{color:#e9e9ea;border:1px solid transparent;border-radius:6px}
#lyrNav a.l:hover{color:#fff;background:#1d1d20;border-color:#4a4a4f}
#lyrNav a.l.on{color:#fff;background:#c4160e;border-color:#d9a441}
#lyrNav .ind{display:none}
#lyrNav .me:hover .av,#lyrNav .me[aria-expanded=true] .av{box-shadow:0 0 0 2px #d9a441}
#lyrNav .av{box-shadow:0 0 0 1px #d9a441}
#lyrNav .pm{background:#131315;-webkit-backdrop-filter:none;backdrop-filter:none;border:1px solid #d9a441;border-radius:8px;box-shadow:0 14px 34px rgba(0,0,0,.75)}
#lyrNav .sep{background:#34343a}
#lyrNav .ph small{background:#1d1d20;border-color:#d9a441;color:#f0b640}
#lyrNav .mi{border-radius:6px}
#lyrNav .mi:hover,#lyrNav .mi:focus-visible{background:#1d1d20}
#lyrNav .mi.out:hover,#lyrNav .mi.out:focus-visible{background:#8e0a08;color:#fff}
#lyrNav :focus-visible{outline-color:#d9a441}
html.lyr-leave body>*:not(#lyrNav){opacity:0;transition:opacity .16s ease}

/* username colours (nav, profile, anywhere) */
.lyr-g{width:fit-content;max-width:100%;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:transparent;font-weight:800}
.lyr-g-player{background-image:linear-gradient(90deg,#ff6a00,#ffc21a)}
.lyr-g-ekko{background-image:linear-gradient(90deg,#ff8fd6,#e0307f)}
.lyr-g-sancty{background-image:linear-gradient(90deg,#63bcff,#2b4fe0)}
.lyr-g-kaioken{background-image:linear-gradient(90deg,#ff5a5a,#c01212)}
.lyr-g-frost{background-image:linear-gradient(90deg,#fff04d,#ff9d12)}
.lyr-g-support{background-image:linear-gradient(90deg,#36b3ff,#0b8aa0)}
.lyr-g-director{background-image:linear-gradient(100deg,#ff8ad8,#8ad7ff,#9dffd0,#fff39a,#ff8ad8);background-size:200% 100%;animation:lyrHolo 4s linear infinite}
@keyframes lyrHolo{to{background-position:200% 0}}

/* settings window */
#lyrSet{position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(3,4,12,.62);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);animation:lyrFade .25s ease;font:600 14px Lato,system-ui,sans-serif;color:#ececf1}
#lyrSet .sd{width:min(100%,420px);padding:20px;border-radius:18px;background:linear-gradient(180deg,rgba(255,255,255,.08),rgba(255,255,255,0) 35%),rgba(16,16,24,.9);border:1px solid rgba(255,255,255,.14);box-shadow:0 30px 80px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.12);animation:lyrPop .4s var(--lyr-ease)}
#lyrSet .sh{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}
#lyrSet h2{margin:0;font:800 1.15rem Cinzel,Georgia,serif;color:#ffe3a0;letter-spacing:1px}
#lyrSet h3{margin:14px 0 4px;font-size:.95rem;color:#fff}
#lyrSet .hint{margin:0 0 12px;font-size:.8rem;color:#a9a9b6;font-weight:600}
#lyrSet .x{width:34px;height:34px;border-radius:10px;border:0;background:rgba(255,255,255,.07);color:#ddd;font-size:15px;cursor:pointer;transition:background .2s}
#lyrSet .x:hover{background:rgba(255,255,255,.16)}
#lyrSet label{display:block;margin:10px 0 4px;font-size:.78rem;color:#c6c6d2}
#lyrSet input[type=password],#lyrSet input[type=text]{width:100%;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.4);color:#fff;font:600 14px Lato,system-ui,sans-serif;outline:none;transition:border-color .2s,box-shadow .2s}
#lyrSet input:focus{border-color:#a98bff;box-shadow:0 0 0 3px rgba(169,139,255,.25)}
#lyrSet .sp{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:.8rem;color:#c6c6d2;cursor:pointer}
#lyrSet .go{width:100%;margin-top:14px;padding:11px;border-radius:10px;border:0;cursor:pointer;color:#1c1100;font:800 14px Lato,system-ui,sans-serif;background:linear-gradient(135deg,#ffe9a8,#ffc24d 55%,#f0a020);transition:filter .2s,transform .2s var(--lyr-ease)}
#lyrSet .go:hover:not(:disabled){filter:brightness(1.1);transform:translateY(-1px)}
#lyrSet .go:disabled{opacity:.6;cursor:wait}
#lyrSet .ro{padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);color:#ececf1;font:600 14px Lato,system-ui,sans-serif;word-break:break-all;letter-spacing:.3px}
#lyrSet .igr{display:flex;gap:8px}#lyrSet .igr input{flex:1;min-width:0}
#lyrSet .sv{flex:none;padding:0 16px;border-radius:10px;border:0;cursor:pointer;color:#1c1100;font:800 13px Lato,system-ui,sans-serif;background:linear-gradient(135deg,#ffe9a8,#ffc24d 55%,#f0a020)}
#lyrSet .sv:disabled{opacity:.6;cursor:wait}
#lyrSet .acct{padding-bottom:6px;margin-bottom:6px;border-bottom:1px solid rgba(255,255,255,.1)}
#lyrSet .acct h3{margin-top:6px}
#lyrSet .sd{max-height:94vh;overflow:auto}
#lyrSet .msg{min-height:1.2em;margin:10px 0 0;font-size:.82rem;color:#ff9d8f}
#lyrSet .msg.ok{color:#7ee8a2}
@keyframes lyrFade{from{opacity:0}}
@keyframes lyrPop{from{opacity:0;transform:translateY(22px) scale(.96)}}
@media(max-width:700px){
 #lyrNav{gap:8px}
 #lyrNav .nb span,#lyrNav .me .tx{display:none}
 #lyrNav a.l{padding:0 11px}
 #lyrNav .pm{position:fixed;top:calc(var(--lyr-nav) + 10px);right:10px;left:auto;width:min(270px,calc(100vw - 20px))}
}
@media(max-width:480px){#lyrNav a.l:not(.on) span{display:none}#lyrNav a.l{padding:0 10px}}
@media(prefers-reduced-motion:reduce){#lyrNav,#lyrNav *,#lyrSet,#lyrSet *,.lyr-g{animation:none!important;transition:none!important}}`;
  const st=document.createElement('style');st.id='lyrNavCss';st.textContent=css;document.head.appendChild(st);

  const ico={
    shop:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/></svg>',
    cal:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    staff:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg>',
    rec:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/></svg>',
    set:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    out:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>',
    cv:'<svg class="cv" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>'
  };
  const crest='<svg viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="lyrG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe9a8"/><stop offset=".5" stop-color="#d9a441"/><stop offset="1" stop-color="#8a5a12"/></linearGradient></defs><path d="M16 2l12 11-12 17L4 13z" fill="url(#lyrG)"/><path d="M16 8l6 5.5L16 23l-6-9.5z" fill="#1b1203" opacity=".55"/><path d="M16 2l4 5.5H12z" fill="#fff" opacity=".35"/></svg>';
  const nm=nameOf(a),gc='lyr-g lyr-g-'+gradOf(a),img=avatarOf(a),letter=e(nm.charAt(0).toUpperCase());
  const avatar=cls=>`<span class="av"${img?` style="background-image:url('${e(img)}')"`:''}>${img?'':letter}</span>`;
  const L=(h,t,i,v)=>`<a class="l" href="${h}" data-v="${v||''}" data-f="${h.split('#')[0]}">${ico[i]}<span>${t}</span></a>`;
  const n=document.createElement('nav');n.id='lyrNav';n.setAttribute('aria-label','Main');
  n.innerHTML=`<a class="nb" href="index.html" aria-label="Lyrium AQ shop">${crest}<span>LYRIUM AQ</span></a>`
   +`<div class="nl">${L('index.html','Shop','shop','shop')}${L('index.html#calendar','Calendar','cal','cal')}${a.level>=50?L('staff.html','Staff Panel','staff'):''}<i class="ind"></i></div>`
   +`<div class="mw"><button type="button" class="me" id="lyrMe" aria-haspopup="menu" aria-expanded="false" aria-controls="lyrPm">${avatar()}<span class="tx"><b class="${gc}">${e(nm)}</b><small>${e(a.name)}</small></span>${ico.cv}</button>`
   +`<div class="pm" id="lyrPm" role="menu" aria-label="Account"><div class="ph">${avatar()}<div><b class="${gc}">${e(nm)}</b><small>${e(a.name)}</small></div></div><div class="sep"></div>`
   +`<a class="mi" role="menuitem" href="profile.html" data-f="profile.html">${ico.rec}My Records</a>`
   +`<button type="button" class="mi" role="menuitem" id="lyrSetBtn">${ico.set}Settings</button>`
   +`<div class="sep"></div><button type="button" class="mi out" role="menuitem" id="lyrOut">${ico.out}Log out</button></div></div>`;
  document.body.prepend(n);

  // ----- active link + sliding gold indicator -----
  const nl=n.querySelector('.nl'),ind=n.querySelector('.ind'),me=n.querySelector('#lyrMe'),pm=n.querySelector('#lyrPm');
  const curView=()=>here()==='index.html'&&location.hash==='#calendar'?'cal':'shop';
  const mark=()=>{
    const f=here(),v=curView();
    nl.querySelectorAll('a.l').forEach(x=>{
      const on=f==='index.html'?(x.dataset.f==='index.html'&&x.dataset.v===v):x.dataset.f===f;
      x.classList.toggle('on',on);if(on)x.setAttribute('aria-current','page');else x.removeAttribute('aria-current');
    });
    me.classList.toggle('on',f==='profile.html');
    place();
  };
  function place(){
    const on=nl.querySelector('a.l.on');
    if(!on){ind.style.opacity='0';return}
    ind.style.opacity='1';ind.style.width=on.offsetWidth+'px';ind.style.transform='translateX('+on.offsetLeft+'px)';
    on.scrollIntoView&&on.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  mark();
  requestAnimationFrame(()=>requestAnimationFrame(()=>ind.classList.add('rd')));
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(place);
  addEventListener('resize',place);
  addEventListener('lyr:view',mark);addEventListener('hashchange',mark);addEventListener('popstate',mark);

  // ----- profile dropdown -----
  const items=()=>[...pm.querySelectorAll('.mi')];
  const open=(focus)=>{pm.classList.add('open');me.setAttribute('aria-expanded','true');if(focus){const i=items();(focus==='last'?i[i.length-1]:i[0]).focus()}};
  const close=(back)=>{if(!pm.classList.contains('open'))return;pm.classList.remove('open');me.setAttribute('aria-expanded','false');if(back)me.focus()};
  me.onclick=()=>pm.classList.contains('open')?close():open();
  me.addEventListener('keydown',ev=>{if(ev.key==='ArrowDown'){ev.preventDefault();open('first')}else if(ev.key==='ArrowUp'){ev.preventDefault();open('last')}});
  pm.addEventListener('keydown',ev=>{
    const i=items(),k=i.indexOf(document.activeElement);
    if(ev.key==='ArrowDown'){ev.preventDefault();i[(k+1)%i.length].focus()}
    else if(ev.key==='ArrowUp'){ev.preventDefault();i[(k-1+i.length)%i.length].focus()}
    else if(ev.key==='Home'){ev.preventDefault();i[0].focus()}
    else if(ev.key==='End'){ev.preventDefault();i[i.length-1].focus()}
    else if(ev.key==='Tab')close();
  });
  document.addEventListener('keydown',ev=>{if(ev.key==='Escape')close(true)});
  document.addEventListener('pointerdown',ev=>{if(!n.querySelector('.mw').contains(ev.target))close()});
  const sc=()=>n.classList.toggle('sc',scrollY>8);sc();addEventListener('scroll',sc,{passive:true});

  // ----- navigation: Shop <-> Calendar swap inside index with no reload; other pages fade out first -----
  n.addEventListener('click',ev=>{
    const a2=ev.target.closest('a[href]');
    if(!a2||ev.defaultPrevented||ev.button||ev.metaKey||ev.ctrlKey||ev.shiftKey||ev.altKey)return;
    close();
    const v=a2.dataset.v;
    if(v&&here()==='index.html'&&window.LYR_VIEW){ev.preventDefault();window.LYR_VIEW.go(v);return}
    if(a2.dataset.f===here()&&a2.getAttribute('href').indexOf('#')>-1)return;     // same page, only a hash change
    ev.preventDefault();const h=a2.getAttribute('href');
    document.documentElement.classList.add('lyr-leave');
    setTimeout(()=>{location.href=h},matchMedia('(prefers-reduced-motion:reduce)').matches?0:170);
  });
  addEventListener('pageshow',ev=>{if(ev.persisted)document.documentElement.classList.remove('lyr-leave')});
  n.querySelector('#lyrSetBtn').onclick=()=>{close();settings(a)};
  n.querySelector('#lyrOut').onclick=logout;
}
window.LYR={OWNER_NAME,nameOf,gradOf,discordOf,ignOf,settings,avatarOf,fileOf,sb,NAMES,PAGE_MIN,LOGIN,HOME,here,mailOf,safeNext,session,access,guard,logout,bar,goLogin};
})();