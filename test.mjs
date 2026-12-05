import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import worker,{MenuStore} from './worker.mjs';

const sqlite=new DatabaseSync(':memory:');
const storage={transactionSync(fn){sqlite.exec('BEGIN');try{const x=fn();sqlite.exec('COMMIT');return x}catch(e){sqlite.exec('ROLLBACK');throw e}},sql:{exec(s,...args){const q=sqlite.prepare(s);const results=q.all(...args);return {toArray:()=>results,rowsWritten:/^\s*(insert|update|delete)/i.test(s)?sqlite.prepare('SELECT changes() AS n').get().n:0}}}};
const obj=new MenuStore({storage});
let sent=[], broken=false;
const env={STORE:{idFromName:()=>1,get:()=>({fetch:(url,opts)=>obj.fetch(new Request(url,opts))})},OTP_SECRET:'random-local-test-only',MAIL_FROM:'access@test.invalid',MANAGER_EMAIL:'admin@test.invalid',EMAIL:{async send(t){if(broken)throw Error('Mock failure');sent.push(t)}}};
const ctx={waitUntil(p){return p}};
async function req(path,d,cookie,origin='https://menu.athat.app'){const r=await worker.fetch(new Request('https://menu.athat.app'+path,{headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{})},...(d===undefined?{}:{method:'POST',body:JSON.stringify(d)})}),env,ctx);return [r.status, await r.json(),r.headers.get('set-cookie')?.split(';')[0]];}
async function auth(email){assert.equal((await req('/api/auth/request',{email}))[0],200);const match=sent.at(-1).text.match(/\d{6}/)[0];const result=await req('/api/auth/verify',{email,code:match});assert.equal(result[0],200);assert.equal((await req('/api/auth/verify',{email,code:match}))[0],401);return result[2];}
for(const [path,asset,type] of [['/brand/menu.png','BRAND_LOGO','image/png'],['/brand/cairo.woff2','BRAND_FONT','font/woff2']]){
 const bytes=readFileSync('.'+path);env[asset]=bytes;
 const response=await worker.fetch(new Request('https://menu.athat.app'+path),env,ctx);
 assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),type);
 assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);
}
const home=await worker.fetch(new Request('https://menu.athat.app/'),env,ctx);
const html=await home.text();
for(const label of ['أنشئ قائمة الطعام','تسجيل الدخول','انشر قائمة الطعام','منيو الذات'])assert.ok(html.includes(label),label);
assert.ok(!html.includes('منيوك'));
assert.match(html,/<section id="privatePreview" class="page">/);
assert.match(html,/<a class="btn dark" id="previewEdit">تعديل القائمة<\/a>/);
assert.match(html,/<a class="nav-login" href="\/studio">تسجيل الدخول<\/a>/);
const signInClient=readFileSync('client.js','utf8'),routeSignIn=runInNewContext(signInClient.slice(signInClient.indexOf('function loginDestination'),signInClient.indexOf('const fields='))+';loginDestination');
assert.equal(routeSignIn({role:'owner',admin:true},false,false,false),'/admin');
assert.equal(routeSignIn({role:'merchant',admin:false},false,false,false),null);
assert.equal(routeSignIn({role:'merchant',admin:false},true,false,false),'/studio');
assert.equal(routeSignIn({role:'operator',admin:true},true,false,false),'/admin');
assert.equal(routeSignIn({role:'owner',admin:true},false,true,false),null);
assert.equal(routeSignIn({role:'owner',admin:true},false,false,true),null);
assert.match(html,/<img src="\/brand\/menu.png"/);
assert.match(home.headers.get('content-security-policy'),/font-src 'self'/);
assert.match(home.headers.get('content-security-policy'),/img-src 'self' data:;/);
const uploadClient=readFileSync('client.js','utf8');
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHAkAAAAASUVORK5CYII=';
const jpeg='data:image/jpeg;base64,YWJj';
class TestReader{
 readAsDataURL(file){this.result=file.bytes;queueMicrotask(()=>this.onload());}
}
class TestImage{
 constructor(){this.naturalWidth=1200;this.naturalHeight=900;}
 set src(value){queueMicrotask(()=>/^data:image\//.test(value)?this.onload():this.onerror());}
}
const make=()=>({width:0,height:0,getContext(){return {drawImage(){}}},toDataURL(type){
 // A browser without WebP encoding falls back to PNG. Simulate a large
 // PNG at 600px and JPEG conversion for a photo over the storage budget.
 return type==='image/jpeg'?jpeg:this.width>480?'data:image/png;base64,'+'A'.repeat(60000):png;
}});
const shrink=runInNewContext(uploadClient.slice(uploadClient.indexOf('function shrink(file)'),uploadClient.indexOf('for(const name of Object.keys(photoLabels)'))+';shrink',{FileReader:TestReader,Image:TestImage,make});
assert.equal(await shrink({type:'image/png',name:'test.png',size:50,bytes:png}),jpeg);
assert.equal(await shrink({type:'',name:'test.png',size:50,bytes:png}),jpeg);
await assert.rejects(shrink({type:'image/heic',name:'test.heic',size:50,bytes:'data:application/x-undecodable;base64,YWJj'}),/تعذّر قراءة/);
await assert.rejects(shrink({type:'image/svg+xml',name:'test.svg',size:50,bytes:png}),/JPEG/);
assert.deepEqual((await req('/api/status'))[1],{emailConfigured:false,registrationOpen:false});
assert.equal((await req('/api/auth/request',{email:'one@test.invalid'}))[0],503);
env.AUTH_MODE='pilot';
assert.deepEqual((await req('/api/status'))[1],{emailConfigured:true,registrationOpen:false});
assert.equal((await req('/api/auth/request',{email:'one@test.invalid'}))[0],403);
assert.equal((await req('/api/auth/verify',{email:'one@test.invalid',code:'123456'}))[0],403);
assert.equal(sent.length,0);
const pilot=await auth('ADMIN@test.invalid');
assert.equal(sent.at(-1).to,'admin@test.invalid');
assert.equal((await req('/api/me',undefined,pilot))[1].role,'owner');
sqlite.exec('DELETE FROM sessions; DELETE FROM verified_accounts; DELETE FROM rate');
env.AUTH_MODE='public';
assert.deepEqual((await req('/api/status'))[1],{emailConfigured:true,registrationOpen:true});
broken=true;assert.equal((await req('/api/auth/request',{email:'one@test.invalid'}))[0],503);assert.equal(sqlite.prepare('SELECT count(*) c FROM otp').get().c,0);assert.equal(sqlite.prepare('SELECT count(*) c FROM sessions').get().c,0);broken=false;
const c=await auth('one@test.invalid'),c2=await auth('two@test.invalid'),ca=await auth('admin@test.invalid');
assert.equal((await req('/api/me',undefined,c))[1].email,'one@test.invalid');
const menu={name:'مطعم ركن',slug:'alrukn',wa:'0500000000',logo:png,cover:png,items:[{name:'برغر',price:2400,id:'item-a',qty:9,image:png},{name:'سر',price:1200,id:'hidden-a',hidden:true}]};
assert.equal((await req('/api/shop',{action:'save',menu},c,'https://other.invalid'))[0],403);
assert.equal((await req('/api/shop',{action:'save',menu},c))[0],200);
assert.equal((await req('/api/menu/alrukn'))[0],404);
const draftImages=(await req('/api/me',undefined,c))[1].menu;
assert.deepEqual([draftImages.logo,draftImages.cover,draftImages.items[0].image],[png,png,png]);
assert.equal((await req('/api/shop',{action:'publish',menu},c))[0],200);
const publicImages=(await req('/api/menu/alrukn'))[1].menu;
assert.deepEqual([publicImages.logo,publicImages.cover,publicImages.items[0].image],[png,png,png]);
assert.equal((await req('/api/menu/alrukn'))[1].menu.wa,'966500000000');
assert.equal((await req('/api/menu/alrukn'))[1].menu.items.length,1);
assert.equal((await req('/api/shop',{action:'save',menu},c2))[0],409);
assert.equal((await req('/api/admin',undefined,c2))[0],403);
const updated={...menu,items:[{...menu.items[0],price:2599}]};
assert.equal((await req('/api/shop',{action:'save',menu:updated},c))[0],200);
assert.equal((await req('/api/menu/alrukn'))[1].menu.items[0].price,2400);
const shops=(await req('/api/admin',undefined,ca))[1].shops;assert.equal(shops.length,1);
assert.equal((await req('/api/admin',{id:shops[0].id,suspended:true},ca))[0],200);
assert.equal((await req('/api/menu/alrukn'))[0],404);
assert.equal((await req('/api/shop',{action:'publish',menu},c))[0],403);
assert.equal((await req('/api/admin',{id:shops[0].id,suspended:false},ca))[0],200);
assert.equal((await req('/api/shop',{action:'unpublish',menu},c))[0],409);
assert.equal((await req('/api/shop',{action:'unpublish',menu:updated},c))[0],200);
assert.equal((await req('/api/me',undefined,ca))[1].role,'owner');
assert.equal((await req('/api/admin/staff'))[0],401);
assert.equal((await req('/api/admin/staff',{email:'admin@test.invalid',role:'remove'},ca))[0],400);
assert.equal((await req('/api/admin/staff',{email:'operator@test.invalid',role:'operator'},ca))[0],200);
assert.equal((await req('/api/admin/staff',{email:'one@test.invalid',role:'reader'},ca))[0],200);
assert.equal((await req('/api/admin/staff',undefined,ca))[1].staff.length,2);
const op=await auth('operator@test.invalid');
assert.equal((await req('/api/me',undefined,op))[1].role,'operator');
assert.equal((await req('/api/me',undefined,c))[1].role,'reader');
assert.equal((await req('/api/admin?status=draft',undefined,c))[1].shops[0].owner,null);
assert.equal((await req('/api/admin?status=draft',undefined,op))[1].shops[0].owner,'one@test.invalid');
assert.equal((await req('/api/admin?q=one%40test.invalid',undefined,c))[1].shops.length,0);
assert.equal((await req('/api/admin/staff',{email:'two@test.invalid',role:'operator'},op))[0],403);
assert.equal((await req('/api/admin/audit',undefined,op))[0],403);
assert.equal((await req('/api/admin/accounts',undefined,c))[0],403);
assert.equal((await req('/api/admin',{id:shops[0].id,suspended:true},c))[0],403);
assert.equal((await req('/api/admin/shop?id='+shops[0].id,undefined,c))[0],403);
const second={...menu,name:'مطعم ثاني',slug:'shop-two'};
const built=await req('/api/admin/shop',{owner:'two@test.invalid',action:'save',menu:second},op);
assert.equal(built[0],201);const secondId=built[1].id;
assert.equal((await req('/api/me',undefined,c2))[1].menu.slug,'shop-two');
assert.equal((await req('/api/admin/shop',{owner:'two@test.invalid',action:'save',menu:{...second,slug:'different'}},op))[0],409);
assert.equal((await req('/api/admin/shop',{id:secondId,action:'publish',menu:second},op))[0],200);
assert.equal((await req('/api/menu/shop-two'))[0],200);
assert.equal((await req('/api/admin',{id:secondId,suspended:true},op))[0],200);
assert.equal((await req('/api/menu/shop-two'))[0],404);
const roster=(await req('/api/admin/accounts?q=two',undefined,ca))[1].accounts;
assert.equal(roster.length,1);assert.equal(roster[0].slug,'shop-two');
const history=(await req('/api/admin/audit',undefined,ca))[1].events;
assert.ok(history.some(x=>x.actor==='operator@test.invalid'&&x.operation==='store_create'));
assert.ok(history.some(x=>x.actor==='admin@test.invalid'&&x.operation==='staff_reader'));
assert.equal((await req('/api/admin/staff',{email:'operator@test.invalid',role:'remove'},ca))[0],200);
assert.equal((await req('/api/admin',undefined,op))[0],403);
assert.equal((await req('/api/admin/shop',{id:secondId,action:'unpublish',menu:second},op))[0],403);
assert.equal((await req('/api/me',undefined,op))[1].role,'merchant');
assert.equal((await req('/api/trash'))[0],401);
assert.equal((await req('/api/trash?all=1',undefined,c))[0],403);
const product=(await req('/api/trash',undefined,c))[1].entries.find(x=>x.kind==='product');
assert.equal(product.label,'سر');
assert.equal((await req('/api/trash',{action:'restore',id:product.id},c2))[0],403);
assert.equal((await req('/api/trash',{action:'restore',id:product.id},c))[0],200);
assert.equal((await req('/api/me',undefined,c))[1].menu.items[1].price,1200);
assert.equal((await req('/api/trash',{action:'restore',id:product.id},c))[0],404);
// Publishing and restoring a merchant's own whole store preserves the original URL and menu.
assert.equal((await req('/api/shop',{action:'publish',menu:updated},c))[0],200);
assert.equal((await req('/api/trash',{action:'trash_store'},c))[0],200);
assert.equal((await req('/api/menu/alrukn'))[0],404);
assert.equal((await req('/api/me',undefined,c))[1].storeTrashed,true);
assert.equal((await req('/api/shop',{action:'save',menu:updated},c))[0],409);
const ownBin=(await req('/api/trash?kind=store',undefined,c))[1].entries;
assert.equal(ownBin.length,1);
assert.equal((await req('/api/trash',{action:'restore',id:ownBin[0].id},c))[0],200);
assert.equal((await req('/api/menu/alrukn'))[1].menu.items[0].price,2599);
// Full delegates can manage other accounts and staff, but the owner cannot be demoted, replaced or archived.
assert.equal((await req('/api/admin/staff',{email:'full@test.invalid',role:'full'},ca))[0],200);
const cf=await auth('full@test.invalid');
assert.equal((await req('/api/me',undefined,cf))[1].role,'full');
assert.equal((await req('/api/admin/staff',{email:'admin@test.invalid',role:'remove'},cf))[0],400);
assert.equal((await req('/api/admin/staff',{email:'admin@test.invalid',role:'reader'},cf))[0],400);
assert.equal((await req('/api/trash',{action:'trash_account',email:'admin@test.invalid'},cf))[0],403);
assert.equal((await req('/api/trash',{action:'trash_account'},ca))[0],403);
assert.equal((await req('/api/admin/staff',{email:'two@test.invalid',role:'operator'},cf))[0],200);
assert.equal((await req('/api/me',undefined,c2))[1].role,'operator');
const staffBin=(await req('/api/trash?all=1&kind=staff',undefined,cf))[1].entries;
const revoked=staffBin.find(x=>x.label==='operator@test.invalid');assert.ok(revoked);
assert.equal((await req('/api/trash',{action:'restore',id:revoked.id},cf))[0],200);
assert.equal((await req('/api/me',undefined,op))[1].role,'operator');
assert.equal((await req('/api/trash?all=1&kind=staff',undefined,op))[1].entries.length,0);
// Account trash closes all sessions and suppresses its public menu; restoration requires fresh email proof.
assert.equal((await req('/api/admin',{id:secondId,suspended:false},cf))[0],200);
assert.equal((await req('/api/menu/shop-two'))[0],200);
assert.equal((await req('/api/trash',{action:'trash_account',email:'two@test.invalid'},op))[0],403);
assert.equal((await req('/api/trash',{action:'trash_account',email:'two@test.invalid'},cf))[0],200);
assert.equal((await req('/api/me',undefined,c2))[0],401);
assert.equal((await req('/api/menu/shop-two'))[0],404);
sqlite.prepare('DELETE FROM otp').run();
assert.equal((await req('/api/auth/request',{email:'two@test.invalid'}))[0],200);
const deletedCode=sent.at(-1).text.match(/\d{6}/)[0];
assert.equal((await req('/api/auth/verify',{email:'two@test.invalid',code:deletedCode}))[0],403);
const accountBin=(await req('/api/trash?all=1&kind=account',undefined,cf))[1].entries;
assert.equal(accountBin.length,1);assert.equal(accountBin[0].label,'two@test.invalid');
assert.equal((await req('/api/trash',{action:'restore',id:accountBin[0].id},op))[0],403);
assert.equal((await req('/api/trash',{action:'restore',id:accountBin[0].id},ca))[0],200);
assert.equal((await req('/api/menu/shop-two'))[0],200);
assert.equal((await req('/api/me',undefined,c2))[0],401);
const c2Fresh=await auth('two@test.invalid');assert.equal((await req('/api/me',undefined,c2Fresh))[1].menu.slug,'shop-two');
assert.equal((await req('/api/trash',{action:'trash_account'},c2Fresh))[0],200);
assert.equal((await req('/api/menu/shop-two'))[0],404);
assert.equal((await req('/api/shop',{action:'unpublish',menu:updated},c))[0],200);
assert.equal((await req('/api/auth/logout',{},c))[0],200);
assert.equal((await req('/api/me',undefined,c))[0],401);
assert.equal((await req('/api/menu/alrukn'))[0],404);
console.log('PASS: mail outage/retry, OTP single use, sessions, origin, draft/public isolation, ownership, admin suspension, unpublish, verified roster, scoped roles, audit, live-session revocation, owner invariants, and reversible shop/product/staff/account deletion.');

// Platform-managed import: deployer configuration only, no merchant login,
 // full item count, remains private, and cannot overwrite a later edit.
const sampleImport={name:'مسودة اختبار',slug:'managed-import-test',wa:'',items:Array.from({length:49},(_,i)=>({id:'dish-'+i,name:'صنف '+i,price:100*i}))};
assert.equal((await req('/api/admin/shop',{action:'save',owner:'regular-new@test.invalid',menu:sampleImport},ca))[0],400);
env.INITIAL_STORE_DRAFT=JSON.stringify({...sampleImport,categories:['قائمة الطعام'],items:sampleImport.items.map(x=>[x.name,x.price,0])});
assert.equal((await req('/api/status'))[1].initialDataReady,true);
assert.equal((await req('/api/status'))[1].initialDataReady,true);
assert.equal(sqlite.prepare("SELECT count(*) AS n FROM platform_events WHERE operation='store_import'").get().n,1);
const managedAdminRow=(await req('/api/admin',undefined,ca))[1].shops.find(r=>r.slug===sampleImport.slug);
assert.equal(managedAdminRow.managed,1);
assert.equal(managedAdminRow.owner,null);
const managedEditPath='/api/admin/shop?id='+managedAdminRow.id;
const outside=await auth('managed-outsider@test.invalid');
assert.equal((await req(managedEditPath,undefined,outside))[0],403);
const imported=(await req(managedEditPath,undefined,ca))[1];
assert.equal(imported.itemLimit,60);assert.equal(imported.menu.items.length,49);assert.equal(imported.live,false);
assert.equal((await req('/api/menu/'+sampleImport.slug))[0],404);
assert.equal((await req('/api/admin/shop',{id:managedAdminRow.id,action:'publish',menu:imported.menu},ca))[0],400);
const modified={...imported.menu,name:'مسودة بعد التعديل',items:imported.menu.items.slice(1)};
assert.equal((await req('/api/admin/shop',{id:managedAdminRow.id,action:'save',menu:modified},ca))[0],200);
const bins=(await req('/api/trash?all=1&kind=product',undefined,ca))[1];
const removedTest=(bins.entries||[]).find(r=>r.shop_id===managedAdminRow.id);
assert.ok(removedTest);
assert.equal((await req('/api/trash',{action:'restore',id:removedTest.id},ca))[0],200);
assert.equal((await req('/api/status'))[1].initialDataReady,true);
const after=(await req(managedEditPath,undefined,ca))[1];
assert.equal(after.menu.name,modified.name);assert.equal(after.menu.items.length,49);assert.equal(after.live,false);
console.log('PASS: managed 49-item import, access control, idempotence, draft-only state, and product restore.');
