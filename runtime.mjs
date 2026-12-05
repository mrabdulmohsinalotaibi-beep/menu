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
const ownerAddress=e=>clean(e.OWNER_EMAIL||e.MANAGER_EMAIL,254).toLowerCase();
const authMode=e=>e.AUTH_MODE==='public'?'public':e.AUTH_MODE==='pilot'&&ownerAddress(e)?'pilot':'closed';
const ready=e=>Boolean(authMode(e)!=='closed'&&e.OTP_SECRET&&e.MAIL_FROM&&(e.EMAIL||e.RESEND_API_KEY));
const numberRE=/^9665\d{8}$/;
function phone(s){s=clean(s,30).replace(/[\s()+-]/g,'');return s.replace(/^00966/,'966').replace(/^05/,'9665')}
function image(s){return typeof s==='string'&&s.length<=70000&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)?s:''}
function color(s,f){return typeof s==='string'&&/^#[a-f\d]{6}$/i.test(s)?s:f}
const managedOwner=a=>typeof a==='string'&&a.startsWith('managed:');
const itemLimit=(account,id)=>managedOwner(account)||id?.startsWith('managed-')?60:18;
function sanitize(d,maxItems=18) {
  const raw=Array.isArray(d.items)?d.items:[];
  if(raw.length>maxItems)fail('عدد الأصناف تجاوز الحد المسموح: '+maxItems+'.');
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
// The payload is set only by the deployment administrator, never by a web request.
async function initialStoreDraft(e,now){
 if(!e.INITIAL_STORE_DRAFT)return null;
 try{
  const raw=JSON.parse(e.INITIAL_STORE_DRAFT);
  if(!Array.isArray(raw.items)||!Array.isArray(raw.categories))return false;
  const m=sanitize({...raw,items:raw.items.map(([name,price,category],i)=>({name,price,category:raw.categories[category],id:'item-'+(i+1),qty:null}))},60);
  if(m.slug.length>40||!m.items.length||m.wa)return false;
  const id='managed-'+m.slug, account='managed:'+m.slug;
  const exists=()=>stmt(e,`SELECT 1 AS ready FROM managed_imports i JOIN shops s ON s.id=i.shop_id WHERE i.slug=? AND s.id=?`,m.slug,id).first();
  if(await exists())return true;
  await e.DB.batch([
   stmt(e,`INSERT OR IGNORE INTO shops(id,owner,slug,draft,live,updated)
      SELECT ?,?,?,?,NULL,? WHERE NOT EXISTS(SELECT 1 FROM managed_imports WHERE slug=?)`,id,account,m.slug,JSON.stringify(m),now,m.slug),
   stmt(e,`INSERT INTO platform_events(actor,operation,target,at) SELECT 'platform-import','store_import',?,? WHERE changes()=1`,m.slug,now),
   stmt(e,`INSERT OR IGNORE INTO managed_imports(slug,shop_id)
      SELECT ?,id FROM shops WHERE id=? AND owner=? AND slug=? AND live IS NULL`,m.slug,id,account,m.slug)
  ]);
  return !!await exists();
 }catch{return false;}
}
async function api(r,e,ctx,u){const p=u.pathname,now=Math.floor(Date.now()/1000);
 if(r.method==='POST'&&r.headers.get('origin')!==u.origin)fail('افتح منيو الذات مباشرة وحاول مرة ثانية.',403);
 if(p.startsWith('/api/pickup-response/'))return publicPickupReply(r,e,p.slice('/api/pickup-response/'.length),now);
 if(r.method==='GET'&&p==='/api/status'){const seeded=await initialStoreDraft(e,now);return J({emailConfigured:ready(e),registrationOpen:ready(e)&&authMode(e)==='public',...(seeded===null?{}:{initialDataReady:seeded})});}
 if(r.method==='GET'&&p.startsWith('/api/menu/')){
  const slug=p.split('/')[3];if(!keyRE.test(slug??'')||p.split('/').length!==4)fail('قائمة الطعام غير متاحة.',404);
  const x=await stmt(e,'SELECT id,live FROM shops WHERE slug=? AND suspended=0 AND live IS NOT NULL AND '+activeShopClause,slug).first();
  if(!x)fail('قائمة الطعام غير متاحة.',404);
  const menu=JSON.parse(x.live);menu.items=menu.items.filter(i=>!i.hidden);return J({menu,basketKey:(await digest('store-basket:'+x.id)).slice(0,24)});
 }
 if(r.method==='POST'&&p.startsWith('/api/auth/')&&p!=='/api/auth/logout'){
  if(!ready(e))fail('خدمة إرسال الرموز لم تُفعّل بعد. لا تحتاج ترسل معلوماتك الآن.',503);
  const d=await data(r,2048),to=emailOf(d.email);
  if(authMode(e)==='pilot'&&to!==ownerAddress(e))fail('التسجيل العام غير متاح حاليًا.',403);
  const ip=r.headers.get('CF-Connecting-IP')||'unknown',eh=await sign(e.OTP_SECRET,'mail:'+to),ih=await sign(e.OTP_SECRET,'ip:'+ip);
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
    if(await binCheck(e,'account',to))fail('حسابك في سلة المحذوفات. تواصل مع إدارة الموقع لاستعادته.',403);
    const token=random(32);const hash=await digest(token);const [sessionCreated]=await e.DB.batch([
      stmt(e,"INSERT INTO sessions(token,email,expires) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM recycle_bin b WHERE b.kind='account' AND b.subject=?)",hash,to,now+1209600,to),
      stmt(e,'INSERT INTO verified_accounts(email,first_seen,last_seen) VALUES(?,?,?) ON CONFLICT(email) DO UPDATE SET last_seen=excluded.last_seen',to,now,now)
    ]);if(!sessionCreated.meta.changes)fail('حسابك في سلة المحذوفات. تواصل مع إدارة الموقع لاستعادته.',403);return J({email:to},200,{'set-cookie':cookie(token,1209600)});
  }
 }
 const s=await session(r,e,now);if(!s)fail('سجّل الدخول بالبريد أولًا.',401);
 const owner=ownerAddress(e);
 if(await binCheck(e,'account',s.email))fail('حسابك في سلة المحذوفات. تواصل مع الإدارة لاستعادته.',403);
 const role=await effectiveRole(e,s.email);
 const admin=['owner','full','operator','reader'].includes(role),write=hasStoreAccess(role),full=elevated(role);
 if(p==='/api/admin/saddah')return saddahInbox(r,e,role,now*1000);
 if(p==='/api/shop/pickup-replies')return merchantPickupReplies(r,e,u,s,role,now);
 if(p==='/api/trash')return recycle(r,e,u,s,role,now);
 if(p==='/api/auth/logout'&&r.method==='POST'){await stmt(e,'DELETE FROM sessions WHERE token=?',s.hash).run();return J({ok:true},200,{'set-cookie':cookie('',0)})}
 if(p==='/api/me'&&r.method==='GET'){const x=await stmt(e,'SELECT draft,live IS NOT NULL AS live,suspended,id,NOT ('+activeShopClause+') AS trashed FROM shops WHERE owner=?',s.email).first();return J({email:s.email,admin,role,menu:x&&!x.trashed?JSON.parse(x.draft):null,live:!!x?.live&&!x?.trashed,suspended:!!x?.suspended,shopId:x?.id??null,itemLimit:itemLimit(s.email,x?.id),storeTrashed:!!x?.trashed})}
 if(p==='/api/shop'&&r.method==='POST')return J(await saveShop(e,s.email,await data(r),now));
 if(p==='/api/admin'&&admin&&r.method==='GET'){
   const q=clean(u.searchParams.get('q'),80).toLowerCase(),after=clean(u.searchParams.get('after'),55),status=clean(u.searchParams.get('status'),15);
   const x=await stmt(e,`SELECT id,slug,${write?"CASE WHEN owner GLOB 'managed:*' THEN NULL ELSE owner END AS owner":'NULL AS owner'}, owner GLOB 'managed:*' AS managed,json_extract(draft,'$.name') AS name,live IS NOT NULL AS live,suspended,updated
      FROM shops WHERE ${activeShopClause} AND slug>? AND (?='' OR instr(lower(slug),?)>0 OR instr(lower(json_extract(draft,'$.name')),?)>0 OR (?=1 AND instr(lower(owner),?)>0))
      AND (?='' OR (?='suspended' AND suspended=1) OR (?='live' AND suspended=0 AND live IS NOT NULL) OR (?='draft' AND suspended=0 AND live IS NULL))
      ORDER BY slug LIMIT 51`,after,q,q,q,write?1:0,q,status,status,status,status).all();
   const counts=await stmt(e,'SELECT count(*) AS stores, count(CASE WHEN suspended=0 AND live IS NOT NULL THEN 1 END) AS published, count(CASE WHEN suspended=1 THEN 1 END) AS suspended FROM shops WHERE '+activeShopClause).first();
   return J({role,ownerEmail:full?owner:undefined,stats:counts,shops:x.results.slice(0,50),next:x.results.length>50?x.results[49].slug:null});
 }
 if(p==='/api/admin'&&write&&r.method==='POST'){
   const b=await data(r,2048),target=clean(b.id,50);if(!keyRE.test(target)||typeof b.suspended!=='boolean')fail('حالة المتجر غير صالحة.');
   const flag=b.suspended?1:0;const [x]=await e.DB.batch([
      stmt(e,'UPDATE shops SET suspended=?,updated=? WHERE id=? AND '+activeShopClause,flag,now,target),
      stmt(e,'INSERT INTO audit(shop_id,suspended,at) SELECT id,?,? FROM shops WHERE id=? AND '+activeShopClause,flag,now,target),
      stmt(e,'INSERT INTO platform_events(actor,operation,target,at) SELECT ?,?,slug,? FROM shops WHERE id=? AND '+activeShopClause,s.email,flag?'store_suspend':'store_resume',now,target)]);
   if(!x.meta.changes)fail('المتجر غير موجود.',404);return J({ok:true});
 }
 if(p==='/api/admin/shop/handoff'&&r.method==='POST'){
   if(role!=='owner')fail('تسليم المتجر متاح لمالك المنصة فقط.',403);
   const b=await data(r,2048),id=clean(b.id,50),target=emailOf(b.email);
   if(!keyRE.test(id)||id.length<3)fail('المتجر غير موجود.',404);
   if(target===owner)fail('استخدم بريد التاجر، وليس بريد مالك المنصة.');
   const current=await stmt(e,'SELECT id,slug,owner FROM shops WHERE id=? AND '+activeShopClause,id).first();
   if(!current)fail('المتجر غير موجود أو في السلة.',404);
   if(!managedOwner(current.owner))fail('هذا المتجر مرتبط ببريد تاجر بالفعل.',409);
   if(await binCheck(e,'account',target)||await stmt(e,'SELECT 1 AS used FROM shops WHERE owner=?',target).first())fail('هذا البريد مرتبط بمتجر أو حساب في السلة.',409);
   if(await effectiveRole(e,target)!=='merchant')fail('استخدم بريد تاجر لا يملك صلاحية إدارية.');
   const [updated]=await e.DB.batch([
     stmt(e,`UPDATE shops SET owner=?,updated=? WHERE id=? AND owner=? AND ${activeShopClause}
       AND NOT EXISTS(SELECT 1 FROM shops WHERE owner=?)
       AND NOT EXISTS(SELECT 1 FROM recycle_bin WHERE kind='account' AND subject=?)
       AND NOT EXISTS(SELECT 1 FROM platform_staff WHERE email=?)`,target,now,id,current.owner,target,target,target),
     stmt(e,'INSERT INTO platform_events(actor,operation,target,at) SELECT ?,?,?,? WHERE changes()>0',s.email,'store_handoff',current.slug+' · '+target,now),
     stmt(e,"UPDATE recycle_bin SET owner_email=? WHERE shop_id=? AND kind='product' AND owner_email=? AND changes()>0",target,id,current.owner)
   ]);
   if(!updated.meta.changes)fail('تغيّر ارتباط المتجر أو البريد. حدّث الصفحة وحاول مجددًا.',409);
   return J({ok:true,owner:target,id});
 }
 if(p==='/api/admin/shop'&&write){
   if(r.method==='GET'){
     const id=clean(u.searchParams.get('id'),50);if(!keyRE.test(id))fail('المتجر غير موجود.',404);
     const x=await stmt(e,'SELECT id,owner,draft,live IS NOT NULL AS live,suspended FROM shops WHERE id=? AND '+activeShopClause,id).first();
     if(!x)fail('المتجر غير موجود.',404);
     return J({id:x.id,owner:managedOwner(x.owner)?null:x.owner,managed:managedOwner(x.owner),itemLimit:itemLimit(x.owner,x.id),menu:JSON.parse(x.draft),live:!!x.live,suspended:!!x.suspended});
   }
   if(r.method==='POST'){
     const b=await data(r),id=clean(b.id,50);
     if(id){
       if(!keyRE.test(id))fail('المتجر غير موجود.',404);
       const x=await stmt(e,'SELECT owner FROM shops WHERE id=?',id).first();if(!x)fail('المتجر غير موجود.',404);
       return J(await saveShop(e,x.owner,b,now,s.email,id));
     }
     if(b.action!=='save')fail('احفظ المتجر الجديد كمسودة أولًا.');
     if(b.managed===true){
       if(role!=='owner')fail('إنشاء متجر قابل للتسليم متاح لمالك المنصة فقط.',403);
       const key=crypto.randomUUID();
       return J(await saveShop(e,'managed:'+key,b,now,s.email,'',true,'managed-'+key),201);
     }
     const target=emailOf(b.owner);
     if(await stmt(e,'SELECT id FROM shops WHERE owner=?',target).first())fail('لصاحب البريد متجر بالفعل.',409);
     return J(await saveShop(e,target,b,now,s.email,'',true),201);
   }
 }
 if(p==='/api/admin/staff'&&full){
   if(r.method==='GET'){
      const x=await stmt(e,`SELECT s.email,CASE WHEN f.email IS NOT NULL THEN 'full' ELSE s.role END AS role,s.updated FROM platform_staff s LEFT JOIN platform_full f ON f.email=s.email WHERE NOT EXISTS(SELECT 1 FROM recycle_bin b WHERE b.kind='staff' AND b.subject=s.email) ORDER BY s.email LIMIT 101`).all();
      return J({owner,staff:x.results});
   }
   if(r.method==='POST'){
      const b=await data(r,2048),target=emailOf(b.email);
      if(target===owner)fail('صلاحيات مالك المنصة ثابتة ولا تتغيّر من هذه اللوحة.');
      if(!['full','operator','reader','remove'].includes(b.role))fail('اختر صلاحية صحيحة.');
      const existing=await stmt(e,'SELECT role FROM platform_staff WHERE email=?',target).first();
      if(await binCheck(e,'staff',target))fail('صلاحية هذا البريد في سلة المحذوفات. استرجعها قبل تعديلها.',409);
      if(b.role==='remove'&&!existing)fail('هذا البريد ليس ضمن فريق الإدارة.',404);
      if(b.role!=='remove'&&!existing&&(await stmt(e,'SELECT count(*) AS n FROM platform_staff').first()).n>=100)fail('بلغت الحد الأقصى لأعضاء فريق الإدارة.',409);
      if(b.role==='remove'){
        await e.DB.batch([addBin(e,{kind:'staff',subject:target,account:target,label:target,actor:s.email,now}),eventAfter(e,s.email,'staff_remove',target,now)]);
      }else{
        const command=stmt(e,'INSERT INTO platform_staff(email,role,added_by,updated) VALUES(?,?,?,?) ON CONFLICT(email) DO UPDATE SET role=excluded.role,added_by=excluded.added_by,updated=excluded.updated',target,b.role==='full'?'operator':b.role,s.email,now);
        const privilege=b.role==='full'?stmt(e,'INSERT OR IGNORE INTO platform_full(email) VALUES(?)',target):stmt(e,'DELETE FROM platform_full WHERE email=?',target);
        await e.DB.batch([command,privilege,stmt(e,'INSERT INTO platform_events(actor,operation,target,at) VALUES(?,?,?,?)',s.email,'staff_'+b.role,target,now)]);
      }
      return J({ok:true});
   }
 }
 if(p==='/api/admin/audit'&&full&&r.method==='GET'){
   const cursor=Number(u.searchParams.get('before')||Number.MAX_SAFE_INTEGER);
   if(!Number.isSafeInteger(cursor)||cursor<1)fail('الصفحة غير صالحة.');
   const x=await stmt(e,'SELECT id,actor,operation,target,at FROM platform_events WHERE id<? ORDER BY id DESC LIMIT 51',cursor).all();
   return J({events:x.results.slice(0,50),next:x.results.length>50?x.results[49].id:null});
 }
 if(p==='/api/admin/accounts'&&full&&r.method==='GET'){
   const q=clean(u.searchParams.get('q'),100).toLowerCase(),after=clean(u.searchParams.get('after'),254);
   const x=await stmt(e,`SELECT a.email,a.first_seen,a.last_seen,s.slug
      FROM verified_accounts a LEFT JOIN shops s ON s.owner=a.email
      WHERE a.email>? AND NOT EXISTS(SELECT 1 FROM recycle_bin b WHERE b.kind='account' AND b.subject=a.email) AND (?='' OR instr(a.email,?)>0) ORDER BY a.email LIMIT 51`,after,q,q).all();
   return J({accounts:x.results.slice(0,50),next:x.results.length>50?x.results[49].email:null});
 }
 fail('غير مسموح.',403);
}
async function saveShop(e, account, b, now, actor='', expectedId='', createOnly=false,newId=''){
   const mode=b.action;
   if(!['save','publish','unpublish'].includes(mode))fail('الأمر غير معروف.');
   if(await binCheck(e,'account',account))fail('استرجع الحساب أولًا من السلة.',409);
   const current=await stmt(e,'SELECT id,slug,live IS NOT NULL AS live,suspended FROM shops WHERE owner=?',account).first();
   if(current&&await binCheck(e,'store',current.id))fail('استرجع المتجر أولًا من السلة.',409);
   if(expectedId&&current?.id!==expectedId)fail('المتجر غير موجود.',404);
   if(createOnly&&current)fail('لصاحب البريد متجر بالفعل.',409);
   if(current?.suspended&&!actor)fail('المتجر موقوف. تواصل مع إدارة المنصة.',403);
   const limit=itemLimit(account,current?.id||newId),m=sanitize(b.menu??{},limit);
   if(mode==='publish'&&(!m.wa||!m.items.some(i=>!i.hidden)))fail('قبل النشر، أضف رقم واتساب وصنفًا واحدًا ظاهرًا.');
   if(current?.live&&current.slug!==m.slug)fail('ألغِ النشر أولًا إذا تحتاج تغيير رابط قائمة الطعام.');
   const used=await stmt(e,'SELECT id FROM shops WHERE slug=?',m.slug).first();
   if(used?.id&&used.id!==current?.id)fail('هذا الرابط مستخدم. اختر اسم رابط آخر.',409);
   const serialized=JSON.stringify(m);if(enc.encode(serialized).length>1000000)fail('الصور كبيرة. خفّف حجم بعض الصور.');
   const id=current?.id||newId||crypto.randomUUID();
   if(current&&await stmt(e,`SELECT 1 AS found FROM recycle_bin b WHERE b.kind='product' AND b.shop_id=? AND EXISTS(SELECT 1 FROM json_each(?,'$.items') j WHERE json_extract(j.value,'$.id')=json_extract(b.data,'$.id')) LIMIT 1`,id,serialized).first())fail('توجد أصناف حُذفت في نسخة أخرى. استرجعها من السلة قبل الحفظ.',409);
   try{
     const insert='INSERT INTO shops(id,owner,slug,draft,live,updated) VALUES(?,?,?,?,?,?)',args=[id,account,m.slug,serialized,mode==='publish'?serialized:null,now];
     const command=createOnly?stmt(e,insert,...args):stmt(e,insert+' ON CONFLICT(owner) DO UPDATE SET slug=excluded.slug,draft=excluded.draft,live=CASE WHEN ?=1 THEN excluded.live WHEN ?=1 THEN NULL ELSE shops.live END,updated=excluded.updated WHERE shops.id=? AND (shops.suspended=0 OR ?=1) AND '+activeShopClause,...args,mode==='publish'?1:0,mode==='unpublish'?1:0,id,actor?1:0);
     const jobs=current?[captureProducts(e,account,id,serialized,actor||account,now,!!actor),command]:[command];
     if(actor)jobs.push(stmt(e,'INSERT INTO platform_events(actor,operation,target,at) SELECT ?,?,?,? WHERE changes()>0',actor,createOnly?'store_create':'store_'+mode,m.slug,now));
     const result=(await e.DB.batch(jobs))[current?1:0];
     if(!result.meta.changes&&!actor)fail('المتجر موقوف. تواصل مع إدارة المنصة.',403);
     if(!result.meta.changes)fail('تغيّر المتجر. أعد فتحه ثم احفظ.',409);
   }catch(err){if(String(err).includes('UNIQUE'))fail('الرابط أو حساب المتجر مستخدم بالفعل.',409);throw err;}
   const state=await stmt(e,'SELECT live IS NOT NULL AS live,suspended FROM shops WHERE owner=?',account).first();
   return {id,menu:m,live:!!state?.live,suspended:!!state?.suspended,itemLimit:limit};
}
// Standalone menus must not render platform navigation, even before scripts load.
const STORE_PAGE=PAGE.replace('<body>','<body class="store-page">')
 .replace(/<!-- platform-(nav|footer) -->[\s\S]*?<!-- \/platform-\1 -->/g,'')
 .replace('<meta name="theme-color" content="#151d44">','<meta name="theme-color" content="#ffffff">')
 .replace('<title>منيو الذات | قائمة طعام مطعمك على الجوال</title>','<title>قائمة الطعام</title>')
 .replace('<link rel="icon" type="image/png" href="/brand/menu.png">','');
export default {scheduled(event,e,ctx){ctx.waitUntil(saddahApply(e));const at=event.scheduledTime;if(at&&new Date(at).getUTCMinutes()===0&&new Date(at).getUTCHours()===2)ctx.waitUntil(cleanupPickupReplies(e,at));},async fetch(r,e,ctx){const u=new URL(r.url);
 try{if(!e.DB&&e.STORE)e={...e,DB:bindStorage(e)};if(u.pathname.startsWith('/api/')){if(!['GET','POST'].includes(r.method))fail('الطريقة غير متاحة.',405);return await api(r,e,ctx,u)}
 if(r.method!=='GET'&&r.method!=='HEAD')return new Response(null,{status:405});
 if(u.pathname==='/brand/menu.png'||u.pathname==='/brand/cairo.woff2'){
  const logo=u.pathname.endsWith('.png'),b=logo?e.BRAND_LOGO:e.BRAND_FONT;
  if(!b)return new Response(null,{status:404});
  return new Response(r.method==='HEAD'?null:b,{headers:{'content-type':logo?'image/png':'font/woff2','cache-control':'public,max-age=86400','x-content-type-options':'nosniff'}});
 }
 if(u.pathname==='/robots.txt')return new Response('User-agent: *\nDisallow: /studio\nDisallow: /admin\nDisallow: /api/\n',{headers:{'content-type':'text/plain'}});
 const responseView=/^\/r\/[a-f0-9]{40}\/?$/.test(u.pathname);
 const privateView=/^\/preview\/[a-z0-9-]{3,50}\/?$/.test(u.pathname);
 if(responseView||privateView||u.pathname==='/'||u.pathname==='/studio'||u.pathname==='/admin'||/^\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/.test(u.pathname))return new Response(r.method==='HEAD'?null:(responseView||privateView||!['/','/studio','/admin'].includes(u.pathname)?STORE_PAGE:PAGE),{headers:{'content-type':'text/html;charset=utf-8','cache-control':responseView?'no-store':'no-cache','x-content-type-options':'nosniff','referrer-policy':'no-referrer',...(responseView||privateView?{'x-robots-tag':'noindex, nofollow'}:{}),'content-security-policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}});
 return new Response('Not found',{status:404});
 }catch(err){return J({error:err?.status?err.error:'صار خطأ مؤقت. حاول مرة ثانية.'},err?.status??500)} }};
