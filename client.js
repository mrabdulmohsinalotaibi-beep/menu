const el=x=>document.getElementById(x), make=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x};
const nf=new Intl.NumberFormat('ar-SA',{maximumFractionDigits:2}), money=x=>nf.format(x/100)+' ر.س';
const blank=()=>({name:'',slug:'',wa:'',summary:'',hours:'',theme:'meals',primary:'#392871',accent:'#fa93cb',logo:'',cover:'',items:[]});
let menu=blank(), logged=false, live=false, editing=null, imageData='', verify=false, suspended=false;
const fields=['restaurant','slug','wa','summary','hours','theme','primary','accent'];
function show(name){document.querySelectorAll('.page').forEach(x=>x.classList.toggle('on',x.id===name))}
function setNotice(id,text,error=false){const x=el(id);x.textContent=text;x.classList.toggle('err',error)}
function num(v){return v.replace(/[٠-٩]/g,x=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(x)))}
async function api(path,payload){const r=await fetch('/api/'+path,payload===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});const d=await r.json();if(!r.ok){const e=Error(d.error||'تعذّر إكمال الطلب.');e.status=r.status;throw e}return d}
function btn(text,cb,kind='mini'){const b=make('button',text,kind);b.type='button';b.onclick=cb;return b}
function ink(color){const c=(color.match(/[a-f\d]{2}/gi)||['ff','ff','ff']).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722>.179?'#000':'#fff'}
function img(src,cl){const i=make('img',null,cl);i.src=src;i.alt='';i.decoding='async';return i}
function draw(target,d,real=false,cart=new Map()){
 const box=make('div',null,'visible-menu '+d.theme);
 box.style.setProperty('--primary',d.primary);box.style.setProperty('--accent',d.accent);box.style.setProperty('--foreground',ink(d.primary));box.style.setProperty('--button',ink(d.accent));
 const h=make('header',null,'banner');if(d.cover)h.append(img(d.cover,'coverpic'));if(d.logo)h.append(img(d.logo,'menulogo'));h.append(make('h2',d.name||'قائمة طعام مطعمك'));if(d.summary)h.append(make('p',d.summary));if(d.hours)h.append(make('p',d.hours));box.append(h);
 const grid=make('div',null,'menuitems'), visible=d.items.filter(i=>!i.hidden);if(!visible.length)grid.append(make('p','ما فيه أصناف ظاهرة الآن.'));
 const footer=make('div',null,'cartstrip'), top=make('div',null,'total'), label=make('strong','السلة'),total=make('strong',''), detail=make('details'), option=make('summary','تفاصيل السلة'), lines=make('div');
 top.append(label,total);detail.append(option,lines);const result=make('p',null,'help');result.setAttribute('role','status');
 const send=btn(real?'أرسل الطلب عبر واتساب':'عاين رسالة الطلب',()=>{const rows=visible.filter(i=>cart.get(i.id)>0),totalValue=rows.reduce((s,i)=>s+i.price*cart.get(i.id),0);
  if(!rows.length)return;const msg='السلام عليكم، هذا طلبي من '+d.name+':\n'+rows.map(i=>nf.format(cart.get(i.id))+' × '+i.name+' = '+money(i.price*cart.get(i.id))).join('\n')+'\nالإجمالي: '+money(totalValue)+'\nفضلاً أكدوا لي الطلب.';
  if(real&&/^9665\d{8}$/.test(d.wa)){const url=new URL('https://wa.me/'+d.wa);url.searchParams.set('text',msg);location.href=url.href}
  else{result.style.whiteSpace='pre-line';result.textContent=msg;}
 },'btn');
 function update(){lines.replaceChildren();let c=0,t=0;for(const i of visible){const q=cart.get(i.id)||0;if(!q)continue;c+=q;t+=i.price*q;const line=make('div',null,'listdata');line.append(make('strong',nf.format(q)+' × '+i.name),btn('−',()=>{cart.set(i.id,q-1);update()}));lines.append(line)}label.textContent='السلة: '+nf.format(c);total.textContent=money(t);send.disabled=!c||(real&&!d.wa);result.textContent='';}
 for(const cat of new Set(visible.map(i=>i.category||'قائمة الطعام'))){grid.append(make('h3',cat));const list=make('div',null,'menucards');for(const i of visible.filter(i=>(i.category||'قائمة الطعام')===cat)){
  const card=make('article',null,'dish'), body=make('div'), actions=make('div',null,'dish-actions');
  if(i.image&&d.theme!=='compact')card.append(img(i.image));body.append(make('h4',i.name));if(i.description)body.append(make('p',i.description));if(i.qty===0)body.append(make('p','نفد مؤقتًا'));card.append(body);
  const add=btn('أضف للسلة',()=>{const q=cart.get(i.id)||0;if(q<(i.qty??99)){cart.set(i.id,q+1);update()}else result.textContent='وصلت للكمية المتاحة لهذا الصنف.'},'mini ctaDish');add.setAttribute('aria-label','أضف '+i.name+' للسلة');add.disabled=i.qty===0;actions.append(make('span',money(i.price),'price'),add);card.append(actions);list.append(card);
 }grid.append(list)}
 footer.append(top,detail,send,result);box.append(grid,footer);target.replaceChildren(box);update();
}
const examples={meals:{name:'مطعم لقمة',summary:'مثال لقائمة طعام مطعم وجبات',items:[['برغر كلاسيك',2400,'الوجبات'],['بطاطس مقرمشة',900,'الجوانب'],['ليمون بالنعناع',1200,'المشروبات']]},cafe:{name:'كوفي مزاج',summary:'مثال لقائمة طعام مقهى',primary:'#51295e',accent:'#ecd4f5',items:[['لاتيه',1600,'القهوة'],['كيك التمر',1900,'الحلى']]},compact:{name:'فطور الحي',summary:'مثال لقائمة سريعة من دون صور',primary:'#151d44',accent:'#d9c6fd',items:[['ساندويتش بيض',700,'الفطور'],['شاي أحمر',400,'المشروبات']]}};
function sample(k){const x=examples[k];draw(el('exampleMenu'),{...blank(),...x,theme:k,items:x.items.map(([name,price,category],i)=>({id:String(i),name,price,category,qty:null}))})}
document.querySelectorAll('.sample[data-template]').forEach(b=>b.onclick=()=>sample(b.dataset.template));
function copyValues(){for(const f of fields)el(f).value=menu[f==='restaurant'?'name':f];}
function read(){for(const f of fields)menu[f==='restaurant'?'name':f]=el(f).value.trim();menu.wa=num(menu.wa);}
function preview(){draw(el('preview'),menu);}
function itemRows(){
 const list=el('itemList');list.replaceChildren();el('categories').replaceChildren(...[...new Set(menu.items.map(i=>i.category))].map(c=>{const x=make('option');x.value=c;return x;}));
 for(const item of menu.items){const row=make('div',null,'listdata'),buttons=make('div',null,'controls');
  row.append(make('strong',item.name+' · '+money(item.price)+(item.hidden?' · مخفي':'')));
  buttons.append(btn('عدّل',()=>{editing=item.id;imageData=item.image;for(const [f,v] of Object.entries({product:item.name,price:item.price/100,category:item.category,qty:item.qty??'',desc:item.description}))el(f).value=v;el('dishPhoto').value='';el('addItem').textContent='احفظ تعديل الصنف';el('cancelEdit').hidden=false;el('product').focus()}),btn(item.hidden?'أظهر':'أخفِ',()=>{item.hidden=!item.hidden;changed('تغيّر ظهور الصنف في المسودة.');}),btn('احذف',()=>{if(!confirm('تحذف '+item.name+' من المسودة؟'))return;menu.items=menu.items.filter(x=>x.id!==item.id);if(editing===item.id)resetItem();changed('تم حذف الصنف من المسودة.')}));row.append(buttons);list.append(row)}
 el('itemTitle').textContent=menu.items.length?'أضف صنفًا':'أضف أول صنف';
}
function changed(s){itemRows();preview();if(s)setNotice('editorNotice',s)}
function resetItem(){editing=null;imageData='';const cat=el('category').value;el('itemForm').reset();el('category').value=cat;el('addItem').textContent='أضف الصنف';el('cancelEdit').hidden=true}
el('cancelEdit').onclick=resetItem;
el('shopFields').onsubmit=e=>e.preventDefault();
for(const f of fields){el(f).addEventListener('input',()=>{read();preview()})}
function shrink(file){return new Promise((resolve,reject)=>{if(!file||file.size>12*1024*1024||!file.type.startsWith('image/'))return reject(Error('اختر صورة أصغر من ١٢ ميغابايت.'));const src=URL.createObjectURL(file),i=new Image();
 i.onerror=()=>{URL.revokeObjectURL(src);reject(Error('تعذّر قراءة الصورة. جرّب JPEG أو PNG.'))};
 i.onload=()=>{try{const c=make('canvas'),ratio=Math.min(1,600/Math.max(i.width,i.height));c.width=Math.max(1,Math.round(i.width*ratio));c.height=Math.max(1,Math.round(i.height*ratio));const draw=c.getContext('2d');draw.drawImage(i,0,0,c.width,c.height);let b=c.toDataURL('image/webp',.73);if(b.length>69000)b=c.toDataURL('image/webp',.46);if(b.length>69000)throw Error('الصورة كبيرة. جرّب صورة أبسط أو أصغر.');resolve(b)}catch(e){reject(e)}finally{URL.revokeObjectURL(src)}};i.src=src;})}
