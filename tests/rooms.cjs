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

test("Lobby isolates lists by seat, requires confirmation, and locks them at host launch",async t=>{
  const {call,snapshot,write}=fixture(t);
  const start={turn:0,locked:false,snapshot};
  const created=await call("a","create",{...start,lobby:true,count:3,seat:1});
  assert.equal(created.lobby,true);assert.equal(created.host,1);assert.equal(created.write,false);
  const joined=await call("b","claim",{seat:0});
  assert.equal(joined.rev,2);assert.equal(joined.seat,0);
  assert.equal(joined.snapshot.base,snapshot);
  assert.equal((await call("a","launch",{...start,rev:2})).error,"waiting");
  assert.equal((await write("b",2,0)).status,403);
  for(const device of ["a","c"])assert.equal((await call(device,"muster",{seat:0,rev:2,payload:snapshot})).status,403);
  assert.equal((await call("b","muster",{seat:0,rev:2,payload:"x".repeat(250001)})).status,400);
  const picked=await call("b","muster",{seat:0,rev:2,payload:"r".repeat(80)});
  assert.equal(picked.rev,3);
  assert.deepEqual(picked.snapshot.entries[0],{rev:3,payload:"r".repeat(80)});
  assert.equal((await call("b","launch",{...start,rev:3})).status,403);
  assert.equal((await call("a","launch",{...start,rev:2})).status,409);
  const live=await call("a","launch",{...start,rev:3});
  assert.equal(live.lobby,false);assert.equal(live.rev,4);assert.equal(live.write,false);
  assert.equal((await call("b","read")).snapshot,snapshot);
  assert.equal((await call("b","muster",{seat:0,rev:4,payload:snapshot})).status,403);
  assert.equal((await call("a","launch",{...start,rev:4})).status,403);
  assert.equal((await write("b",4,1)).status,200);
});

test("Deployment waits for both players, including the host. Unready and new claims block launch.",async t=>{
  const {call,snapshot}=fixture(t);
  const game={turn:0,locked:false,snapshot};
  const start=rev=>call("a","launch",{...game,rev});
  const save=(device,seat,rev,ready)=>call(device,"muster",{seat,rev,payload:snapshot,ready});
  await call("a","create",{...game,lobby:true,deployment:true,count:3,seat:0});
  assert.equal((await start(1)).error,"waiting");
  await call("b","claim",{seat:1});
  assert.equal((await save("b",1,2,undefined)).error,"upgrade");
  assert.equal((await save("b",0,2,true)).status,403);
  assert.equal((await save("c",2,2,true)).status,403);
  const choice=await save("b",1,2,false);
  assert.equal(choice.snapshot.entries[1].ready,false);
  assert.equal((await start(3)).error,"waiting");
  await save("b",1,3,true);
  assert.equal((await start(4)).error,"waiting");
  await save("a",0,4,true);
  assert.equal((await save("b",1,5,true)).status,409);
  await save("b",1,5,false);
  assert.equal((await start(5)).status,409);
  assert.equal((await start(6)).error,"waiting");
  await save("b",1,6,true);
  const release=await call("a","release",{seat:1,rev:7});
  assert.equal(release.snapshot.entries[1],null);
  await call("c","claim",{seat:1,rev:8});
  assert.equal((await start(9)).error,"waiting");
  await save("c",1,9,true);
  assert.equal((await start(10)).lobby,false);
  assert.equal((await save("c",1,11,false)).status,403);
});

test("Concurrent lobby choices retry without replacing another army. Releasing a seat removes its selection.",async t=>{
  const {call,snapshot}=fixture(t);
  await call("a","create",{lobby:true,count:3,seat:0,turn:0,locked:false,snapshot});
  await call("b","claim",{seat:1});await call("c","claim",{seat:2,rev:2});
  const pick=(seat,rev)=>call(seat===1?"b":"c","muster",{seat,rev,payload:String(seat).repeat(80)});
  const results=await Promise.all([pick(1,3),pick(2,3)]);
  assert.deepEqual(results.map(x=>x.status).sort(),[200,409]);
  const both=await pick(results[0].status===409?1:2,4);
  assert.equal(both.snapshot.entries[1].payload,"1".repeat(80));
  assert.equal(both.snapshot.entries[2].payload,"2".repeat(80));
  const released=await call("a","release",{seat:1,rev:5});
  assert.equal(released.snapshot.entries[1],null);
  assert.equal(released.snapshot.entries[2].payload,"2".repeat(80));
  assert.equal((await call("b","muster",{seat:1,rev:6,payload:snapshot})).status,403);
  assert.equal((await call("d","claim",{seat:1,rev:6})).snapshot.entries[1],null);
});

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
