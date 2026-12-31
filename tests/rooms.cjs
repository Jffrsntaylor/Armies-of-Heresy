"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {DatabaseSync}=require("node:sqlite");
const {readFileSync}=require("node:fs");
const {resolve}=require("node:path");

// Adapt the small D1 statement interface to a temporary SQLite database.
function fixture(t){
  const db=new DatabaseSync(":memory:");
  db.exec(readFileSync(resolve(__dirname,"../rooms/drizzle/0000_rooms.sql"),"utf8"));
  t.after(()=>db.close());
  const DB={
    prepare(sql){
      const st=db.prepare(sql);
      return {bind:(...args)=>({run:()=>({meta:st.run(...args)}),first:()=>st.get(...args)})};
    },
    batch(statements){return statements.map(s=>s.run());}
  };
  const room="f".repeat(64),snapshot="z".repeat(80);
  async function call(device,op,data={}){
    const {default:worker}=await import("../rooms/worker.mjs");
    const request=new Request("https://rooms.test/v1",{method:"POST",
      body:JSON.stringify({room,device:device.repeat(64),op,rev:1,...data})});
    const response=await worker.fetch(request,{DB});
    return {status:response.status,...await response.json()};
  }
  const create=()=>call("a","create",{seat:0,count:3,turn:0,locked:false,snapshot});
  const write=(device,rev,turn,locked=false)=>call(device,"write",{rev,turn,locked,snapshot});
  return {create,call,db,write,snapshot};
}

test("Only one simultaneous seat claim wins. Host covers unclaimed armies and can free a seat.",async t=>{
  const {create,call,write}=fixture(t);
  const first=await create();
  assert.equal(first.status,200);assert.equal(first.owner,true);
  assert.equal((await create()).status,409);
  const claims=await Promise.all(["b","c"].map(d=>call(d,"claim",{seat:1})));
  assert.deepEqual(claims.map(x=>x.status).sort(),[200,409]);
  const commander=claims[0].seat===1?"b":"c";
  assert.equal((await call(commander,"claim",{seat:2})).status,409);
  assert.equal((await write(commander,1,1)).status,403);
  assert.equal((await write("a",1,1)).write,false);
  assert.equal((await write("a",2,2)).status,403);
  assert.equal((await call("d","release",{rev:2,seat:1})).status,403);
  assert.equal((await call("a","release",{rev:2,seat:0})).status,403);
  assert.equal((await call("a","release",{rev:2,seat:1})).write,true);
  assert.equal((await write(commander,2,0)).status,403);
  assert.equal((await write("a",2,0)).rev,3);
});

test("Conflicting orders never overwrite the new revision. Mid-battle seats are locked.",async t=>{
  const {create,write,call,snapshot}=fixture(t);
  await create();
  const results=await Promise.all([write("a",1,1,true),write("a",1,1,true)]);
  assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
  assert.equal((await call("b","claim",{rev:2,seat:1})).status,409);
  assert.equal((await call("b","read")).snapshot,snapshot);
  assert.equal((await call("b","read",{rev:2})).snapshot,null);
  assert.equal((await write("a",2,1)).rev,3);
  assert.equal((await call("b","claim",{rev:3,seat:1})).write,true);
  assert.equal((await call("b","release",{rev:3,seat:1})).seat,-1);
});

test("Invalid updates, room deletion and expiry",async t=>{
  const {create,call,db,write}=fixture(t);
  await create();
  assert.equal((await write("a",1,7)).status,400);
  assert.equal((await call("a","write",{turn:1,locked:false,snapshot:"x".repeat(700001)})).status,400);
  assert.equal((await call("b","close")).status,403);
  assert.equal((await call("a","close")).closed,true);
  assert.equal((await call("a","read")).status,404);
  await create();db.exec("UPDATE rooms SET expires=0");
  assert.equal((await call("a","read")).status,404);
  assert.equal((await write("a",1,0)).status,404);
  assert.equal((await create()).status,200);
});
