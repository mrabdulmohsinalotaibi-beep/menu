// Deletion hides records without removing them. Only product payloads are copied into the bin.
const elevated=role=>role==='owner'||role==='full';
const hasStoreAccess=role=>elevated(role)||role==='operator';
const binCheck=(e,kind,subject)=>stmt(e,'SELECT id FROM recycle_bin WHERE kind=? AND subject=?',kind,subject).first();
const activeShopClause="NOT EXISTS(SELECT 1 FROM recycle_bin b WHERE (b.kind='store' AND b.subject=shops.id) OR (b.kind='account' AND b.subject=shops.owner))";
async function effectiveRole(e,email){
 if(email===ownerAddress(e))return 'owner';
 const v=await stmt(e,`SELECT CASE WHEN f.email IS NOT NULL THEN 'full' ELSE s.role END AS role
   FROM platform_staff s LEFT JOIN platform_full f ON f.email=s.email
   WHERE s.email=? AND NOT EXISTS(SELECT 1 FROM recycle_bin b WHERE b.kind='staff' AND b.subject=s.email)`,email).first();
 return v?.role||'merchant';
}
const addBin=(e,{kind,subject,account,shop=null,label,actor,now})=>stmt(e,`INSERT OR IGNORE INTO recycle_bin(id,kind,subject,owner_email,shop_id,label,actor,at)
  VALUES(?,?,?,?,?,?,?,?)`,crypto.randomUUID(),kind,subject,account,shop,label,actor,now);
