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
    const {default:worker}=await import(process.env.ROOM_BUNDLE||"../rooms/worker.mjs");
    const request=new Request("https://rooms.test/v1",{method:"POST",
      body:JSON.stringify({room,device:device.repeat(64),op,rev:1,...data})});
    const response=await worker.fetch(request,{DB});
    return {status:response.status,...await response.json()};
  }
  const create=()=>call("a","create",{seat:0,count:3,turn:0,locked:false,snapshot});
  const write=(device,rev,turn,locked=false)=>call(device,"write",{rev,turn,locked,snapshot});
  return {create,call,db,write,snapshot};
}

test("Fog locks directly into personal maps and resolves orders only for the acting commander",async t=>{
  const {call,snapshot,write}=fixture(t);
  const F=require("../campaign-fog.js"),W=require("../campaign-wire.js"),S=require("../campaign-state.js");
  const D=require("../campaign-data.js"),B=require("../battle-units.js");
  global.window={catalogues:{}};
  require((process.env.PUBLIC_BUILD?"../dist/site/data/":"../data/")+"fifth.js");
  const db=window.catalogues.fifth,room="f".repeat(64),c=D.preset(db,"fifth");
  c.fog=true;
  // Each fleet is the sole source of sight when the other one departs.
  for(const u of c.units.filter(u=>u.player==="p1"))D.place(u,null,"p1f0");
  const s=S.create(c);
  for(const p of s.players){
    const cards=new Map(B.build(db,p.roster).map(u=>[u.id,u.key]));
    for(const u of s.units.filter(u=>u.player===p.id))u.purchase=cards.get(u.source);
    p.roster.units=p.roster.units.map(u=>({key:u.key,box:"card-"+p.id+"-"+u.key}));
  }
  const map=async(res,viewer)=>{
    assert.equal(res.status,200);
    assert.deepEqual(Object.keys(res.snapshot),["fog"]);
    const packet=await W.unwrap(room,"view."+res.rev,res.snapshot.fog);
    assert.equal(packet.state.viewer,viewer);
    F.validateView(packet.state);
    return packet;
  };
  const setup={lobby:true,blind:true,deployment:true,seat:0,count:2,turn:0,locked:false,snapshot,
    plans:[snapshot,snapshot],fog:await W.wrap(room,"initial",s)};
  assert.equal((await call("a","create",setup)).referee,true);
  assert.equal((await call("b","claim",{seat:1})).rev,2);
  const ready=async(device,seat,rev)=>call(device,"muster",{rev,seat,ready:true,payload:snapshot,
    force:await W.wrap(room,"force."+seat+"."+(rev+1),F.seat(s,seat))});
  assert.equal((await ready("a",0,2)).rev,3);
  const blind=(await call("b","read")).snapshot;
  assert.equal(blind.fog,undefined);
  assert.deepEqual(blind.entries[0],{hidden:true,chosen:true,ready:true});
  const lock=await ready("b",1,3);
  assert(lock.lobby&&lock.fog);
  await map(lock,"p1");
  const spectator=await map(await call("c","read"),null);
  assert.deepEqual(spectator.state.fleets,[]);
  assert.deepEqual(spectator.state.units,[]);
  assert.equal((await call("b","launch",{rev:4})).status,403);
  const launched=await map(await call("a","launch",{rev:4}),"p0");
  assert(launched.state.fleets.some(f=>f.player==="p1"));
  assert.equal((await write("a",5,1)).status,403);
  const move=async(device,rev,to)=>call(device,"order",{rev,order:await W.wrap(room,"order."+rev,{type:"move",fleet:"p0f0",to})});
  assert.equal((await move("b",5,"w0")).status,403);
  const gone=await map(await move("a",5,"w0"),"p0");
  assert(!gone.state.fleets.some(f=>f.player==="p1"));
  assert(gone.state.lastSeen.some(r=>r.id==="p1f0"&&r.world==="w1"&&!r.cleared&&r.round===1&&r.turn==="p0"));
  assert.deepEqual((await map(await call("a","read"),"p0")).state.lastSeen,gone.state.lastSeen);
  assert.deepEqual((await map(await call("c","read"),null)).state.lastSeen,[]);
  const rival=await map(await call("b","read"),"p1");
  assert(rival.state.lastSeen.some(r=>r.id==="p0f0"&&r.world==="w1"&&r.cleared));
  assert(!rival.state.lastSeen.some(r=>r.world==="w0"));
  assert(!rival.state.units.some(u=>u.player==="p0"));
  assert.deepEqual(rival.state.players[0].roster.units,[]);
  assert.equal((await move("a",5,"w1")).status,409);
  const contact=await map(await move("a",6,"w1"),"p0");
  assert.deepEqual(contact.state.lastSeen,[]);
  assert(contact.state.fleets.some(f=>f.player==="p1"));
  const battle=await map(await call("a","battle",{rev:7,encounter:snapshot}),"p0");
  assert.equal(battle.encounter,snapshot);
  const probe=async(device,rev,fleet,to)=>call(device,"order",{rev,
    order:await W.wrap(room,"order."+rev,{type:"probe",fleet,to})});
  assert.equal((await probe("a",8,"p0f0","w2")).status,403);
  assert.equal((await map(await call("b","read"),"p1")).encounter,null);
  assert.equal((await move("a",8,"w0")).status,403);
  assert.equal((await call("a","battle",{rev:8,encounter:null})).rev,9);
  await map(await call("b","release",{rev:9,seat:1}),null);
  await map(await call("a","order",{rev:10,order:await W.wrap(room,"order.10",{type:"end"})}),"p1");
  await map(await call("c","claim",{rev:11,seat:1}),"p1");
  const host=await call("a","read");
  assert.equal(host.write,false);
  await map(host,"p0");
  const left=await map(await call("c","order",{rev:12,
    order:await W.wrap(room,"order.12",{type:"move",fleet:"p1f0",to:"w0"})}),"p1");
  assert(left.state.lastSeen.some(r=>r.player==="p0"&&r.turn==="p1"));
  const freed=await map(await call("c","release",{rev:13,seat:1}),null);
  assert.deepEqual(freed.state.lastSeen,[]);
  const covered=await map(await call("a","read"),"p1");
  assert.deepEqual(covered.state.lastSeen,left.state.lastSeen);
  const recovered=await map(await call("b","claim",{rev:14,seat:1}),"p1");
  assert.deepEqual(recovered.state.lastSeen,left.state.lastSeen);
  const own=await map(await call("a","read"),"p0");
  assert(own.state.lastSeen.some(r=>r.player==="p1")&&own.state.lastSeen.every(r=>r.player!=="p0"));
  assert.equal((await probe("a",15,"p0f0","w0")).status,403);
  assert.equal((await probe("b",15,"p1f0","w3")).error,"order");
  assert.equal((await probe("b",15,"p0f0","w0")).error,"order");
  const roll=t.mock.method(Math,"random",()=>.5);
  const result=await map(await probe("b",15,"p1f0","w1"),"p1");
  assert.equal(result.state.log.at(-1).probeRoll,4);
  assert.equal(result.state.ap,recovered.state.ap-1);
  assert.equal(result.state.scans[0].world,"w1");
  assert.equal(result.state.scans[0].fleets,1);
  assert.deepEqual(result.state.sight,recovered.state.sight);
  assert.deepEqual(result.state.fleets,recovered.state.fleets);
  assert.equal((await probe("b",15,"p1f0","w1")).status,409);
  assert.deepEqual((await map(await call("b","read"),"p1")).state,result.state);
  assert.deepEqual((await map(await call("a","read"),"p0")).state,{...own.state,ap:own.state.ap-1});
  assert.deepEqual((await map(await call("c","read"),null)).state.scans,[]);
  roll.mock.mockImplementation(()=>.75);
  const forged=await W.wrap(room,"order.16",{type:"probe",fleet:"p1f0",to:"w1",die:1,probeRoll:1});
  const lost=await map(await call("b","order",{rev:16,order:forged}),"p1");
  const entry=lost.state.log.at(-1);
  assert.equal(entry.probeRoll,5);
  assert.match(entry.text,/Shot down/);
  assert.deepEqual(lost.state,{...result.state,ap:result.state.ap-1,log:[...result.state.log,entry]});
  assert.equal((await call("b","order",{rev:16,order:forged})).status,409);
  assert.equal(roll.mock.callCount(),2);
  assert.deepEqual((await map(await call("b","read"),"p1")).state,lost.state);
  const defended=(await map(await call("a","read"),"p0")).state;
  assert.match(defended.log.pop().text,/shot down an enemy probe/i);
  assert.deepEqual(defended,{...own.state,ap:own.state.ap-2});
  assert.deepEqual((await map(await call("c","read"),null)).state.log,[]);
});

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

