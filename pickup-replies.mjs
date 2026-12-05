const replyTokenRE=/^[a-f0-9]{40}$/;
const replyHidden='هذا الرابط غير متاح.';
const replyExpired='انتهت صلاحية رابط الطلب.';
const replyProjection='ref,snapshot,expires,status';
async function pickupStore(e,email,role,requested){
 const id=clean(requested,50),filter=id?'id=?':'owner=?';
 if(id&&(!keyRE.test(id)||!hasStoreAccess(role)))fail('غير مسموح.',403);
 const row=await stmt(e,'SELECT id, live, suspended FROM shops WHERE '+filter+' AND '+activeShopClause,id||email).first();
 if(!row)fail('احفظ المتجر قبل تجهيز رابط الطلب.',404);
 return row;
}
async function merchantPickupReplies(r,e,u,s,role,now){
 const b=r.method==='POST'?await data(r,14000):{id:u.searchParams.get('id')};
 const shop=await pickupStore(e,s.email,role,b.id);
 if(r.method==='GET'){
  const x=await stmt(e,"SELECT ref,status,created,expires,replied FROM pickup_replies WHERE shop_id=? AND created>? ORDER BY created DESC,ref DESC LIMIT 15",shop.id,now-7*86400).all();
  return J({orders:x.results.map(x=>({...x,status:x.status==='pending'&&x.expires<=now?'expired':x.status}))});
 }
 if(shop.suspended||!shop.live)fail('انشر قائمة المتجر وأعد تفعيلها أولًا حتى تجهّز رابط الطلب.',409);
 if(!Array.isArray(b.items)||b.items.length<1||b.items.length>60)fail('أضف صنفًا واحدًا على الأقل.');
 const menu=JSON.parse(shop.live),products=new Map(menu.items.filter(i=>!i.hidden&&i.qty!==0).map(i=>[i.id,i])),seen=new Set();
 const items=b.items.map(x=>{
  const p=products.get(x?.id);
  if(!p||seen.has(p.id)||!Number.isSafeInteger(x.qty)||x.qty<1||x.qty>Math.min(p.qty??99,99))fail('راجع الأصناف والكميات المتاحة في القائمة المنشورة.');
  seen.add(p.id);return {name:p.name,price:p.price,qty:x.qty};
 });
 const pick=b.pickupAt??null;
 if(pick!==null&&(!Number.isInteger(pick)||pick<now||pick>now+7*86400))fail('حدد موعد استلام قادم خلال سبعة أيام.');
 const token=random(20),ref='MN-'+random(5).toUpperCase(),hash=await digest(token),expires=Math.min(now+86400,pick??Infinity);
 if(expires<=now)fail('موعد الاستلام انتهى.');
 const total=items.reduce((n,i)=>n+i.price*i.qty,0),snapshot=JSON.stringify({store:menu.name,items,total,pickupAt:pick});
 const [inserted]=await e.DB.batch([
  stmt(e,`INSERT INTO pickup_replies(token_hash,shop_id,ref,snapshot,created,expires,status)
  SELECT ?,id,?,?,?,?,'pending' FROM shops WHERE id=? AND live=? AND suspended=0 AND ${activeShopClause}
    AND (SELECT count(*) FROM pickup_replies WHERE shop_id=? AND created>?)<50`,hash,ref,snapshot,now,expires,shop.id,shop.live,shop.id,now-3600),
  stmt(e,'DELETE FROM pickup_replies WHERE created<=?',now-7*86400)
 ]);
 if(!inserted.meta.changes)fail('تغيّرت القائمة أو بلغ المتجر حد الروابط لهذه الساعة. حاول لاحقًا.',409);
 return J({token,ref,expires,total},201);
}
async function publicPickupReply(r,e,token,now){
 if(!replyTokenRE.test(token))fail(replyHidden,404);
 const hash=await digest(token);
 const active="shop_id IN (SELECT id FROM shops WHERE live IS NOT NULL AND suspended=0 AND "+activeShopClause+")";
 const read=()=>stmt(e,'SELECT '+replyProjection+' FROM pickup_replies WHERE token_hash=? AND '+active,hash).first();
 const row=await read();
 if(!row)fail(replyHidden,404);
 if(row.expires<=now)fail(replyExpired,410);
 if(r.method==='GET')return J({ref:row.ref,expires:row.expires,status:row.status,...JSON.parse(row.snapshot)});
 const b=await data(r,512),choice=b.action;
 if(!['confirmed','cancelled'].includes(choice))fail('اختر التأكيد أو الإلغاء.');
 if(row.status!==choice){
  if(row.status!=='pending')fail('سُجّل الرد سابقًا ولا يمكن تغييره من هذا الرابط.',409);
  const q=await stmt(e,"UPDATE pickup_replies SET status=?,replied=? WHERE token_hash=? AND status='pending' AND expires>? AND "+active,choice,now,hash,now).run();
  if(!q.meta.changes){const current=await read();if(current?.status!==choice)fail('تم الرد سابقًا أو لم يعد الرابط متاحًا.',409);}
 }
 return J({ref:row.ref,status:choice});
}
async function cleanupPickupReplies(e,at=Date.now()){
 if(!e.DB&&e.STORE)e={...e,DB:bindStorage(e)};
 if(e.DB)await stmt(e,'DELETE FROM pickup_replies WHERE created<=?',Math.floor(at/1000)-7*86400).run();
}
