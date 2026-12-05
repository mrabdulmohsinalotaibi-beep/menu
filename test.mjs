import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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
for(const label of ['أنشئ قائمة الطعام','ابدأ إعداد قائمة الطعام ببريدك','انشر قائمة الطعام','منيو الذات'])assert.ok(html.includes(label),label);
assert.ok(!html.includes('منيوك'));
assert.match(html,/<img src="\/brand\/menu.png"/);
assert.match(home.headers.get('content-security-policy'),/font-src 'self'/);
assert.equal((await req('/api/status'))[1].emailConfigured,true);
broken=true;assert.equal((await req('/api/auth/request',{email:'one@test.invalid'}))[0],503);assert.equal(sqlite.prepare('SELECT count(*) c FROM otp').get().c,0);assert.equal(sqlite.prepare('SELECT count(*) c FROM sessions').get().c,0);broken=false;
const c=await auth('one@test.invalid'),c2=await auth('two@test.invalid'),ca=await auth('admin@test.invalid');
assert.equal((await req('/api/me',undefined,c))[1].email,'one@test.invalid');
const menu={name:'مطعم ركن',slug:'alrukn',wa:'0500000000',items:[{name:'برغر',price:2400,id:'item-a',qty:9},{name:'سر',price:1200,id:'hidden-a',hidden:true}]};
assert.equal((await req('/api/shop',{action:'save',menu},c,'https://other.invalid'))[0],403);
assert.equal((await req('/api/shop',{action:'save',menu},c))[0],200);
assert.equal((await req('/api/menu/alrukn'))[0],404);
assert.equal((await req('/api/shop',{action:'publish',menu},c))[0],200);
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
assert.equal((await req('/api/shop',{action:'unpublish',menu},c))[0],200);
assert.equal((await req('/api/auth/logout',{},c))[0],200);
assert.equal((await req('/api/me',undefined,c))[0],401);
assert.equal((await req('/api/menu/alrukn'))[0],404);
console.log('PASS: mail outage/retry, OTP single use, sessions, origin, draft/public isolation, ownership, admin suspension, unpublish.');