test("Hidden orders and starting positions stay off other devices until the last Ready locks the room",async t=>{
  const {call,snapshot}=fixture(t);
  const start={turn:0,locked:false,snapshot};
  const plans=["a".repeat(100),"b".repeat(100)],orders=["c".repeat(100),"d".repeat(100)];
  const create={...start,lobby:true,deployment:true,blind:true,count:2,seat:0};
  assert.equal((await call("a","create",create)).status,400);
  assert.equal((await call("a","create",{...create,plans})).blind,true);
  const check=(r,seat)=>{
    assert.equal(r.status,200);
    assert.equal(r.snapshot.revealed,false);
    for(const [i,plan] of plans.entries()){
      if(i===seat){assert.equal(r.snapshot.plans[i],plan);continue;}
      assert.equal(r.snapshot.plans[i],null);
      assert.deepEqual(Object.keys(r.snapshot.entries[i]).sort(),["chosen","hidden","ready"]);
      assert(!JSON.stringify(r).includes(plan));
      assert(!JSON.stringify(r).includes(orders[i]));
    }
  };
  const pick=(seat,rev,ready)=>call(seat?"b":"a","muster",{seat,rev,ready,payload:orders[seat]});
  check(await call("c","read",{rev:0}),-1);
  check(await pick(0,1,true),0);
  check(await call("b","claim",{seat:1,rev:2}),1);
  check(await pick(1,3,false),1);
  check(await call("a","read"),0);
  check(await call("c","read"),-1);
  assert.equal((await call("a","launch",{...start,rev:4})).error,"waiting");
  assert.equal((await call("a","reveal",{rev:4})).status,403);
  check(await pick(0,4,false),0);
  check(await pick(1,5,true),1);
  const revealed=await pick(0,6,true);
  for(const result of [revealed,await call("b","read"),await call("c","read")]){
    assert.equal(result.snapshot.revealed,true);
    assert.deepEqual(result.snapshot.plans,plans);
    assert.deepEqual(result.snapshot.entries.map(e=>e.payload),orders);
  }
  assert.equal((await pick(1,7,false)).status,409);
  assert.equal((await call("a","release",{seat:1,rev:7})).status,409);
  assert.equal((await call("a","launch",{...start,rev:7})).lobby,false);
});

