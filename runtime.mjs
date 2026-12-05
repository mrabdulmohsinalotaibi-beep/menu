const J=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json;charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...extra}});
const fail=(error,status=400)=>{throw {error,status}};
const enc=new TextEncoder(), hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
async function digest(s){return hex(await crypto.subtle.digest('SHA-256',enc.encode(s)))}
async function sign(secret,value){const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,enc.encode(value)))}
const stmt=(e,s,...p)=>e.DB.prepare(s).bind(...p);
const clean=(s,n)=>typeof s==='string'?s.trim().slice(0,n):'';
const keyRE=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const fixed=new Set(['api','studio','admin','cdn-cgi','login','assets','robots','favicon','support','www']);
const ready=e=>Boolean(e.OTP_SECRET&&e.MAIL_FROM&&(e.EMAIL||e.RESEND_API_KEY));
const numberRE=/^9665\d{8}$/;
function phone(s){s=clean(s,30).replace(/[\s()+-]/g,'');return s.replace(/^00966/,'966').replace(/^05/,'9665')}
function image(s){return typeof s==='string'&&s.length<=70000&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)?s:''}
function color(s,f){return typeof s==='string'&&/^#[a-f\d]{6}$/i.test(s)?s:f}
function sanitize(d) {
  const raw=Array.isArray(d.items)?d.items:[];
  if(raw.length>18)fail('الحد الآن ١٨ صنف لكل قائمة طعام.');
  const sl=clean(d.slug,45).toLowerCase(), name=clean(d.name,65), wa=phone(d.wa);
  if(!name||!keyRE.test(sl)||sl.length<3||fixed.has(sl))fail('اكتب اسم المطعم ورابطًا من حروف إنجليزية أو أرقام، مثل alreef.');
  if(wa&&!numberRE.test(wa))fail('اكتب رقم واتساب جوال سعودي صحيح، مثل 05XXXXXXXX.');
  const ids=new Set();
  const items=raw.map(x=>{const n=clean(x.name,65),id=clean(x.id,50);if(!n||!id||ids.has(id)||!keyRE.test(id)||!Number.isSafeInteger(x.price)||x.price<0||x.price>999900)fail('راجع اسم وسعر كل صنف.');ids.add(id);return {id,name:n,price:x.price,category:clean(x.category,30)||'قائمة الطعام',description:clean(x.description,120),qty:x.qty===null?null:(Number.isSafeInteger(x.qty)&&x.qty>=0?Math.min(x.qty,999):null),hidden:x.hidden===true,image:image(x.image)}});
  return {name,slug:sl,wa,summary:clean(d.summary,130),hours:clean(d.hours,100),theme:['meals','cafe','compact'].includes(d.theme)?d.theme:'meals',primary:color(d.primary,'#392871'),accent:color(d.accent,'#fa93cb'),logo:image(d.logo),cover:image(d.cover),items};
}
async function data(r,max=1200000){if(!r.headers.get('content-type')?.startsWith('application/json'))fail('صيغة الطلب غير مدعومة.',415);const reader=r.body?.getReader();let n=0,b='';if(!reader)fail('لا توجد بيانات.');const dec=new TextDecoder();while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max){await reader.cancel();fail('الصور كبيرة. اختر صورًا أصغر.',413)}b+=dec.decode(value,{stream:true})}try{const o=JSON.parse(b+dec.decode());if(!o||Array.isArray(o)||typeof o!=='object')throw 0;return o;}catch{fail('تعذّر قراءة الطلب.')}}
async function limit(e,k,count,sec,now){const bucket=Math.floor(now/sec);const v=await stmt(e,'INSERT INTO rate(k,n,expires) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1 WHERE n<? RETURNING n',k+':'+bucket,(bucket+1)*sec,count).first();if(!v)fail('محاولات كثيرة. انتظر شوي وحاول مرة أخرى.',429)}
const emailOf=v=>{const x=clean(v,254).toLowerCase();if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(x))fail('اكتب عنوان بريد صحيح.');return x};
function generateCode(){const a=new Uint32Array(1);do{crypto.getRandomValues(a)}while(a[0]>=4294000000);return String(a[0]%1000000).padStart(6,'0')}
async function deliver(e,to,code){const subject='رمز الدخول إلى منيو الذات', text='رمز دخولك: '+code+'\nصالح لمدة 10 دقائق. لا تشارك هذا الرمز.';
 if(e.EMAIL){await e.EMAIL.send({to,from:e.MAIL_FROM,subject,text});return;}
 const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{authorization:'Bearer '+e.RESEND_API_KEY,'content-type':'application/json'},body:JSON.stringify({from:e.MAIL_FROM,to:[to],subject,text})});if(!r.ok)throw Error('Unable to send');
}
function cookie(token,age){return '__Host-menu='+token+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Lax'}
async function session(r,e,now){const t=r.headers.get('cookie')?.match(/(?:^|;\s*)__Host-menu=([a-f0-9]{64})(?:;|$)/)?.[1];if(!t)return null;const hash=await digest(t), s=await stmt(e,'SELECT email FROM sessions WHERE token=? AND expires>?',hash,now).first();return s?{email:s.email,hash}:null}
async function api(r,e,ctx,u){const p=u.pathname,now=Math.floor(Date.now()/1000);
 if(r.method==='POST'&&r.headers.get('origin')!==u.origin)fail('افتح منيو الذات مباشرة وحاول مرة ثانية.',403);
 if(r.method==='GET'&&p==='/api/status')return J({emailConfigured:ready(e)});
 if(r.method==='GET'&&p.startsWith('/api/menu/')){
  const slug=p.split('/')[3];if(!keyRE.test(slug??'')||p.split('/').length!==4)fail('قائمة الطعام غير متاحة.',404);
  const x=await stmt(e,'SELECT live FROM shops WHERE slug=? AND suspended=0 AND live IS NOT NULL',slug).first();
  if(!x)fail('قائمة الطعام غير متاحة.',404);
  const menu=JSON.parse(x.live);menu.items=menu.items.filter(i=>!i.hidden);return J({menu});
 }
 if(r.method==='POST'&&p.startsWith('/api/auth/')&&p!=='/api/auth/logout'){
  if(!ready(e))fail('خدمة إرسال الرموز لم تُفعّل بعد. لا تحتاج ترسل معلوماتك الآن.',503);
  const d=await data(r,2048),to=emailOf(d.email),ip=r.headers.get('CF-Connecting-IP')||'unknown',eh=await sign(e.OTP_SECRET,'mail:'+to),ih=await sign(e.OTP_SECRET,'ip:'+ip);
  if(p==='/api/auth/request'){
    await limit(e,'send-ip:'+ih,12,3600,now);await limit(e,'send-email:'+eh,4,3600,now);await limit(e,'send-total',100,86400,now);
    const code=generateCode(),h=await sign(e.OTP_SECRET,'otp:'+eh+':'+code);
    const row=await stmt(e,'INSERT INTO otp(email,digest,expires,sent) VALUES(?,?,?,?) ON CONFLICT(email) DO UPDATE SET digest=excluded.digest,expires=excluded.expires,tries=0,sent=excluded.sent WHERE otp.sent<=? RETURNING email',eh,h,now+600,now,now-60).first();
    if(!row)fail('انتظر دقيقة قبل طلب رمز جديد.',429);
    try{await deliver(e,to,code)}catch{await stmt(e,'DELETE FROM otp WHERE email=? AND digest=?',eh,h).run();fail('تعذّر إرسال الرمز الآن. تقدر تعيد المحاولة بعد قليل.',503)}
    if(Math.random()<0.05)ctx.waitUntil(e.DB.batch([stmt(e,'DELETE FROM otp WHERE expires<=?',now),stmt(e,'DELETE FROM rate WHERE expires<=?',now),stmt(e,'DELETE FROM sessions WHERE expires<=?',now)]).catch(()=>{}));
    return J({sent:true});
  }
  if(p==='/api/auth/verify'){
    await limit(e,'verify-ip:'+ih,30,3600,now);
    const code=clean(d.code,12).replace(/[٠-٩]/g,x=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(x)));if(!/^\d{6}$/.test(code))fail('اكتب رمز التحقق من ٦ أرقام.');
    const h=await sign(e.OTP_SECRET,'otp:'+eh+':'+code);
    const claimed=await stmt(e,'DELETE FROM otp WHERE email=? AND expires>? AND tries<5 AND digest=? RETURNING email',eh,now,h).first();
    if(!claimed){await stmt(e,'UPDATE otp SET tries=tries+1 WHERE email=? AND expires>? AND tries<5',eh,now).run();fail('الرمز غير صحيح أو منتهي. راجع الرسالة أو اطلب رمزًا جديدًا.',401);}
    const token=random(32);await stmt(e,'INSERT INTO sessions(token,email,expires) VALUES(?,?,?)',await digest(token),to,now+1209600).run();return J({email:to},200,{'set-cookie':cookie(token,1209600)});
  }
 }
 const s=await session(r,e,now);if(!s)fail('سجّل الدخول بالبريد أولًا.',401);
 const admin=s.email===e.MANAGER_EMAIL;
 if(p==='/api/auth/logout'&&r.method==='POST'){await stmt(e,'DELETE FROM sessions WHERE token=?',s.hash).run();return J({ok:true},200,{'set-cookie':cookie('',0)})}
 if(p==='/api/me'&&r.method==='GET'){const x=await stmt(e,'SELECT draft,live IS NOT NULL AS live,suspended FROM shops WHERE owner=?',s.email).first();return J({email:s.email,admin,menu:x?JSON.parse(x.draft):null,live:!!x?.live,suspended:!!x?.suspended})}
 if(p==='/api/shop'&&r.method==='POST'){
   const b=await data(r),m=sanitize(b.menu??{}), mode=b.action;
   if(!['save','publish','unpublish'].includes(mode))fail('الأمر غير معروف.');
   if(mode==='publish'&&(!m.wa||!m.items.some(i=>!i.hidden)))fail('قبل النشر، أضف رقم واتساب وصنفًا واحدًا ظاهرًا.');
   const current=await stmt(e,'SELECT id,slug,live,suspended FROM shops WHERE owner=?',s.email).first();
   if(current?.suspended)fail('المتجر موقوف. تواصل مع إدارة المنصة.',403);
   if(current?.live&&current.slug!==m.slug)fail('ألغِ النشر أولًا إذا تحتاج تغيير رابط قائمة الطعام.');
   const used=await stmt(e,'SELECT id FROM shops WHERE slug=?',m.slug).first();
   if(used?.id&&used.id!==current?.id)fail('هذا الرابط مستخدم. اختر اسم رابط آخر.',409);
   const serialized=JSON.stringify(m);if(enc.encode(serialized).length>1000000)fail('الصور كبيرة. خفّف حجم بعض الصور.');
   try{await stmt(e,'INSERT INTO shops(id,owner,slug,draft,live,updated) VALUES(?,?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET slug=excluded.slug,draft=excluded.draft,live=CASE WHEN ?=1 THEN excluded.live WHEN ?=1 THEN NULL ELSE shops.live END,updated=excluded.updated WHERE shops.suspended=0',current?.id||crypto.randomUUID(),s.email,m.slug,serialized,mode==='publish'?serialized:null,now,mode==='publish'?1:0,mode==='unpublish'?1:0).run()}
   catch(err){if(String(err).includes('UNIQUE'))fail('هذا الرابط مستخدم. اختر اسم رابط آخر.',409);throw err;}
   const state=await stmt(e,'SELECT live IS NOT NULL AS live,suspended FROM shops WHERE owner=?',s.email).first();
   if(state?.suspended)fail('المتجر موقوف. تواصل مع إدارة المنصة.',403);
   return J({menu:m,live:!!state?.live});
 }
 if(p==='/api/admin'&&admin&&r.method==='GET'){const after=clean(u.searchParams.get('after'),55);const x=await stmt(e,'SELECT id,slug,owner,live IS NOT NULL AS live,suspended FROM shops WHERE slug>? ORDER BY slug LIMIT 51',after).all();return J({shops:x.results.slice(0,50),next:x.results.length>50?x.results[49].slug:null})}
 if(p==='/api/admin'&&admin&&r.method==='POST'){const b=await data(r,2048), target=clean(b.id,50);if(!keyRE.test(target)||typeof b.suspended!=='boolean')fail('حالة المتجر غير صالحة.');
   const s=b.suspended?1:0;const [x]=await e.DB.batch([stmt(e,'UPDATE shops SET suspended=? WHERE id=?',s,target),stmt(e,'INSERT INTO audit(shop_id,suspended,at) SELECT id,?,? FROM shops WHERE id=?',s,now,target)]);
   if(!x.meta.changes)fail('المتجر غير موجود.',404);return J({ok:true})}
 fail('غير مسموح.',403);
}
export default {async fetch(r,e,ctx){const u=new URL(r.url);
 try{if(!e.DB&&e.STORE)e={...e,DB:bindStorage(e)};if(u.pathname.startsWith('/api/')){if(!['GET','POST'].includes(r.method))fail('الطريقة غير متاحة.',405);return await api(r,e,ctx,u)}
 if(r.method!=='GET'&&r.method!=='HEAD')return new Response(null,{status:405});
 if(u.pathname==='/brand/menu.png'||u.pathname==='/brand/cairo.woff2'){
  const logo=u.pathname.endsWith('.png'),b=logo?e.BRAND_LOGO:e.BRAND_FONT;
  if(!b)return new Response(null,{status:404});
  return new Response(r.method==='HEAD'?null:b,{headers:{'content-type':logo?'image/png':'font/woff2','cache-control':'public,max-age=86400','x-content-type-options':'nosniff'}});
 }
 if(u.pathname==='/robots.txt')return new Response('User-agent: *\nDisallow: /studio\nDisallow: /admin\nDisallow: /api/\n',{headers:{'content-type':'text/plain'}});
 if(u.pathname==='/'||u.pathname==='/studio'||u.pathname==='/admin'||/^\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/.test(u.pathname))return new Response(r.method==='HEAD'?null:PAGE,{headers:{'content-type':'text/html;charset=utf-8','cache-control':'no-cache','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}});
 return new Response('Not found',{status:404});
 }catch(err){return J({error:err?.status?err.error:'صار خطأ مؤقت. حاول مرة ثانية.'},err?.status??500)} }};
