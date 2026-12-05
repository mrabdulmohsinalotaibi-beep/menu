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
async function saddahKeys(kv,prefix){return (await kv.list({prefix,limit:40})).keys;}
async function saddahInbox(r,e,role,now){
 if(role!=='owner')fail('خدمة سدّاح متاحة لمالك المنصة فقط.',403);
 const kv=e.SADDAH_QUEUE;if(!kv)fail('خدمة تجهيز المتاجر غير متاحة الآن.',503);
 if(r.method==='GET'){
  const keys=await saddahKeys(kv,'job:');
  const jobs=(await Promise.all(keys.map(x=>kv.get(x.name,'json')))).filter(Boolean);
  return J({jobs:jobs.sort((a,b)=>b.at-a.at)});
 }
 const b=await data(r,5600),source=saddahSource(b.source),menuSource=b.menuSource?saddahSource(b.menuSource):'';
 if(!source||(b.menuSource&&!menuSource))fail('أدخل رابطًا عامًا صحيحًا يبدأ بـ https://.');
 const id=(await digest(source+'\n'+menuSource)).slice(0,30);
 const key='job:'+id,existing=await kv.get(key,'json');
 if(existing)return J({job:existing,reused:true});
 if((await saddahKeys(kv,'job:')).length>=32)fail('وصل صندوق الطلبات إلى الحد المؤقت.',429);
 const job={id,source,menuSource,at:now,status:'pending'};
 await kv.put(key,JSON.stringify(job),{expirationTtl:saddahRetention});
 return J({job},201);
}
async function saddahApply(e){
 const kv=e.SADDAH_QUEUE;if(!kv)return;
 if(!e.DB&&e.STORE)e={...e,DB:bindStorage(e)};
 if(!e.DB)return;
 const keys=(await saddahKeys(kv,'result:')).slice(0,8);
 for(const {name} of keys){
  const id=name.slice(7);if(!saddahKey.test(id))continue;
  const key='job:'+id,job=await kv.get(key,'json');
  if(!job||job.id!==id||job.status!=='pending'){await kv.delete(name);continue;}
  const result=await kv.get(name,'json');if(!result)continue;
  const report=clean(result.report,460);
  if(result.status==='needs_info'){
   await kv.put(key,JSON.stringify({...job,status:'needs_info',report:report||'نحتاج اسم الفرع أو رابطًا أوضح.'}),{expirationTtl:saddahRetention});
   await kv.delete(name);continue;
  }
  if(result.status!=='prepared'||!result.menu)continue;
  const storeId='managed-saddah-'+id,account='managed:saddah-'+id,slug='draft-'+id;
  let m;
  try{m=sanitize({...result.menu,slug,wa:'',logo:'',cover:'',items:Array.isArray(result.menu.items)?result.menu.items.map(i=>({...i,image:''})):[]},60);}
  catch(err){
   if(!err?.status)throw err;
   await kv.put(key,JSON.stringify({...job,status:'needs_info',report:'ما اكتملت بيانات المسودة بشكل صالح. راجع رابط الفرع أو القائمة.'}),{expirationTtl:saddahRetention});await kv.delete(name);continue;
  }
  await e.DB.batch([
   stmt(e,'INSERT OR IGNORE INTO shops(id,owner,slug,draft,live,updated) VALUES(?,?,?,?,NULL,?)',storeId,account,slug,JSON.stringify(m),Date.now()),
   eventAfter(e,ownerAddress(e),'store_saddah_draft',slug,Date.now())
  ]);
  const saved=await stmt(e,'SELECT id FROM shops WHERE id=?',storeId).first();
  if(!saved)continue;
  await kv.put(key,JSON.stringify({...job,status:'draft',storeId,report}),{expirationTtl:saddahRetention});
  await kv.delete(name);
 }
}