test("Open seats require explicit host coverage, and releasing a seat discards its private order",async t=>{
  const {call,snapshot}=fixture(t);
  const start={turn:0,locked:false,snapshot};
  await call("a","create",{...start,lobby:true,deployment:true,blind:true,count:3,seat:1,plans:[snapshot,snapshot,snapshot]});
  const claim=await call("b","claim",{seat:0});
  assert.equal(claim.snapshot.plans[1],null);
  const order={payload:"q".repeat(100),ready:true};
  await call("a","muster",{...order,seat:1,rev:2});
  assert.equal((await call("a","reveal",{rev:3})).error,"waiting");
  const unfilled=await call("b","muster",{...order,seat:0,rev:3});
  assert.equal(unfilled.snapshot.revealed,false);
  assert.equal((await call("b","reveal",{rev:4})).status,403);
  assert.equal((await call("a","launch",{...start,rev:4})).error,"waiting");
  const free=await call("a","release",{seat:0,rev:4});
  assert.deepEqual(free.snapshot.entries[0],{hidden:true,chosen:false,ready:false});
  assert.equal(free.snapshot.revealed,false);
  const cover=await call("a","reveal",{rev:5});
  assert.equal(cover.snapshot.entries[0],null);
  assert.equal(cover.snapshot.revealed,true);
  assert.equal((await call("c","claim",{seat:0,rev:6})).status,409);
  assert.equal((await call("a","launch",{...start,rev:6})).lobby,false);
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
