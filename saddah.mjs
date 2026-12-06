// A narrow, owner-authenticated inbox. Store sources are never fetched by the Worker.
const saddahKey=/^[a-f0-9]{30}$/;
const saddahRetention=7*24*60*60;
function saddahSource(input){
 if(typeof input!=='string')return '';
 const raw=input.trim();
 if(!raw||raw.length>2048||!/^https:\/\//i.test(raw)||/[\s\u0000-\u001f]/.test(raw))return '';
 try{
  const u=new URL(raw);
  if(u.protocol!=='https:'||!u.hostname.includes('.')||u.username||u.password||u.port||/^[\d.]+$/.test(u.hostname)||/\.(local|internal|lan|test|invalid|localhost|onion)\.?$/i.test(u.hostname))return '';
  return u.href;
 }catch{return '';}
}
async function currentSaddahJob(kv){
 const active=await kv.get('active','json');
 return active&&saddahKey.test(active.id)?await kv.get('job:'+active.id,'json'):null;
}
const releaseSaddah=(e,id)=>stmt(e,'DELETE FROM saddah_intake_lock WHERE slot=1 AND job=?',id).run();
async function saddahInbox(r,e,role,now){
 if(role!=='owner')fail('خدمة سدّاح متاحة لمالك المنصة فقط.',403);
 const kv=e.SADDAH_QUEUE;if(!kv)fail('خدمة تجهيز المتاجر غير متاحة الآن.',503);
 const active=await currentSaddahJob(kv);
 if(r.method==='GET')return J({jobs:active?[active]:[]});
 const b=await data(r,5600);
 if(b.action==='refresh'){await saddahApply(e);const current=await currentSaddahJob(kv);return J({jobs:current?[current]:[]});}
 const source=saddahSource(b.source),menuSource=b.menuSource?saddahSource(b.menuSource):'';
 if(!source||(b.menuSource&&!menuSource))fail('أدخل رابطًا عامًا صحيحًا يبدأ بـ https://.');
 const retry=b.action==='retry',sameActive=active?.source===source&&active.menuSource===menuSource;
 if(sameActive&&(!retry||active.status==='pending'))return J({job:active,reused:true});
 const originalId=(await digest(source+'\n'+menuSource)).slice(0,30);
 if(!retry){
  const existing=await kv.get('job:'+originalId,'json');
  if(existing)return J({job:existing,reused:true});
 }
 if(active?.status==='pending')fail('عندك طلب قيد التجهيز. انتظر نتيجته قبل إرسال طلب آخر.',409);
 // A fresh request must never write to the previous draft or its recycle-bin entry.
 const id=retry?crypto.randomUUID().replaceAll('-','').slice(0,30):originalId;
 const key='job:'+id;
 const lock=await stmt(e,`INSERT INTO saddah_intake_lock(slot,job,at) VALUES(1,?,?)
  ON CONFLICT(slot) DO UPDATE SET job=excluded.job,at=excluded.at WHERE saddah_intake_lock.at<?`,id,now,now-saddahRetention*1000).run();
 if(!lock.meta.changes)fail('فيه طلب قيد التجهيز. حدّث الحالة وحاول بعد ما ينتهي.',409);
 const job={id,source,menuSource,at:now,status:'pending'};
 try{
  await kv.put(key,JSON.stringify(job),{expirationTtl:saddahRetention});
  await kv.put('active',JSON.stringify({id}),{expirationTtl:saddahRetention});
 }catch(err){
  await releaseSaddah(e,id);try{await kv.delete(key);}catch{}throw err;
 }
 return J({job},201);
}
async function saddahApply(e){
 const kv=e.SADDAH_QUEUE;if(!kv)return;
 if(!e.DB&&e.STORE)e={...e,DB:bindStorage(e)};
 if(!e.DB)return;
 const job=await currentSaddahJob(kv);
 if(!job||!saddahKey.test(job.id))return;
 const id=job.id,key='job:'+id,name='result:'+id;
 if(job.status!=='pending'){await releaseSaddah(e,id);return;}
 const result=await kv.get(name,'json');if(!result)return;
  const report=clean(result.report,460);
  if(result.status==='needs_info'){
   await kv.put(key,JSON.stringify({...job,status:'needs_info',report:report||'نحتاج اسم الفرع أو رابطًا أوضح.'}),{expirationTtl:saddahRetention});
   await releaseSaddah(e,id);await kv.delete(name);return;
  }
  if(result.status!=='prepared'||!result.menu)return;
  const storeId='managed-saddah-'+id,account='managed:saddah-'+id,slug='draft-'+id;
  let m;
  try{m=sanitize({...result.menu,slug,wa:'',logo:'',cover:'',items:Array.isArray(result.menu.items)?result.menu.items.map(i=>({...i,image:''})):[]},60);}
  catch(err){
   if(!err?.status)throw err;
   await kv.put(key,JSON.stringify({...job,status:'needs_info',report:'ما اكتملت بيانات المسودة بشكل صالح. راجع رابط الفرع أو القائمة.'}),{expirationTtl:saddahRetention});await releaseSaddah(e,id);await kv.delete(name);return;
  }
  await e.DB.batch([
   stmt(e,'INSERT OR IGNORE INTO shops(id,owner,slug,draft,live,updated) VALUES(?,?,?,?,NULL,?)',storeId,account,slug,JSON.stringify(m),Date.now()),
   eventAfter(e,ownerAddress(e),'store_saddah_draft',slug,Date.now())
  ]);
  const saved=await stmt(e,'SELECT id FROM shops WHERE id=?',storeId).first();
  if(!saved)return;
  await kv.put(key,JSON.stringify({...job,status:'draft',storeId,report}),{expirationTtl:saddahRetention});
  await releaseSaddah(e,id);await kv.delete(name);
}