const eventAfter=(e,actor,operation,target,now)=>stmt(e,'INSERT INTO platform_events(actor,operation,target,at) SELECT ?,?,?,? WHERE changes()>0',actor,operation,target,now);
const protectedOwner=(e,email,role,kind)=>{if(email===ownerAddress(e)&&(kind==='staff'||kind==='account'||(kind==='store'&&role!=='owner')))fail('حساب المالك وصلاحياته محمية ولا يمكن تغييرها.',403)};
async function recycle(r,e,u,s,role,now){
 if(r.method==='GET'){
   const after=clean(u.searchParams.get('after'),125),all=u.searchParams.get('all')==='1',kind=clean(u.searchParams.get('kind'),15);
   if(all&&!hasStoreAccess(role))fail('غير مسموح.',403);
   const cursor=after.match(/^(\d+):([a-z0-9:-]{1,105})$/);
   if(after&&!cursor)fail('الصفحة غير صالحة.');
   const at=cursor?Number(cursor[1]):Number.MAX_SAFE_INTEGER,last=cursor?.[2]??'';
   if(!Number.isSafeInteger(at))fail('الصفحة غير صالحة.');
   const x=await stmt(e,`SELECT id,kind,shop_id,label,at,${all?'actor':'NULL AS actor'}
    FROM recycle_bin WHERE (at<? OR (at=? AND id<?)) AND (?='' OR kind=?)
    AND (owner_email=? AND kind IN ('store','product') OR ?=1 AND kind IN ('store','product') OR ?=1)
    ORDER BY at DESC,id DESC LIMIT 51`,at,at,last,kind,kind,s.email,all?1:0,all&&elevated(role)?1:0).all();
   return J({entries:x.results.slice(0,50),next:x.results.length>50?x.results[49].at+':'+x.results[49].id:null});
 }
 const d=await data(r,2048),action=d.action;
 if(action==='trash_store'){
   const id=clean(d.id,50);
   const row=id?await stmt(e,'SELECT id,owner,slug,json_extract(draft,\'$.name\') AS name FROM shops WHERE id=?',id).first():
     await stmt(e,'SELECT id,owner,slug,json_extract(draft,\'$.name\') AS name FROM shops WHERE owner=?',s.email).first();
   if(!row||row.owner!==s.email&&!hasStoreAccess(role))fail('المتجر غير موجود.',404);
   protectedOwner(e,row.owner,role,'store');
   const [x]=await e.DB.batch([addBin(e,{kind:'store',subject:row.id,account:row.owner,shop:row.id,label:row.name||row.slug,actor:s.email,now}),eventAfter(e,s.email,'trash_store',row.slug,now)]);
   return J({ok:true,changed:!!x.meta.changes});
 }
 if(action==='trash_account'){
   const target=d.email===undefined?s.email:emailOf(d.email);
   if(target!==s.email&&!elevated(role))fail('غير مسموح.',403);
   protectedOwner(e,target,role,'account');
   const exists=await stmt(e,'SELECT email FROM verified_accounts WHERE email=? UNION SELECT owner FROM shops WHERE owner=? UNION SELECT email FROM platform_staff WHERE email=? LIMIT 1',target,target,target).first();
   if(!exists&&target!==s.email)fail('الحساب غير موجود.',404);
   const eh=await sign(e.OTP_SECRET,'mail:'+target);
   await e.DB.batch([addBin(e,{kind:'account',subject:target,account:target,label:target,actor:s.email,now}),
      eventAfter(e,s.email,'trash_account',target,now),stmt(e,'DELETE FROM sessions WHERE email=?',target),stmt(e,'DELETE FROM otp WHERE email=?',eh)]);
   return J({ok:true},200,target===s.email?{'set-cookie':cookie('',0)}:{});
 }
 if(action!=='restore')fail('الإجراء غير معروف.');
 const id=clean(d.id,105);
 if(!/^[a-z0-9:-]{1,105}$/.test(id))fail('العنصر غير موجود.',404);
 const b=await stmt(e,'SELECT id,kind,subject,owner_email,shop_id,label FROM recycle_bin WHERE id=?',id).first();
 if(!b)fail('العنصر غير موجود.',404);
 if((b.kind==='account'||b.kind==='staff')?!elevated(role):(b.owner_email!==s.email&&!hasStoreAccess(role)))fail('غير مسموح.',403);
 protectedOwner(e,b.owner_email,role,b.kind);
 if(b.kind==='product'){
   const [changed]=await e.DB.batch([
    stmt(e,`UPDATE shops SET draft=json_insert(draft,'$.items[#]',json((SELECT data FROM recycle_bin WHERE id=?))), updated=?
    WHERE id=? AND ${activeShopClause} AND json_array_length(draft,'$.items')<CASE WHEN shops.owner GLOB 'managed:*' OR shops.id GLOB 'managed-*' THEN 60 ELSE 18 END AND EXISTS(SELECT 1 FROM recycle_bin WHERE id=?)
      AND length(CAST(draft AS BLOB))+(SELECT length(CAST(data AS BLOB)) FROM recycle_bin WHERE id=?)<999000
      AND NOT EXISTS(SELECT 1 FROM json_each(draft,'$.items') j WHERE json_extract(j.value,'$.id')=(SELECT json_extract(data,'$.id') FROM recycle_bin WHERE id=?))`,id,now,b.shop_id,id,id,id),
    stmt(e,'DELETE FROM recycle_bin WHERE id=? AND changes()>0',id),eventAfter(e,s.email,'restore_product',b.label,now)
   ]);
   if(!changed.meta.changes)fail('تعذّر إرجاع الصنف. تأكد أن الحساب والمتجر نشطان وأن هناك مكانًا للصنف في المسودة.',409);
   return J({ok:true,kind:b.kind});
 }
 const [changed]=await e.DB.batch([stmt(e,'DELETE FROM recycle_bin WHERE id=?',id),eventAfter(e,s.email,'restore_'+b.kind,b.label,now)]);
 if(!changed.meta.changes)fail('العنصر غير موجود.',404);
 return J({ok:true,kind:b.kind});
}
function captureProducts(e,account,id,serialized,actor,now,permitted){
 return stmt(e,`INSERT OR IGNORE INTO recycle_bin(id,kind,subject,owner_email,shop_id,label,data,actor,at)
  SELECT shops.id||':'||json_extract(j.value,'$.id'),'product',shops.id||':'||json_extract(j.value,'$.id'),shops.owner,shops.id,
   json_extract(j.value,'$.name'),j.value,?,? FROM shops,json_each(shops.draft,'$.items') j
  WHERE shops.owner=? AND shops.id=? AND ${activeShopClause} AND (shops.suspended=0 OR ?=1)
   AND NOT EXISTS(SELECT 1 FROM json_each(?,'$.items') x WHERE json_extract(x.value,'$.id')=json_extract(j.value,'$.id'))`,actor,now,account,id,permitted?1:0,serialized);
}
