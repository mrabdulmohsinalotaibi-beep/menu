// A single SQLite Durable Object gives atomic OTP consumption and globally unique shop slugs.
export class MenuStore {
  constructor(ctx){this.storage=ctx.storage;this.sql=ctx.storage.sql;for(const s of SCHEMA.split(';'))if(s.trim())this.sql.exec(s)}
  execute(query,args){const cursor=this.sql.exec(query,...args);const results=cursor.toArray();return {results,meta:{changes:cursor.rowsWritten}}}
  async fetch(r){
    try{const q=await r.json();
      if(q.batch)return Response.json(this.storage.transactionSync(()=>q.batch.map(p=>this.execute(p.query,p.args))));
      return Response.json(this.execute(q.query,q.args));
    }catch(err){return Response.json({error:String(err)},{status:500})}
  }
}
function bindStorage(env){
 const stub=env.STORE.get(env.STORE.idFromName('menu-db-v1'));
 async function call(input){const r=await stub.fetch('https://store.internal/sql',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input)});const d=await r.json();if(!r.ok)throw Error(d.error);return d}
 return {prepare:query=>({bind:(...args)=>{const p={query,args};return {payload:p,all:()=>call(p),run:()=>call(p),first:async()=> (await call(p)).results[0]??null}}}),batch:p=>call({batch:p.map(x=>x.payload)})};
}