for(const name of ['logo','cover','dishPhoto']){const f=el(name);f.onchange=async()=>{if(!f.files[0])return;try{const data=await shrink(f.files[0]);if(name==='dishPhoto')imageData=data;else menu[name]=data;changed('أضفت الصورة للمعاينة.')}catch(e){f.value='';setNotice('editorNotice',e.message,true)}}}
el('removeLogo').onclick=()=>{menu.logo='';el('logo').value='';preview()};el('removeCover').onclick=()=>{menu.cover='';el('cover').value='';preview()};el('removeDish').onclick=()=>{imageData='';el('dishPhoto').value='';setNotice('editorNotice','أزيلت صورة الصنف من النموذج.')};
el('autoColors').onclick=()=>{if(!menu.logo){setNotice('editorNotice','ارفع الشعار أولًا.',true);return;}const i=new Image();i.onload=()=>{const c=make('canvas');c.width=32;c.height=32;const x=c.getContext('2d');x.drawImage(i,0,0,32,32);const p=x.getImageData(0,0,32,32).data,bins=new Map();for(let j=0;j<p.length;j+=4){const [r,g,b,a]=p.slice(j,j+4);if(a<170||Math.max(r,g,b)-Math.min(r,g,b)<30)continue;const k=[r,g,b].map(v=>Math.floor(v/42)).join(',');let d=bins.get(k);if(!d)bins.set(k,d=[0,0,0,0]);d[0]++;d[1]+=r;d[2]+=g;d[3]+=b;}const colors=[...bins.values()].sort((a,b)=>b[0]-a[0]).map(([n,...p])=>p.map(v=>Math.round(v/n)));if(!colors.length){setNotice('editorNotice','الشعار محايد؛ اختر الألوان يدويًا.',true);return}const first=colors[0], second=colors.find(a=>a.reduce((s,v,i)=>s+(v-first[i])**2,0)>14000)??first.map(v=>Math.round(v+(255-v)*.6));const hex=a=>'#'+a.map(v=>v.toString(16).padStart(2,'0')).join('');el('primary').value=hex(first);el('accent').value=hex(second);read();preview();setNotice('editorNotice','اقترحت لونين من الشعار. تقدر تعدّلهم.');};i.src=menu.logo;};
el('itemForm').onsubmit=e=>{e.preventDefault();const name=el('product').value.trim(),price=Math.round(Number(el('price').value)*100),qty=el('qty').value===''?null:Number(el('qty').value);if(!name||!el('price').value||!Number.isSafeInteger(price)||price<0||price>999900)return setNotice('editorNotice','اكتب اسم الصنف وسعره.',true);if(!editing&&menu.items.length>=18)return setNotice('editorNotice','الحد الآن ١٨ صنف.',true);
 const previous=menu.items.find(x=>x.id===editing), item={id:editing||crypto.randomUUID(),name,price,qty,category:el('category').value.trim()||'قائمة الطعام',description:el('desc').value.trim(),image:imageData,hidden:!!previous?.hidden};if(previous)Object.assign(previous,item);else menu.items.push(item);resetItem();changed('الصنف في المعاينة. احفظ المسودة أو انشرها لتثبيت التغيير.');el('product').focus();
};
function share(){const a=el('publicLink');el('share').hidden=!live||suspended;el('unpublish').hidden=!live||suspended;if(!live)return;const url=new URL('/'+menu.slug,location.origin).href;a.href=url;a.textContent=url;const qr=el('qr');qr.replaceChildren();if(typeof qrcode==='function'){try{const q=qrcode(0,'M');q.addData(url);q.make();const n=q.getModuleCount(),ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg');s.setAttribute('viewBox','-4 -4 '+(n+8)+' '+(n+8));s.setAttribute('aria-label','رمز QR لرابط قائمة الطعام');s.setAttribute('role','img');const p=document.createElementNS(ns,'path');let d='';for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))d+='M'+x+' '+y+'h1v1h-1z';p.setAttribute('d',d);s.append(p);qr.append(s)}catch{}}}
el('copyLink').onclick=async()=>{try{await navigator.clipboard.writeText(el('publicLink').href);setNotice('editorNotice','نسخت رابط قائمة الطعام.')}catch{setNotice('editorNotice','اضغط الرابط مطولًا لنسخه.')}};
const saveButtons=['saveShop','publish','unpublish'];
async function save(action){read();if(!menu.slug&&!live){menu.slug='menu-'+crypto.randomUUID().slice(0,8);el('slug').value=menu.slug}
 if(action==='unpublish'&&!confirm('توقف إتاحة رابط قائمة الطعام للزبائن الآن؟'))return;
 for(const id of saveButtons)el(id).disabled=true;
 try{const d=await api('shop',{action,menu});menu=d.menu;live=d.live;copyValues();changed(action==='publish'?'تم نشر قائمة الطعام. شارك الرابط أو رمز QR.':action==='unpublish'?'توقف النشر. المسودة محفوظة.':'حفظت المسودة. لم تتغير صفحة الزبائن.');share()}
 catch(e){setNotice('editorNotice',e.message,true)}finally{for(const id of saveButtons)el(id).disabled=suspended}
}
el('saveShop').onclick=()=>save('save');el('publish').onclick=()=>save('publish');el('unpublish').onclick=()=>save('unpublish');
function verifyUI(v){verify=v;el('verifyFields').hidden=!v;el('email').readOnly=v;el('code').required=v;el('resend').hidden=!v;el('otherEmail').hidden=!v;el('authGo').textContent=v?'تحقق وسجّل الدخول':'أرسل الرمز';if(v)el('code').focus();}
async function requestCode(){await api('auth/request',{email:el('email').value});verifyUI(true);setNotice('loginNotice','أرسلنا الرمز. شيّك البريد والرسائل غير المرغوبة.');}
el('otherEmail').onclick=()=>{el('code').value='';verifyUI(false);el('email').focus();setNotice('loginNotice','')};
el('resend').onclick=async()=>{el('resend').disabled=true;try{await requestCode()}catch(e){setNotice('loginNotice',e.message,true)}finally{el('resend').disabled=false}};
el('authForm').onsubmit=async e=>{e.preventDefault();el('authGo').disabled=true;setNotice('loginNotice','');try{if(verify){await api('auth/verify',{email:el('email').value,code:el('code').value});await studio()}else await requestCode()}catch(e){setNotice('loginNotice',e.message,true)}finally{el('authGo').disabled=false}};
async function studio(){try{const d=await api('me');logged=true;menu=d.menu||blank();live=d.live;suspended=d.suspended;copyValues();changed();share();el('authForm').hidden=true;el('editor').hidden=false;el('adminLink').hidden=!d.admin;el('adminLink').className='mini';for(const id of saveButtons)el(id).disabled=suspended;if(suspended)setNotice('editorNotice','المتجر موقوف من الإدارة.',true)}
 catch(e){el('authForm').hidden=false;el('editor').hidden=true;try{const x=await api('status');el('authGo').disabled=!x.emailConfigured;if(!x.emailConfigured)setNotice('loginNotice','إرسال رموز التحقق غير مفعّل حاليًا. جرّب أمثلة قائمة الطعام من الصفحة الرئيسية.',true)}catch(err){setNotice('loginNotice',err.message,true)}}}
el('logout').onclick=async()=>{try{await api('auth/logout',{});location.href='/'}catch(e){setNotice('editorNotice',e.message,true)}};
async function admin(after=''){try{const d=await api('admin?after='+encodeURIComponent(after));if(!after)el('adminRows').replaceChildren();setNotice('adminStatus',d.shops.length?'':'ما فيه متاجر في هذه القائمة.');
 for(const x of d.shops){const row=make('div',null,'adminrow'),p=make('p',x.slug+' · '+x.owner+' · '+(x.suspended?'متجر موقوف':x.live?'منشور':'مسودة'));
 row.append(p,btn(x.suspended?'فعّل المتجر':'أوقف المتجر',async()=>{if(!confirm(x.suspended?'تفعيل المتجر ورابطه إذا كان منشورًا؟':'إيقاف المتجر وإخفاء الرابط؟'))return;try{await api('admin',{id:x.id,suspended:!x.suspended});await admin()}catch(e){setNotice('adminStatus',e.message,true)}}));el('adminRows').append(row)}
 el('nextPage').hidden=!d.next;el('nextPage').onclick=()=>admin(d.next)
 }catch(e){setNotice('adminStatus',e.message,true)}}
const path=location.pathname.replace(/\/$/,'')||'/';
if(path==='/'){show('landing');sample('meals');}
else if(path==='/studio'){show('studio');studio();}
else if(path==='/admin'){show('adminPage');admin();}
else{show('publicPage');api('menu'+path).then(d=>{document.title=d.menu.name+' | قائمة الطعام';draw(el('publishedMenu'),d.menu,true)}).catch(e=>el('publishedMenu').append(make('div',e.message,'panel')));}
