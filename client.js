const el=x=>document.getElementById(x), make=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x};
const nf=new Intl.NumberFormat('ar-SA',{maximumFractionDigits:2}), money=x=>nf.format(x/100)+' ر.س';
const blank=()=>({name:'',slug:'',wa:'',summary:'',hours:'',theme:'meals',primary:'#392871',accent:'#fa93cb',logo:'',cover:'',items:[]});
let menu=blank(), live=false, editing=null, imageData='', verify=false, suspended=false, manage='', myShop='', storeTrashed=false, removed=[];
let maxItems=18;
const query=new URLSearchParams(location.search);
const standaloneId=location.pathname.match(/^\/preview\/([a-z0-9-]{3,50})\/?$/)?.[1]||'';
const requestedManage=standaloneId||query.get('manage')||'';
const adminEntry=location.pathname.replace(/\/$/,'')==='/admin';
function loginDestination(account,fromAdmin,editing,stayInStore){
 if(editing)return null;
 if(fromAdmin)return account.admin?'/admin':'/studio';
 return account.role==='owner'&&!stayInStore?'/admin':null;
}
const fields=['restaurant','slug','wa','summary','hours','theme','primary','accent'];
function show(name){document.querySelectorAll('.page').forEach(x=>x.classList.toggle('on',x.id===name))}
function setNotice(id,text,error=false){const x=el(id);x.textContent=text;x.classList.toggle('err',error)}
function num(v){return v.replace(/[٠-٩]/g,x=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(x)))}
async function api(path,payload){const r=await fetch('/api/'+path,payload===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});const d=await r.json();if(!r.ok){const e=Error(d.error||'تعذّر إكمال الطلب.');e.status=r.status;throw e}return d}
function btn(text,cb,kind='mini'){const b=make('button',text,kind);b.type='button';b.onclick=cb;return b}
function ink(color){const c=(color.match(/[a-f\d]{2}/gi)||['ff','ff','ff']).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722>.179?'#000':'#fff'}
function img(src,cl){const i=make('img',null,cl);i.src=src;i.alt='';i.decoding='async';return i}
function customerWhatsAppNumber(input){
 const n=input.replace(/[٠-٩۰-۹]/g,x=>String(('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(x))%10)).replace(/[\s().-]/g,'').replace(/^\+/,'').replace(/^00/,'').replace(/^05/,'9665').replace(/^5(?=\d{8}$)/,'9665');
 return /^9665\d{8}$/.test(n)?n:'';
}
function orderDecisionText({accepted,store,ref,pickupAt,total,reason}){
 const heading=accepted?'*تم قبول طلب الاستلام*':'*لم يتم قبول طلب الاستلام*';
 const intro='السلام عليكم، معك '+store+'.';
 if(!accepted)return [heading,intro,'نعتذر، ما قدرنا نقبل طلبك هذه المرة.',reason?'السبب: '+reason:''].filter(Boolean).join('\n');
 const slot=Number.isFinite(pickupAt)?new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Riyadh'}).format(pickupAt):'';
 return [heading,intro,'رقم التأكيد: '+ref,'الاستلام: من المطعم'+(slot?' · '+slot+' (بتوقيت السعودية)':''),'*الإجمالي: '+confirmationMoney(total)+'*'].join('\n');
}
function waDraft(phone,message){
 const url=new URL('https://wa.me/'+phone);url.searchParams.set('text',message);return url.href;
}
function pickupOrderText(store,rows,cart){
 const total=rows.reduce((sum,i)=>sum+i.price*cart.get(i.id),0);
 return 'السلام عليكم، هذا طلبي من '+store+':\n*طلب استلام من المطعم*\n\n'+rows.map(i=>nf.format(cart.get(i.id))+' × '+i.name+' = '+money(i.price*cart.get(i.id))).join('\n')+'\n\n*الإجمالي: '+money(total)+'*\nفضلاً أكدوا الطلب وأبلغوني بوقت الاستلام.';
}
function cartLimit(item){return Math.max(0,Math.min(99,item.qty??99));}
function cartTotals(items,cart){
 let count=0,total=0;
 for(const i of items){const q=cart.get(i.id)||0;count+=q;total+=q*i.price;}
 return {count,total};
}
// Anonymous cart: item IDs, quantities and prior prices only. Never store contact details.
const basketTtl=24*60*60*1000;
function restoreBasket(raw,items,now=Date.now()){
 const cart=new Map();let changed=false,d;
 try{d=JSON.parse(raw);}catch{return {cart,changed};}
 if(!d||d.rev!==1||!Number.isSafeInteger(d.at)||now-d.at>basketTtl||d.at>now||!Array.isArray(d.items)||d.items.length>60)return {cart,changed};
 const active=new Map(items.map(i=>[i.id,i]));
 for(const row of d.items){
  if(!Array.isArray(row)||row.length!==3||typeof row[0]!=='string'||!Number.isSafeInteger(row[1])||row[1]<1||!Number.isSafeInteger(row[2]))continue;
  const [id,q,price]=row,i=active.get(id);
  if(!i||cartLimit(i)===0){changed=true;continue;}
  const n=Math.min(q,cartLimit(i));changed=changed||n!==q||price!==i.price;
  cart.set(id,n);
 }
 return {cart,changed};
}
function loadStoreBasket(key,items){
 if(!key)return {cart:new Map(),changed:false};
 try{return restoreBasket(localStorage.getItem(key),items);}catch{return {cart:new Map(),changed:false};}
}
function saveStoreBasket(key,items,cart){
 if(!key)return;
 try{if(!cart.size)localStorage.removeItem(key);
 else localStorage.setItem(key,JSON.stringify({rev:1,at:Date.now(),items:items.filter(i=>cart.has(i.id)).map(i=>[i.id,cart.get(i.id),i.price])}));}catch{}
}
function draw(target,d,real=false,cart=new Map(),standalone=false,basketId=''){
 const customerView=standalone||real||target.id==='preview';
 const box=make('div',null,'visible-menu '+d.theme+(customerView?' independent-menu customer-menu':''));
 const categoryRows=[],choices=[];
 box.style.setProperty('--primary',d.primary);box.style.setProperty('--accent',d.accent);box.style.setProperty('--foreground',ink(d.primary));box.style.setProperty('--button',ink(d.accent));
 const h=make('header',null,'banner');if(d.cover)h.append(img(d.cover,'coverpic'));if(d.logo)h.append(img(d.logo,'menulogo'));h.append(make('span','الاستلام من المطعم فقط','pickup-pill'));h.append(make(standalone||real?'h1':'h2',d.name||'قائمة طعام مطعمك'));if(d.summary)h.append(make('p',d.summary));if(d.hours)h.append(make('p',d.hours));box.append(h);
 const grid=make('div',null,'menuitems'), visible=d.items.filter(i=>!i.hidden);if(!visible.length)grid.append(make('p','ما فيه أصناف ظاهرة الآن.'));
 const basketStorage=real&&/^[a-f0-9]{24}$/.test(basketId)?'athat-menu-basket:'+basketId:'';
 const previous=loadStoreBasket(basketStorage,visible);
 for(const [id,q] of previous.cart)cart.set(id,q);
 const basketChanged=make('p','تغيّرت أسعار أو كميات بعض الأصناف. راجع السلة قبل الإرسال.','basket-review');
 basketChanged.setAttribute('role','status');basketChanged.hidden=!previous.changed;
 if(previous.changed&&!cart.size)basketChanged.textContent='الأصناف التي كانت في السلة غير متاحة الآن.';
 const basketButtons=new Map(),lineButtons=new Map();
 const footer=make('div',null,'cartstrip'),detail=make('details',null,'basket');
 const summary=make('summary',null,'basket-summary'),label=make('strong','السلة'),total=make('strong',''),toggle=make('span','عرض السلة','basket-toggle');
 const lines=make('div',null,'basket-lines'),actions=make('div',null,'basket-checkout'),result=make('p',null,'basket-result');
 const liveCart=make('p',null,'basket-live');liveCart.setAttribute('role','status');
 lines.setAttribute('role','region');lines.setAttribute('aria-label','أصناف السلة');lines.tabIndex=0;
 result.setAttribute('role','status');result.hidden=true;
 const send=btn(real?'أرسل طلب الاستلام عبر واتساب':'عاين رسالة الطلب',()=>{
  const rows=visible.filter(i=>cart.get(i.id)>0);if(!rows.length)return;
  const msg=pickupOrderText(d.name,rows,cart);
  if(real&&/^9665\d{8}$/.test(d.wa))location.href=waDraft(d.wa,msg);
  else if(!real){result.textContent=msg;result.hidden=false;}
 },'btn');
 const guidance=make('p','زر واتساب يجهّز الرسالة فقط. أرسلها من التطبيق وانتظر تأكيد المطعم.','basket-guidance');guidance.hidden=!real;
 const unavailable=make('p','رقم واتساب المطعم غير متاح لاستقبال الطلبات.','basket-result');
 unavailable.hidden=!real||/^9665\d{8}$/.test(d.wa);
 send.hidden=!unavailable.hidden;
 actions.append(send,guidance,unavailable,result);summary.append(label,total,toggle);detail.append(summary,lines,actions);footer.append(detail);
 detail.addEventListener('toggle',()=>{toggle.textContent=detail.open?'إخفاء التفاصيل':'عرض السلة';});
 function changeItem(i,delta,source){
  const q=cart.get(i.id)||0,next=Math.min(cartLimit(i),Math.max(0,q+delta));
  if(next===q)return;
  if(next)cart.set(i.id,next);else cart.delete(i.id);
  saveStoreBasket(basketStorage,visible,cart);update();
  const button=lineButtons.get(i.id);
  if(source==='minus'||source==='plus'){
   const control=button?.[source];
   if(control&&!control.disabled)control.focus({preventScroll:true});
   else if(button?.minus)button.minus.focus({preventScroll:true});
   else if(footer.hidden)(basketButtons.get(i.id)||grid).focus({preventScroll:true});
   else summary.focus({preventScroll:true});
  }
 }
 function update(){
  const state=cartTotals(visible,cart);lineButtons.clear();
  lines.replaceChildren();
  for(const i of visible){
   const q=cart.get(i.id)||0,add=basketButtons.get(i.id);
   if(add){add.disabled=q>=cartLimit(i);add.textContent=q?'أضف للسلة · '+nf.format(q):'أضف للسلة';}
   if(!q)continue;
   const row=make('div',null,'basket-row'),info=make('div',null,'basket-item');
   info.append(make('strong',i.name),make('span',confirmationMoney(i.price*q),'basket-price'));
   const controls=make('div',null,'basket-qty'),minus=btn('−',()=>changeItem(i,-1,'minus'),'basket-qty-btn'),plus=btn('+',()=>changeItem(i,1,'plus'),'basket-qty-btn');
   minus.setAttribute('aria-label',(q===1?'احذف ':'قلّل كمية ')+i.name);plus.setAttribute('aria-label','زد كمية '+i.name);
   plus.disabled=q>=cartLimit(i);controls.append(minus,make('span',nf.format(q)),plus);row.append(info,controls);lines.append(row);lineButtons.set(i.id,{minus,plus});
  }
  footer.hidden=!state.count;if(!state.count)detail.open=false;
  label.textContent='السلة · '+nf.format(state.count);total.textContent=confirmationMoney(state.total);
  liveCart.textContent=state.count?'السلة: '+nf.format(state.count)+'، الإجمالي '+total.textContent:'السلة فارغة.';
  result.hidden=true;result.textContent='';
 }
 for(const cat of new Set(visible.map(i=>i.category||'قائمة الطعام'))){
 const title=make('h3',cat),list=make('div',null,'menucards'),cards=[];grid.append(title);
 categoryRows.push({cat,title,list,cards});
 for(const i of visible.filter(i=>(i.category||'قائمة الطعام')===cat)){
  const card=make('article',null,'dish'), body=make('div'), actions=make('div',null,'dish-actions');
  const withImage=i.image&&d.theme!=='compact';if(withImage)card.append(img(i.image));else card.classList.add('dish-text-only');body.className='dish-copy';body.append(make('h4',i.name));if(i.description)body.append(make('p',i.description));if(i.qty===0)body.append(make('p','نفد مؤقتًا'));card.append(body);
  const add=btn('أضف للسلة',()=>changeItem(i,1,'card'),'mini ctaDish');add.setAttribute('aria-label','أضف '+i.name+' للسلة');basketButtons.set(i.id,add);actions.append(make('span',money(i.price),'price'),add);card.append(actions);list.append(card);cards.push({item:i,card});
 }grid.append(list)}
 if(customerView&&visible.length){
  const nav=make('section',null,'independent-tools'),label=make('label','ابحث في القائمة'),search=make('input'),chips=make('div',null,'independent-chips'),none=make('p','ما لقينا أصناف تطابق بحثك.','quiet');
  const fold=x=>(x||'').normalize('NFKC').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/[\u064b-\u065f\u0670\u0640]/g,'').trim().toLowerCase();
  let chosen='';search.type='search';search.id='standalone-search';search.placeholder='مثال: صاج أو رمان';label.htmlFor=search.id;none.hidden=true;none.setAttribute('role','status');
  function apply(){const term=fold(search.value);let count=0;for(const g of categoryRows){let shown=0;for(const x of g.cards){const i=x.item;x.card.hidden=!( (!chosen||chosen===g.cat) && (!term||fold(i.name+' '+g.cat+' '+(i.description||'')).includes(term)));if(!x.card.hidden)shown++;}
   g.list.hidden=g.title.hidden=!shown;count+=shown;}none.hidden=!!count;for(const x of choices)x.b.setAttribute('aria-pressed',String(chosen===x.cat));}
  for(const cat of ['',...categoryRows.map(x=>x.cat)]){const b=btn(cat||'الكل',()=>{chosen=cat;apply();},'independent-chip');choices.push({cat,b});chips.append(b);}
  search.addEventListener('input',apply);nav.append(label,search,chips);box.append(nav);grid.append(none);apply();
 }
 box.append(basketChanged,grid,footer,liveCart);target.replaceChildren(box);update();
}
const examples={meals:{name:'مطعم لقمة',summary:'مثال لقائمة طعام مطعم وجبات',items:[['برغر كلاسيك',2400,'الوجبات'],['بطاطس مقرمشة',900,'الجوانب'],['ليمون بالنعناع',1200,'المشروبات']]},cafe:{name:'كوفي مزاج',summary:'مثال لقائمة طعام مقهى',primary:'#51295e',accent:'#ecd4f5',items:[['لاتيه',1600,'القهوة'],['كيك التمر',1900,'الحلى']]},compact:{name:'فطور الحي',summary:'مثال لقائمة سريعة من دون صور',primary:'#151d44',accent:'#d9c6fd',items:[['ساندويتش بيض',700,'الفطور'],['شاي أحمر',400,'المشروبات']]}};
function sample(k){const x=examples[k];draw(el('exampleMenu'),{...blank(),...x,theme:k,items:x.items.map(([name,price,category],i)=>({id:String(i),name,price,category,qty:null}))})}
const templateButtons=[...document.querySelectorAll('.sample[data-template]')];
for(const b of templateButtons)b.onclick=()=>{sample(b.dataset.template);for(const other of templateButtons)other.setAttribute('aria-pressed',String(other===b));};
function managedMenuUrl(id,previewMode=false){return (previewMode?'/preview/':'/studio?manage=')+encodeURIComponent(id)}
function copyValues(){for(const f of fields)el(f).value=menu[f==='restaurant'?'name':f];for(const n of ['logo','cover'])loadedStatus(n,menu[n]);}
function read(){for(const f of fields)menu[f==='restaurant'?'name':f]=el(f).value.trim();menu.wa=num(menu.wa);}
function preview(){draw(el('preview'),menu);}
let editorPane='info';
const editorTabs=[...document.querySelectorAll('[data-editor-tab]')], editorPanes=[...document.querySelectorAll('[data-editor-pane]')];
function selectEditorPane(p){
 if(!['info','items','preview','confirm'].includes(p))return;
 editorPane=p;
 for(const x of editorTabs)x.setAttribute('aria-pressed',String(x.dataset.editorTab===p));
 for(const x of editorPanes)x.hidden=x.dataset.editorPane!==p;
 if(p==='confirm'){refreshConfirmationProducts();refreshPickupHistory();}
}
editorTabs.forEach(x=>x.onclick=()=>selectEditorPane(x.dataset.editorTab));
const normalizeItem=s=>(s||'').normalize('NFKC').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/[\u064b-\u065f\u0670\u0640]/g,'').trim().toLowerCase();
function itemRows(){
 const list=el('itemList');list.replaceChildren();el('categories').replaceChildren(...[...new Set(menu.items.map(i=>i.category))].map(c=>{const x=make('option');x.value=c;return x;}));
 const term=normalizeItem(el('searchMenuItems').value),matching=menu.items.filter(i=>normalizeItem(i.name+' '+i.category).includes(term));
 el('itemMatchCount').textContent=term?nf.format(matching.length)+' من '+nf.format(menu.items.length)+' صنف':nf.format(menu.items.length)+' صنف';
 if(term&&!matching.length)list.append(make('p','ما لقينا صنف يطابق البحث.','quiet'));
 for(const item of matching){const row=make('div',null,'listdata'),buttons=make('div',null,'controls');
  row.append(make('strong',item.name+' · '+money(item.price)+(item.hidden?' · مخفي':'')));
  buttons.append(btn('عدّل',()=>{el('itemForm').hidden=false;photoJobs.delete('dishPhoto');editing=item.id;imageData=item.image;loadedStatus('dishPhoto',imageData);for(const [f,v] of Object.entries({product:item.name,price:item.price/100,category:item.category,qty:item.qty??'',desc:item.description}))el(f).value=v;el('dishPhoto').value='';el('addItem').textContent='احفظ تعديل الصنف';el('cancelEdit').hidden=false;el('product').focus()}),btn(item.hidden?'أظهر':'أخفِ',()=>{item.hidden=!item.hidden;changed('تغيّر ظهور الصنف في المسودة.');}),btn('احذف',()=>{removed.push(item);menu.items=menu.items.filter(x=>x.id!==item.id);if(editing===item.id)resetItem();changed('أزلت الصنف من المسودة. تقدر تتراجع الآن، وبعد الحفظ ستجده في السلة إذا كان محفوظًا من قبل.')}));row.append(buttons);list.append(row)}
 el('itemTitle').textContent=menu.items.length?'أضف صنفًا':'أضف أول صنف';el('itemsJump').textContent='الأصناف ('+nf.format(menu.items.length)+')';
 const undo=el('pendingRemoved');undo.replaceChildren();
 for(const i of removed){const row=make('div',null,'listdata');row.append(make('p',i.name+' · أزيل من المسودة','quiet'),btn('تراجع',()=>{if(menu.items.length>=maxItems){setNotice('editorNotice','لا توجد مساحة لصنف إضافي.',true);return}removed=removed.filter(x=>x.id!==i.id);menu.items.push(i);changed('رجع الصنف إلى المسودة.')}));undo.append(row)}
}
function changed(s){itemRows();preview();refreshConfirmationProducts();if(s)setNotice('editorNotice',s)}
function resetItem(){photoJobs.delete('dishPhoto');loadedStatus('dishPhoto','');editing=null;imageData='';const cat=el('category').value;el('itemForm').reset();el('category').value=cat;el('addItem').textContent='أضف الصنف';el('cancelEdit').hidden=false}
el('cancelEdit').onclick=()=>{resetItem();el('itemForm').hidden=true;el('openAddItem').focus();};
el('openAddItem').onclick=()=>{el('itemForm').hidden=false;el('product').focus();};
el('searchMenuItems').addEventListener('input',()=>itemRows());
el('shopFields').onsubmit=e=>e.preventDefault();
for(const f of fields){el(f).addEventListener('input',()=>{read();preview()})}
const photoJobs=new Map(), photoLabels={logo:'الشعار',cover:'الغلاف',dishPhoto:'صورة الصنف'};
function photoStatus(name,message,error=false){setNotice(name+'Status',message,error)}
function loadedStatus(name,value){photoStatus(name,value?'الصورة الحالية محفوظة.':'لم تُضف صورة.')}
function shrink(file){return new Promise((resolve,reject)=>{
 if(!file||!file.size||file.size>12*1024*1024)return reject(Error('اختر صورة أصغر من ١٢ ميغابايت.'));
 if(/svg/i.test(file.type)||/\.svgz?$/i.test(file.name)||(!/^image\//i.test(file.type)&&!(!file.type||file.type==='application/octet-stream')))return reject(Error('اختر صورة JPEG أو PNG أو WebP.'));
 const reader=new FileReader(),i=new Image();
 const unreadable=()=>reject(Error('تعذّر قراءة الصورة. جرّب نسخة JPEG أو PNG.'));
 reader.onerror=unreadable;reader.onabort=unreadable;i.onerror=unreadable;
 reader.onload=()=>{if(typeof reader.result!=='string'||!reader.result.startsWith('data:'))return unreadable();i.src=reader.result;};
 i.onload=()=>{try{
  const w=i.naturalWidth,h=i.naturalHeight;
  if(!w||!h)return unreadable();
  const c=make('canvas'),draw=c.getContext('2d');
  for(const size of [600,480,360,256,160]){
   const ratio=Math.min(1,size/Math.max(w,h));c.width=Math.max(1,Math.round(w*ratio));c.height=Math.max(1,Math.round(h*ratio));
   draw.drawImage(i,0,0,c.width,c.height);
   for(const [type,quality] of [['image/webp',.76],['image/webp',.5],['image/png'],['image/jpeg',.62],['image/jpeg',.42]]){
    const out=c.toDataURL(type,quality);
    if(out.length<=58000&&/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(out))return resolve(out);
   }
  }
  reject(Error('تعذّر ضغط الصورة. جرّب نسخة أصغر.'));
 }catch{unreadable()}};
 reader.readAsDataURL(file);
})}
for(const name of Object.keys(photoLabels)){const f=el(name);f.onchange=async()=>{
 const file=f.files[0];if(!file)return;
 const job={};photoJobs.set(name,job);photoStatus(name,'جاري تجهيز '+photoLabels[name]+'…');
 try{const data=await shrink(file);if(photoJobs.get(name)!==job)return;
  if(name==='dishPhoto'){imageData=data;photoStatus(name,'الصورة جاهزة. اضغط إضافة الصنف أو احفظ تعديله.')}
  else{menu[name]=data;photoStatus(name,'ظهرت الصورة في المعاينة. احفظ المسودة لتثبيتها.');changed();}
 }catch(e){if(photoJobs.get(name)===job){f.value='';photoStatus(name,e.message,true)}}
 finally{if(photoJobs.get(name)===job)photoJobs.delete(name);}
};}
for(const [button,name] of [['removeLogo','logo'],['removeCover','cover'],['removeDish','dishPhoto']])el(button).onclick=()=>{
 photoJobs.delete(name);el(name).value='';
 if(name==='dishPhoto')imageData='';else{menu[name]='';preview();}
 photoStatus(name,'أزيلت الصورة.');
};
el('autoColors').onclick=()=>{if(!menu.logo){setNotice('editorNotice','ارفع الشعار أولًا.',true);return;}const i=new Image();i.onload=()=>{const c=make('canvas');c.width=32;c.height=32;const x=c.getContext('2d');x.drawImage(i,0,0,32,32);const p=x.getImageData(0,0,32,32).data,bins=new Map();for(let j=0;j<p.length;j+=4){const [r,g,b,a]=p.slice(j,j+4);if(a<170||Math.max(r,g,b)-Math.min(r,g,b)<30)continue;const k=[r,g,b].map(v=>Math.floor(v/42)).join(',');let d=bins.get(k);if(!d)bins.set(k,d=[0,0,0,0]);d[0]++;d[1]+=r;d[2]+=g;d[3]+=b;}const colors=[...bins.values()].sort((a,b)=>b[0]-a[0]).map(([n,...p])=>p.map(v=>Math.round(v/n)));if(!colors.length){setNotice('editorNotice','الشعار محايد؛ اختر الألوان يدويًا.',true);return}const first=colors[0], second=colors.find(a=>a.reduce((s,v,i)=>s+(v-first[i])**2,0)>14000)??first.map(v=>Math.round(v+(255-v)*.6));const hex=a=>'#'+a.map(v=>v.toString(16).padStart(2,'0')).join('');el('primary').value=hex(first);el('accent').value=hex(second);read();preview();setNotice('editorNotice','اقترحت لونين من الشعار. تقدر تعدّلهم.');};i.src=menu.logo;};
el('itemForm').onsubmit=e=>{e.preventDefault();if(photoJobs.has('dishPhoto'))return photoStatus('dishPhoto','انتظر حتى يجهز الصنف صورته.');const name=el('product').value.trim(),price=Math.round(Number(el('price').value)*100),qty=el('qty').value===''?null:Number(el('qty').value);if(!name||!el('price').value||!Number.isSafeInteger(price)||price<0||price>999900)return setNotice('editorNotice','اكتب اسم الصنف وسعره.',true);if(!editing&&menu.items.length>=maxItems)return setNotice('editorNotice','الحد الآن '+nf.format(maxItems)+' صنف.',true);
 const previous=menu.items.find(x=>x.id===editing), item={id:editing||crypto.randomUUID(),name,price,qty,category:el('category').value.trim()||'قائمة الطعام',description:el('desc').value.trim(),image:imageData,hidden:!!previous?.hidden};if(previous)Object.assign(previous,item);else menu.items.push(item);resetItem();changed('الصنف في المعاينة. احفظ المسودة أو انشرها لتثبيت التغيير.');el('product').focus();
};
function share(){el('editorState').textContent=live?(suspended?'القائمة موقوفة':'القائمة منشورة'):'القائمة مسودة';const a=el('publicLink');el('share').hidden=!live||suspended;el('unpublish').hidden=!live||suspended;if(!live)return;const url=new URL('/'+menu.slug,location.origin).href;a.href=url;a.textContent=url;const qr=el('qr');qr.replaceChildren();if(typeof qrcode==='function'){try{const q=qrcode(0,'M');q.addData(url);q.make();const n=q.getModuleCount(),ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg');s.setAttribute('viewBox','-4 -4 '+(n+8)+' '+(n+8));s.setAttribute('aria-label','رمز QR لرابط قائمة الطعام');s.setAttribute('role','img');const p=document.createElementNS(ns,'path');let d='';for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))d+='M'+x+' '+y+'h1v1h-1z';p.setAttribute('d',d);s.append(p);qr.append(s)}catch{}}}
el('copyLink').onclick=async()=>{try{await navigator.clipboard.writeText(el('publicLink').href);setNotice('editorNotice','نسخت رابط قائمة الطعام.')}catch{setNotice('editorNotice','اضغط الرابط مطولًا لنسخه.')}};
const confirmedLines=new Map();
let confirmationFile=null,confirmationUrl='',confirmationVersion=0,confirmationBusy=false,decision=null;
let replyLink=null,replyLinkBusy=false;
function invalidateConfirmation(){
 confirmationVersion++;confirmationFile=null;decision=null;replyLink=null;renderPickupLink();updateDecisionReply();if(confirmationUrl){URL.revokeObjectURL(confirmationUrl);confirmationUrl='';}
 el('confirmDownload').hidden=true;el('confirmDownload').removeAttribute('href');el('confirmShare').hidden=true;
}
function contactPdfMessage(s,error=false){setNotice('confirmStatus',s,error)}
function updateDecisionReply(){
 const link=el('confirmReply'),phone=customerWhatsAppNumber(el('confirmPhone').value);
 link.hidden=!decision;
 if(decision&&phone)link.href=waDraft(phone,orderDecisionText(decision));
 else link.removeAttribute('href');
}
function decisionPhone(){
 const field=el('confirmPhone'),phone=customerWhatsAppNumber(field.value);
 if(!phone)field.focus();
 return phone;
}
el('confirmPhone').addEventListener('input',()=>{updateDecisionReply();renderPickupLink();setNotice('rejectStatus','');});
el('confirmReply').onclick=e=>{
 if(!decision||!decisionPhone()){e.preventDefault();contactPdfMessage('أدخل رقم واتساب العميل السعودي لفتح رسالة القبول.',true);}
};
el('rejectReply').onclick=()=>{
 const phone=decisionPhone(),store=el('restaurant').value.trim();
 if(!phone)return setNotice('rejectStatus','أدخل رقم واتساب العميل السعودي لفتح رسالة الرفض.',true);
 if(!store)return setNotice('rejectStatus','اكتب اسم المطعم في بيانات المتجر أولًا.',true);
 invalidateConfirmation();contactPdfMessage('');
 location.href=waDraft(phone,orderDecisionText({accepted:false,store,reason:el('confirmReason').value.trim()}));
 setNotice('rejectStatus','الرسالة جاهزة في واتساب. راجعها واضغط إرسال بنفسك.');
};
function refreshConfirmationProducts(){
 const select=el('confirmProduct'),previous=select.value;
 const valid=menu.items.filter(i=>!i.hidden&&i.qty!==0);
 const placeholder=make('option',valid.length?'اختر صنفًا':'لا توجد أصناف متاحة');placeholder.value='';select.replaceChildren(placeholder);
 for(const i of valid){const o=make('option',i.name+' · '+confirmationMoney(i.price));o.value=i.id;select.append(o);}
 if(valid.some(i=>i.id===previous))select.value=previous;
 renderConfirmationLines();
}
function renderConfirmationLines(){
 const target=el('confirmLines');target.replaceChildren();let total=0;
 for(const [id,i] of confirmedLines){const row=make('div',null,'listdata');total+=i.price*i.qty;
  row.append(make('strong',nf.format(i.qty)+' × '+i.name+' · '+confirmationMoney(i.price*i.qty)),
   btn('إزالة',()=>{confirmedLines.delete(id);invalidateConfirmation();renderConfirmationLines();contactPdfMessage('تم حذف الصنف من هذا التأكيد.')}));target.append(row);
 }
 el('confirmTotal').textContent='الإجمالي: '+confirmationMoney(total);el('confirmApprove').disabled=!confirmedLines.size||confirmationBusy;el('newPickupReply').disabled=!confirmedLines.size||replyLinkBusy||!!replyLink;
}
el('confirmLineForm').onsubmit=e=>{e.preventDefault();const i=menu.items.find(i=>i.id===el('confirmProduct').value&&!i.hidden&&i.qty!==0),q=Number(el('confirmQty').value);
 if(!i||!Number.isSafeInteger(q)||q<1||q>99)return contactPdfMessage('اختر صنفًا وأدخل كمية بين ١ و٩٩.',true);
 const previous=confirmedLines.get(i.id),next=(previous?.qty||0)+q;
 if(next>99||(i.qty!==null&&next>i.qty))return contactPdfMessage('الكمية أكبر من المتاح لهذا الصنف.',true);
 confirmedLines.set(i.id,{name:i.name,price:i.price,qty:next});invalidateConfirmation();renderConfirmationLines();contactPdfMessage('أضيف الصنف إلى التأكيد.');};
for(const id of ['confirmBuyer','confirmPickupTime'])for(const event of ['input','change'])el(id).addEventListener(event,()=>{invalidateConfirmation();contactPdfMessage('');});
el('confirmForm').onsubmit=async e=>{
 e.preventDefault();if(confirmationBusy||!confirmedLines.size)return;
 const store=el('restaurant').value.trim();
 if(!store)return contactPdfMessage('اكتب اسم المطعم في بيانات المتجر أولًا.',true);
 const pickupInput=el('confirmPickupTime'),pickupAt=confirmationPickupTime(pickupInput.value);
 if(pickupInput.validity.badInput||(pickupInput.value&&pickupAt===null))return contactPdfMessage('راجع تاريخ ووقت الاستلام.',true);
 const items=Array.from(confirmedLines.values(),i=>({...i}));
 const ref='MN-'+crypto.randomUUID().slice(0,12).replace(/-/g,'').toUpperCase();
 invalidateConfirmation();const current=confirmationVersion;confirmationBusy=true;renderConfirmationLines();contactPdfMessage('جاري تجهيز ملف التأكيد…');
 try{
  const blob=await renderConfirmation({store,ref,at:Date.now(),items,pickupAt,buyer:el('confirmBuyer').value.trim()});
  if(current!==confirmationVersion)return;
  decision={accepted:true,store,ref,pickupAt,total:items.reduce((s,i)=>s+i.qty*i.price,0)};updateDecisionReply();
  confirmationFile=new File([blob],ref+'.pdf',{type:'application/pdf'});
  confirmationUrl=URL.createObjectURL(confirmationFile);
  const download=el('confirmDownload');download.href=confirmationUrl;download.download=confirmationFile.name;download.hidden=false;
  try{el('confirmShare').hidden=!(navigator.share&&navigator.canShare?.({files:[confirmationFile]}));}catch{el('confirmShare').hidden=true;}
  contactPdfMessage('رسالة القبول والملف جاهزان. افتح رسالة القبول في واتساب وأرفق الـPDF إذا رغبت.');
 }catch(err){if(current===confirmationVersion)contactPdfMessage(err.message||'تعذّر تجهيز PDF.',true);}
 finally{confirmationBusy=false;renderConfirmationLines();}
};
el('confirmShare').onclick=async()=>{
 if(!confirmationFile)return;
 try{await navigator.share({files:[confirmationFile]});contactPdfMessage('تأكد من الضغط على إرسال داخل محادثة العميل. الموقع لا يتحقق من وصول الرسالة.');}
 catch(e){if(e.name!=='AbortError')contactPdfMessage('تعذّرت المشاركة. نزّل الملف وأرفقه في واتساب.',true);}
};
const replyStatusName={pending:'بانتظار العميل',confirmed:'أكّده العميل',cancelled:'ألغاه العميل',expired:'انتهت صلاحية الرابط'};
function renderPickupLink(){
 el('pickupLinkBox').hidden=!replyLink;
 const link=el('sendPickupLink'),phone=customerWhatsAppNumber(el('confirmPhone').value);
 link.hidden=!replyLink||!phone;
 if(!replyLink){el('pickupLinkText').value='';link.removeAttribute('href');return;}
 el('pickupLinkText').value=replyLink.url;
 if(phone)link.href=waDraft(phone,'هذا طلب الاستلام رقم '+replyLink.ref+'. افتح الرابط لمراجعة الأصناف وتأكيد الطلب أو إلغائه:\n'+replyLink.url);
 else link.removeAttribute('href');
}
function pickupRepliesEndpoint(){return 'shop/pickup-replies'+(manage&&manage!=='new'?'?id='+encodeURIComponent(manage):'');}
function renderPickupHistory(orders){
 const root=el('pickupHistory');root.replaceChildren();
 for(const x of orders){
  const row=make('div',null,'listdata');row.append(make('bdi',x.ref),make('span',replyStatusName[x.status]||''));root.append(row);
 }
 if(!orders.length)root.append(make('p','ما فيه روابط طلبات حتى الآن.','quiet'));
}
async function refreshPickupHistory(){
 if(manage==='new'||!menu.name)return;
 try{const d=await api(pickupRepliesEndpoint());renderPickupHistory(d.orders);setNotice('pickupHistoryStatus','');}
 catch(e){setNotice('pickupHistoryStatus',e.message,true);}
}
el('refreshPickupHistory').onclick=refreshPickupHistory;
el('newPickupReply').onclick=async()=>{
 if(replyLinkBusy||replyLink||!confirmedLines.size)return;
 const date=el('confirmPickupTime'),when=confirmationPickupTime(date.value);
 if(date.validity.badInput||(date.value&&when===null))return contactPdfMessage('راجع موعد الاستلام.',true);
 const version=confirmationVersion;
 replyLinkBusy=true;renderConfirmationLines();contactPdfMessage('جاري تجهيز رابط العميل…');
 try{
  const r=await api('shop/pickup-replies',{...(manage&&manage!=='new'?{id:manage}:{}),pickupAt:when===null?null:Math.floor(when/1000),items:Array.from(confirmedLines,([id,i])=>({id,qty:i.qty}))});
  if(version===confirmationVersion){
   replyLink={url:new URL('/r/'+r.token,location.origin).href,ref:r.ref};renderPickupLink();
   contactPdfMessage('الرابط جاهز. انسخه للمحادثة الحالية أو افتح واتساب برقم العميل.');
  }
  refreshPickupHistory();
 }catch(e){if(version===confirmationVersion)contactPdfMessage(e.message,true);}
 finally{replyLinkBusy=false;renderConfirmationLines();}
};
el('sharePickupLink').onclick=async()=>{
 if(!replyLink)return;
 const data={text:'طلب الاستلام '+replyLink.ref+'، افتح الرابط للتأكيد أو الإلغاء:',url:replyLink.url};
 try{if(navigator.share){await navigator.share(data);return;}}catch(e){if(e.name==='AbortError')return;}
 el('copyPickupLink').click();
};
el('copyPickupLink').onclick=async()=>{
 if(!replyLink)return;
 try{await navigator.clipboard.writeText(replyLink.url);contactPdfMessage('تم نسخ الرابط. الصقه في محادثة العميل.');}
 catch{el('pickupLinkText').focus();el('pickupLinkText').select();contactPdfMessage('انسخ الرابط المحدد وأرسله للعميل.');}
};
async function pickupResponsePage(token){
 show('pickupResponsePage');const request='pickup-response/'+token;
 const status=el('pickupResponseStatus'),actions=el('pickupResponseActions'),shareButton=el('pickupCustomerShare'),yes=el('pickupCustomerConfirm'),no=el('pickupCustomerCancel');
 const renderReply=(ref,s)=>{
  actions.hidden=s!=='pending';shareButton.hidden=s==='pending';
  status.textContent=s==='confirmed'?'تم تأكيد طلبك وتسجيل الرد عند المطعم.':s==='cancelled'?'تم إلغاء الطلب وتسجيل الرد عند المطعم.':'راجع طلبك واختر التأكيد أو الإلغاء.';
  shareButton.onclick=async()=>{
   const text=(s==='confirmed'?'أكدت':'ألغيت')+' طلب الاستلام رقم '+ref+'.';
   try{if(navigator.share){await navigator.share({text});return;}await navigator.clipboard.writeText(text);status.textContent='تم نسخ الرد. الصقه في نفس محادثة واتساب.';}
   catch(e){if(e.name!=='AbortError')status.textContent=text;}
  };
 };
 try{
  const d=await api(request);document.title='طلب استلام | '+d.store;el('pickupResponseStore').textContent=d.store;el('pickupResponseRef').textContent='مرجع الطلب: '+d.ref;
  for(const i of d.items){const li=make('li',null,'listdata');li.append(make('strong',nf.format(i.qty)+' × '+i.name),make('span',confirmationMoney(i.price*i.qty)));el('pickupResponseItems').append(li);}
  el('pickupResponseTotal').textContent='الإجمالي: '+confirmationMoney(d.total);
  if(d.pickupAt)el('pickupResponseTime').textContent='موعد الاستلام: '+new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Riyadh'}).format(d.pickupAt*1000)+' (بتوقيت السعودية)';
  el('pickupResponseInfo').hidden=false;renderReply(d.ref,d.status);
  const choose=async action=>{
   if(action==='cancelled'&&!confirm('هل تريد إلغاء طلب الاستلام؟'))return;
   yes.disabled=no.disabled=true;
   try{const x=await api(request,{action});renderReply(x.ref,x.status);}
   catch(e){try{const fresh=await api(request);renderReply(fresh.ref,fresh.status);if(fresh.status==='pending')status.textContent=e.message;}catch{actions.hidden=true;status.textContent=e.message;}}
   finally{yes.disabled=no.disabled=false;}
  };
  yes.onclick=()=>choose('confirmed');no.onclick=()=>choose('cancelled');
 }catch(e){status.textContent=e.message;}
}
const saveButtons=['saveShop','publish','unpublish'];
let editorRole='',handoffDraft=false,savedMenuSnapshot='';
const createManaged=()=>editorRole==='owner'&&el('prepareManaged').checked;
function newStoreEmail(){
 el('editingOwnerWrap').hidden=createManaged();
 el('editingOwner').required=manage==='new'&&!createManaged();
 maxItems=createManaged()?60:18;
}
el('prepareManaged').onchange=newStoreEmail;
function showHandoff(managed){
 handoffDraft=managed;
 el('handoffBox').hidden=editorRole!=='owner'||!handoffDraft;
}
el('handoffStore').onclick=async()=>{
 if(editorRole!=='owner'||!handoffDraft||!manage||manage==='new')return;
 const field=el('handoffEmail'),email=field.value.trim().toLowerCase(),status=el('handoffStatus');
 if(!email||!field.checkValidity()){status.hidden=false;setNotice('handoffStatus','أدخل بريد التاجر الصحيح.',true);field.focus();return;}
 read();if(photoJobs.size||JSON.stringify(menu)!==savedMenuSnapshot){status.hidden=false;setNotice('handoffStatus','احفظ آخر تعديلاتك قبل تسليم المتجر.',true);return;}
 if(!confirm('تأكيد تسليم متجر «'+menu.name+'» إلى '+email+'؟ سيمكن لصاحب البريد تعديل المتجر بعد التحقق.'))return;
 const button=el('handoffStore');button.disabled=true;status.hidden=false;
 try{
  const out=await api('admin/shop/handoff',{id:manage,email});
  el('adminEditingLabel').textContent='تعديل متجر بالنيابة عن '+out.owner;field.value='';showHandoff(false);
  setNotice('handoffStatus','رُبط المتجر ببريد '+out.owner+'. أرسل له رابط الدخول؛ صلاحيتك الإدارية لم تتغير.');
  const copy=el('copyHandoff');copy.hidden=false;copy.onclick=async()=>{
   const login=new URL('/studio',location.origin).href;
   const message='السلام عليكم، جهّزنا متجر «'+menu.name+'» على منيو الذات. افتح '+login+' وسجّل دخولك بالبريد '+out.owner+' باستخدام رمز التحقق الذي يصلك على بريدك.';
   try{await navigator.clipboard.writeText(message);setNotice('handoffStatus','نُسخت رسالة التسليم. لم تُرسل تلقائيًا.');}
   catch{setNotice('handoffStatus',message);}
  };
 }catch(e){setNotice('handoffStatus',e.message,true);}
 finally{button.disabled=false;}
};
async function save(action){if(action!=='unpublish'&&photoJobs.size)return setNotice('editorNotice','انتظر حتى تنتهي معالجة الصور.',true);read();if(!menu.slug&&!live){menu.slug='menu-'+crypto.randomUUID().slice(0,8);el('slug').value=menu.slug}
 if(action==='unpublish'&&!confirm('توقف إتاحة رابط قائمة الطعام للزبائن الآن؟'))return;
 for(const id of saveButtons)el(id).disabled=true;
 try{const payload=manage?{action,menu,...(manage==='new'?(createManaged()?{managed:true}:{owner:el('editingOwner').value.trim()}):{id:manage})}:{action,menu};
 if(manage==='new'&&!createManaged()&&!el('editingOwner').checkValidity()){selectEditorPane('info');el('editingOwner').reportValidity();return;}
 const d=await api(manage?'admin/shop':'shop',payload);
 if(action==='publish')selectEditorPane('preview');
 if(manage==='new'&&d.id){manage=d.id;history.replaceState(null,'','/studio?manage='+encodeURIComponent(manage));el('ownerField').hidden=true;el('editingOwner').required=false;el('adminEditingLabel').textContent=payload.managed?'تعديل متجر تديره المنصة':'تعديل متجر بالنيابة عن '+payload.owner;maxItems=d.itemLimit||18;showHandoff(!!payload.managed);}
 menu=d.menu;savedMenuSnapshot=JSON.stringify(menu);live=d.live;suspended=d.suspended;removed=[];if(!manage){myShop=d.id;el('trashOwnStore').hidden=!myShop;}copyValues();changed(action==='publish'?(suspended?'حُفظت القائمة، لكنها مخفية ما دام المتجر موقوفًا.':'تم نشر قائمة الطعام. شارك الرابط أو رمز QR.'):action==='unpublish'?'توقف النشر. المسودة محفوظة.':'حفظت المسودة. لم تتغير صفحة الزبائن.');share()}
 catch(e){setNotice('editorNotice',e.message,true)}finally{for(const id of saveButtons)el(id).disabled=suspended&&!manage}
}
el('saveShop').onclick=()=>save('save');el('publish').onclick=()=>save('publish');el('unpublish').onclick=()=>save('unpublish');
function verifyUI(v){verify=v;el('verifyFields').hidden=!v;el('email').readOnly=v;el('code').required=v;el('resend').hidden=!v;el('otherEmail').hidden=!v;el('authGo').textContent=v?'تحقق وسجّل الدخول':'أرسل الرمز';if(v)el('code').focus();}
async function requestCode(){await api('auth/request',{email:el('email').value});verifyUI(true);setNotice('loginNotice','أرسلنا الرمز. شيّك البريد والرسائل غير المرغوبة.');}
el('otherEmail').onclick=()=>{el('code').value='';verifyUI(false);el('email').focus();setNotice('loginNotice','')};
el('resend').onclick=async()=>{el('resend').disabled=true;try{await requestCode()}catch(e){setNotice('loginNotice',e.message,true)}finally{el('resend').disabled=false}};
el('authForm').onsubmit=async e=>{e.preventDefault();el('authGo').disabled=true;setNotice('loginNotice','');try{if(verify){await api('auth/verify',{email:el('email').value,code:el('code').value});await studio()}else await requestCode()}catch(e){setNotice('loginNotice',e.message,true)}finally{el('authGo').disabled=false}};
async function showLogin(forAdmin){
 show('studio');el('authForm').hidden=false;el('editor').hidden=true;
 el('loginTitle').textContent=forAdmin?'تسجيل الدخول إلى لوحة الإدارة':'تسجيل الدخول';
 try{const x=await api('status');el('authGo').disabled=!x.emailConfigured;if(!x.emailConfigured)setNotice('loginNotice','إرسال رموز التحقق غير مفعّل حاليًا. جرّب أمثلة قائمة الطعام من الصفحة الرئيسية.',true);else if(x.registrationOpen===false)setNotice('loginNotice','الدخول حاليًا للمالك فقط ضمن الاختبار. التسجيل العام غير متاح بعد.')}catch(err){setNotice('loginNotice',err.message,true)}
}
async function studio(){
 let d;
 try{d=await api('me')}
 catch(e){await showLogin(adminEntry);return}
 editorRole=d.role;
 const target=loginDestination(d,adminEntry,!!requestedManage,query.get('workspace')==='store');
 if(target){location.replace(target);return}
 if(requestedManage){
   if(!['owner','full','operator'].includes(d.role)){el('authForm').hidden=true;el('editor').hidden=true;el('manageLoadMessage').textContent='هذا الرابط مخصص لإدارة المتاجر. ادخل بالحساب الذي لديه صلاحية إدارة هذا المتجر.';el('manageLoadError').hidden=false;return}
   manage=requestedManage;
   el('adminEditing').hidden=false;el('ownerField').hidden=manage!=='new';
   el('editingOwner').required=manage==='new';
   if(manage==='new'){
     el('adminEditingLabel').textContent='إنشاء متجر جديد';
     el('prepareChoice').hidden=editorRole!=='owner';el('prepareManaged').checked=editorRole==='owner';newStoreEmail();
     d={...d,menu:blank(),live:false,suspended:false,itemLimit:maxItems};
   }else{
     try{
       const x=await api('admin/shop?id='+encodeURIComponent(manage));
       if(standaloneId||query.get('view')==='preview'){
         el('authForm').hidden=true;
         el('previewEdit').href=managedMenuUrl(manage);
         show('privatePreview');document.body.classList.add('standalone-menu','store-page');document.title=x.menu.name+' | قائمة الطعام';
         draw(el('draftCustomerMenu'),x.menu,false,new Map(),true);
         return;
       }
       el('adminEditingLabel').textContent=x.managed?'تعديل متجر تديره المنصة':'تعديل متجر بالنيابة عن '+x.owner;d={...d,...x};showHandoff(x.managed);
       el('editorTitle').textContent='تعديل قائمة طعام '+x.menu.name;
       el('editorDraftLabel').hidden=false;
       el('editorDraftLabel').textContent=x.live?'أنت تعدّل مسودة مستقلة عن النسخة المنشورة.':'القائمة مسودة خاصة. تقدر تعدّلها بدون نشر.';

     }catch(e){el('authForm').hidden=true;el('editor').hidden=true;el('manageLoadMessage').textContent='تعذّر فتح قائمة المتجر. '+e.message;el('manageLoadError').hidden=false;return}
   }
 }
 maxItems=d.itemLimit||18;menu=d.menu||blank();savedMenuSnapshot=JSON.stringify(menu);live=d.live;suspended=d.suspended;myShop=d.shopId||'';storeTrashed=!manage&&d.storeTrashed;copyValues();changed();share();el('authForm').hidden=true;el('editor').hidden=false;el('adminLink').hidden=!d.admin;el('adminLink').className='mini';
 el('openMyBin').hidden=!!manage;el('trashOwnStore').hidden=!!manage||!myShop||storeTrashed;el('trashOwnAccount').hidden=!!manage||d.role==='owner';
 el('shopWorkspace').hidden=!!storeTrashed;document.body.classList.toggle('has-menu-editor',!storeTrashed);selectEditorPane(editorPane);
 if(storeTrashed){el('myBin').hidden=false;loadBin(false);setNotice('myBinStatus','متجرك في سلة المحذوفات. استرجعه للرجوع إلى لوحة التعديل.');}

 for(const id of saveButtons)el(id).disabled=suspended&&!manage;
 if(suspended)setNotice('editorNotice',manage?'المتجر موقوف. لن يظهر للعملاء حتى تعيد تفعيله من لوحة الإدارة.':'المتجر موقوف من الإدارة.',true);
}
function logOut(notice){return async()=>{try{await api('auth/logout',{});location.href='/'}catch(e){setNotice(notice,e.message,true)}}}
el('logout').onclick=logOut('editorNotice');el('adminLogout').onclick=logOut('adminStatus');
const roleName={owner:'مالك المنصة',full:'مدير مفوّض بصلاحيات كاملة',operator:'مدير متاجر',reader:'اطلاع فقط'};
const readableEvent={store_saddah_draft:'جهّز سدّاح مسودة متجر',store_handoff:'سلّم متجرًا للتاجر',store_import:'استورد متجرًا كمسودة',store_create:'أنشأ متجرًا',store_save:'عدّل المسودة',store_publish:'نشر قائمة الطعام',store_unpublish:'أوقف نشر قائمة الطعام',store_suspend:'أوقف المتجر',store_resume:'أعاد تفعيل المتجر',staff_operator:'منح صلاحية مدير متاجر',staff_reader:'منح صلاحية الاطلاع',staff_remove:'نقل صلاحية إدارية إلى السلة',staff_full:'فوّض مديرًا بصلاحيات كاملة',trash_store:'نقل متجرًا إلى السلة',trash_account:'نقل حسابًا إلى السلة',restore_store:'استرجع متجرًا',restore_account:'استرجع حسابًا',restore_product:'استرجع صنفًا',restore_staff:'استرجع صلاحية إدارية'};
let adminRole='',platformOwnerEmail='',activePane='stores',storeQuery='',statusQuery='',accountQuery='',requestSeq=0;
async function refreshSaddah(apply=false){
 if(adminRole!=='owner')return;
 const target=el('saddahJobs');
 try{
  const d=await api('admin/saddah',apply?{action:'refresh'}:undefined);target.replaceChildren();
  for(const job of d.jobs){
   const row=make('article',null,'saddah-job'),state=({pending:'بانتظار التجهيز',needs_info:'ناقصه معلومة',draft:'المسودة جاهزة'})[job.status]||'';
   row.append(make('strong',state),make('p',job.source,'quiet'));
   if(job.report)row.append(make('p',job.report));
   if(job.status==='draft'&&/^managed-saddah-[a-f0-9]{30}$/.test(job.storeId)){
    const a=make('a','افتح المسودة','mini');a.href=managedMenuUrl(job.storeId);row.append(a);
   }
   if(job.status==='draft'||job.status==='needs_info'){
    const retry=make('button','جهّز من جديد','mini');retry.type='button';
    retry.onclick=()=>{
     el('saddahSource').value=job.source;el('saddahMenuSource').value=job.menuSource||'';
     el('saddahBriefForm').requestSubmit(el('saddahRetry'));
    };
    row.append(retry);
   }
   target.append(row);
  }
 }catch(e){setNotice('saddahBriefStatus',e.message,true);}
}
el('saddahShortcut').addEventListener('toggle',()=>{if(el('saddahShortcut').open)refreshSaddah();});
el('saddahRefresh').onclick=()=>refreshSaddah(true);
el('saddahBriefForm').onsubmit=async e=>{
 e.preventDefault();if(adminRole!=='owner')return;
 const source=el('saddahSource'),menu=el('saddahMenuSource'),retry=e.submitter===el('saddahRetry');
 const buttons=[...el('saddahBriefForm').querySelectorAll('button')];
 if(buttons.some(b=>b.disabled))return;
 if(!source.checkValidity()||(menu.value&&!menu.checkValidity()))return setNotice('saddahBriefStatus','راجع رابط المتجر أو القائمة.',true);
 buttons.forEach(b=>b.disabled=true);setNotice('saddahBriefStatus','جاري تسجيل الطلب…');
 try{
  const d=await api('admin/saddah',{source:source.value.trim(),menuSource:menu.value.trim(),...(retry?{action:'retry'}:{})});
  setNotice('saddahBriefStatus',d.reused?(d.job?.status==='pending'?'نفس الطلب قيد التجهيز الآن.':'الطلب موجود مسبقًا. اضغط «جهّز من جديد» إذا تبي مسودة منفصلة.'):(retry?'تم تسجيل طلب جديد. النسخة القديمة ما تغيّرت.':'وصل طلبك لسدّاح. تقدر تطلع من الصفحة وترجع تتابع حالته.'));
  if(!d.reused)el('saddahBriefForm').reset();
  await refreshSaddah();
 }catch(e){setNotice('saddahBriefStatus',e.message,true);}
 finally{buttons.forEach(b=>b.disabled=false);}
};

const fullManage=()=>['owner','full'].includes(adminRole), canManage=()=>['owner','full','operator'].includes(adminRole);
const adminNote=(s,e=false)=>setNotice('adminStatus',s,e);
const when=t=>new Intl.DateTimeFormat('ar-SA-u-ca-gregory',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Riyadh'}).format(t*1000);
function adminLink(label,href){const a=make('a',label,'mini');a.href=href;return a}
const storeStatButtons=[...el('storeStats').querySelectorAll('[data-store-status]')];
function renderStoreStats(s){
 const counts={'':s.stores,live:s.published,suspended:s.suspended,draft:Math.max(0,s.stores-s.published-s.suspended)};
 for(const b of storeStatButtons){const k=b.dataset.storeStatus;b.querySelector('strong').textContent=nf.format(counts[k]);b.setAttribute('aria-pressed',String(statusQuery===k));}
 el('clearStoreFilter').hidden=!(statusQuery||storeQuery||el('storeSearch').value);
}
for(const b of storeStatButtons)b.onclick=()=>{statusQuery=b.dataset.storeStatus;storeQuery=el('storeSearch').value.trim();admin()};
el('clearStoreFilter').onclick=()=>{statusQuery='';storeQuery='';el('storeSearch').value='';admin()};
el('storeSearch').addEventListener('input',()=>{el('clearStoreFilter').hidden=!(statusQuery||el('storeSearch').value||storeQuery)});
async function admin(after=''){
 const seq=++requestSeq;
 try{
   const d=await api('admin?'+new URLSearchParams({after,q:storeQuery,status:statusQuery}));if(seq!==requestSeq)return;
   adminRole=d.role;el('saddahShortcut').hidden=adminRole!=='owner';platformOwnerEmail=d.ownerEmail||platformOwnerEmail;el('adminTools').hidden=false;el('roleBadge').hidden=false;el('roleBadge').textContent=roleName[adminRole]||'';
   el('newStore').hidden=!canManage();el('storeSearch').placeholder=canManage()?'الاسم أو الرابط أو البريد':'الاسم أو الرابط';
   for(const b of el('adminTabs').querySelectorAll('button:not([data-admin-tab="stores"])'))b.hidden=b.dataset.adminTab==='trash'?!canManage():!fullManage();
   if(!after)el('adminRows').replaceChildren();
   renderStoreStats(d.stats);adminNote('');
   const result=el('storeResult');
   result.textContent=d.shops.length?'عرض '+nf.format(el('adminRows').childElementCount+d.shops.length)+' متجر':after?'عرض جميع النتائج.':(storeQuery||statusQuery?'ما فيه متاجر تطابق البحث أو الحالة المحددة.':'ما فيه متاجر مضافة حتى الآن.');
   for(const x of d.shops){
     const row=make('article',null,'adminrow admin-store-card'),controls=make('div',null,'controls admin-store-actions'),head=make('div',null,'admin-card-head');
     const name=make('h4',x.name||x.slug),state=x.suspended?'suspended':x.live?'live':'draft';
     const badge=make('span',x.suspended?'موقوف':x.live?'منشور':'مسودة','admin-store-state state-'+state);
     head.append(name,badge);
     const meta=make('p',null,'admin-card-meta quiet'),slug=make('bdi',x.slug);
     meta.append(slug);if(x.managed||x.owner)meta.append(make('span',x.managed?'تديره المنصة':x.owner));
     row.append(head,meta);
     if(canManage()){
       const edit=adminLink('تعديل القائمة',managedMenuUrl(x.id));edit.className='mini admin-edit';
       controls.append(edit,adminLink('معاينة القائمة',managedMenuUrl(x.id,true)));
     }
     if(x.live&&!x.suspended)controls.append(adminLink('افتح الرابط العام','/'+x.slug));
     row.append(controls);
     if(canManage()){
       const more=make('details',null,'admin-more'),actions=make('div',null,'controls');
       more.append(make('summary','إجراءات المتجر'));
       actions.append(btn(x.suspended?'فعّل المتجر':'أوقف المتجر',async()=>{
          if(!confirm(x.suspended?'تفعيل المتجر ورابطه إذا كان منشورًا؟':'إيقاف المتجر وإخفاء الرابط؟'))return;
          try{await api('admin',{id:x.id,suspended:!x.suspended});await admin();adminNote(x.suspended?'تم تفعيل المتجر.':'تم إيقاف المتجر.')}catch(e){adminNote(e.message,true)}
       }),btn('انقل للسلة',async()=>{if(!confirm('نقل متجر «'+(x.name||x.slug)+'» للسلة؟ سيختفي رابطه ويمكن استرجاعه.'))return;try{await api('trash',{action:'trash_store',id:x.id});await admin();adminNote('نُقل المتجر إلى السلة.')}catch(e){adminNote(e.message,true)}},'mini admin-danger'));
       more.append(actions);row.append(more);
     }
     el('adminRows').append(row);
   }
   el('nextPage').hidden=!d.next;el('nextPage').onclick=()=>admin(d.next);
 }catch(e){if(seq!==requestSeq)return;if(e.status===401){await showLogin(true);return}adminNote(e.message,true);el('adminSignIn').hidden=e.status!==403;if(e.status===403){el('adminTools').hidden=true;el('roleBadge').hidden=true;}}
}
el('storeFilter').onsubmit=e=>{e.preventDefault();storeQuery=el('storeSearch').value.trim();admin()};
async function staff(){try{
 const d=await api('admin/staff');platformOwnerEmail=d.owner;el('platformOwner').textContent=d.owner;el('staffRows').replaceChildren();
 if(!d.staff.length)el('staffRows').append(make('p','لم تُضف أعضاء إلى فريق الإدارة بعد.','quiet'));
 for(const x of d.staff){
   const row=make('article',null,'adminrow'),controls=make('div',null,'controls');
   row.append(make('strong',x.email),make('p',roleName[x.role],'quiet'));
   controls.append(btn('عدّل الصلاحية',()=>{el('staffEmail').value=x.email;el('staffRole').value=x.role;el('staffRole').focus()}));
   controls.append(btn('أزل الصلاحية',async()=>{if(!confirm('إزالة الصلاحية الإدارية من '+x.email+'؟ يبقى حسابه العادي ومتجره.'))return;
      try{await api('admin/staff',{email:x.email,role:'remove'});await staff();adminNote('نُقلت الصلاحية إلى سلة المحذوفات.')}catch(e){adminNote(e.message,true)}
   }));
   row.append(controls);el('staffRows').append(row);
 }
 }catch(e){adminNote(e.message,true)}}
el('staffForm').onsubmit=async e=>{e.preventDefault();const email=el('staffEmail').value.trim(),role=el('staffRole').value;if(!confirm('منح '+email+' صلاحية «'+roleName[role]+'»؟'))return;const submit=e.submitter;if(submit)submit.disabled=true;
 try{await api('admin/staff',{email,role});el('staffForm').reset();await staff();adminNote('تم حفظ الصلاحية لهذا البريد.')}catch(e){adminNote(e.message,true)}finally{if(submit)submit.disabled=false}
};
async function audit(before=''){try{
 const d=await api('admin/audit'+(before?'?before='+before:''));const list=el('auditRows');if(!before)list.replaceChildren();
 if(!d.events.length)list.append(make('p','لا توجد تغييرات إدارية مسجلة.','quiet'));
 for(const x of d.events){const row=make('article',null,'adminrow');row.append(make('strong',(readableEvent[x.operation]||x.operation)+' · '+x.target),make('p',x.actor+' · '+when(x.at),'quiet'));list.append(row)}
 el('nextAudit').hidden=!d.next;el('nextAudit').onclick=()=>audit(d.next);
 }catch(e){adminNote(e.message,true)}}
async function accounts(after=''){try{
 const d=await api('admin/accounts?'+new URLSearchParams({q:accountQuery,after}));const list=el('accountRows');if(!after)list.replaceChildren();
 if(!d.accounts.length)list.append(make('p','لا توجد حسابات تطابق البحث.','quiet'));
 for(const x of d.accounts){const row=make('article',null,'adminrow');row.append(make('strong',x.email),make('p',(x.slug?'المتجر: '+x.slug:'لا يوجد متجر')+' · آخر دخول: '+when(x.last_seen),'quiet'));
 if(x.email!==platformOwnerEmail)row.append(btn('انقل الحساب للسلة',async()=>{if(!confirm('نقل حساب '+x.email+' للسلة؟ سيتوقف دخوله ويختفي متجره حتى الاسترجاع.'))return;try{await api('trash',{action:'trash_account',email:x.email});await accounts();adminNote('نُقل الحساب إلى السلة.')}catch(e){adminNote(e.message,true)}}));
 list.append(row);}
 el('nextAccount').hidden=!d.next;el('nextAccount').onclick=()=>accounts(d.next);
 }catch(e){adminNote(e.message,true)}}
el('accountSearch').onsubmit=e=>{e.preventDefault();accountQuery=el('accountEmailSearch').value.trim();accounts()};
for(const b of el('adminTabs').querySelectorAll('button'))b.onclick=()=>{
 const pane=b.dataset.adminTab;if(pane==='trash'?!canManage():(pane!=='stores'&&!fullManage()))return;
 activePane=pane;adminNote('');
 for(const x of document.querySelectorAll('[data-admin-pane]'))x.hidden=x.dataset.adminPane!==pane;
 for(const x of el('adminTabs').querySelectorAll('button')){x.setAttribute('aria-pressed',String(x===b));x.className=x===b?'btn dark':'mini'}
 ({stores:admin,accounts,staff,history:audit,trash:()=>loadBin(true)})[pane]();
};
const binNames={store:'متجر',account:'حساب',product:'صنف',staff:'صلاحية مدير'};
async function loadBin(adminView,after=''){
 const id=adminView?'adminBinRows':'myBinRows', next=el(adminView?'nextAdminBin':'nextMyBin');
 const note=adminView?adminNote:(text,error)=>setNotice('myBinStatus',text,error);
 try{
   const d=await api('trash?'+new URLSearchParams({all:adminView?'1':'0',after,kind:adminView?el('trashKind').value:''}));const parent=el(id);
   if(!after)parent.replaceChildren();
   if(!d.entries.length)parent.append(make('p','ما فيه محذوفات هنا.','quiet'));
   for(const x of d.entries){
     const row=make('article',null,'adminrow');row.append(make('strong',binNames[x.kind]+' · '+x.label),make('p',(x.actor?x.actor+' · ':'')+when(x.at),'quiet'));
     row.append(btn('استرجع',async()=>{
       if(!confirm('استرجاع '+x.label+'؟'+(x.kind==='product'?' سيعود إلى المسودة حتى تعيد النشر.':' سيعود بحالته السابقة.')+(!adminView?' احفظ أي تعديلات مهمة قبل متابعة تحديث الصفحة.':'')))return;
       try{await api('trash',{action:'restore',id:x.id});if(!adminView){location.reload();return}await loadBin(true);note('تم الاسترجاع.');}catch(e){note(e.message,true)}
     }));parent.append(row);
   }
   next.hidden=!d.next;next.onclick=()=>loadBin(adminView,d.next);
 }catch(e){note(e.message,true)}
}
el('trashKind').onchange=()=>loadBin(true);
el('openMyBin').onclick=()=>{el('myBin').hidden=!el('myBin').hidden;if(!el('myBin').hidden)loadBin(false)};
el('trashOwnStore').onclick=async()=>{if(!confirm('انقل متجرك للسلة؟ سيختفي رابطه إلى أن تسترجعه. احفظ أي تعديلات مهمة أولًا.'))return;
 try{await api('trash',{action:'trash_store'});location.reload();}catch(e){setNotice('editorNotice',e.message,true)}
};
el('trashOwnAccount').onclick=async()=>{if(!confirm('انقل حسابك للسلة؟ سيُسجّل خروجك ويختفي متجرك. يمكن للإدارة استرجاعه.'))return;
 try{await api('trash',{action:'trash_account'});location.href='/';}catch(e){setNotice(storeTrashed?'myBinStatus':'editorNotice',e.message,true)}
};
const path=location.pathname.replace(/\/$/,'')||'/';
if(/^\/r\/[a-f0-9]{40}$/.test(path)){pickupResponsePage(path.slice(3));}
else if(path==='/'){document.body.classList.add('platform-landing');show('landing');sample('meals');}
else if(path==='/studio'||standaloneId){show('studio');studio();}
else if(path==='/admin'){show('adminPage');admin();}
else{show('publicPage');api('menu'+path).then(d=>{document.title=d.menu.name+' | قائمة الطعام';draw(el('publishedMenu'),d.menu,true,new Map(),false,d.basketKey)}).catch(e=>el('publishedMenu').append(make('div',e.message,'panel')));}
