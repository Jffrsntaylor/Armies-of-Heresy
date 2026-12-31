"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const S=require("../campaign-state.js");
const L=require("../campaign-logistics.js");
const H=require("../campaign-support.js");
const D=require("../campaign-data.js");
global.window={catalogues:{}};
for(const game of ["fifth","hh","tow"])
  require((process.env.PUBLIC_BUILD?"../dist/site/data/":"../data/")+game+".js");
const {fifth}=window.catalogues;
const save=s=>JSON.parse(JSON.stringify(s));
const unit=(s,id)=>s.units.find(u=>u.id===id);
const cargo=(s,id)=>s.units.filter(u=>u.fleet===id&&u.remaining);
const flagship="p0f0",other="p1f0";
const end={type:"end"},enable={type:"enable"};
const reserve={type:"dispatch",unit:"p0u4",world:"w0",fleet:null};
const recall={type:"recall",unit:"p0u4"};
const move=(fleet,to)=>({type:"move",fleet,to});
const repair={type:"repair",fleet:flagship};
const win={type:"space",fleet:flagship,enemy:other,tactic:"intercept",counter:"broadside",die:6,other:1};
function draft(){
  const c=D.preset(fifth,"fifth",null,false);
  c.operations={start:6,income:2,delay:1};
  c.target=0;
  unit(c,reserve.unit).reserve=true;
  return c;
}
function play(s,...actions){
  for(const a of actions){
    const before=save(s);
    assert.equal(S.error(s,a),"",JSON.stringify(a));
    const next=S.apply(s,a);
    assert.deepEqual(save(s),before);
    s=save(next);
    assert(S.validate(s));
  }
  return s;
}
function invalid(s,action,reason){
  const before=save(s),error=S.error(s,action);
  assert(error,JSON.stringify(action));
  if(reason)assert.match(error,reason);
  assert.throws(()=>S.apply(s,action),{message:error});
  assert.deepEqual(save(s),before);
}

test("operations start with a separate off-board Guard reserve and no bonus on the opening turn",()=>{
  const c=draft(),s=S.create(c);
  assert.equal(unit(c,reserve.unit).remaining,20);
  const levy=unit(s,reserve.unit);
  assert.deepEqual([levy.name,levy.max,levy.remaining,levy.world,levy.fleet],["Conscripts",20,0,"w0",null]);
  assert.equal(cargo(s,flagship).length,6);
  assert(!S.ground(s,"w0","p1").own.length);
  assert.equal(s.worlds[0].site,"none");
  assert.deepEqual(s.players.map(p=>p.rp),[6,6]);
  assert.deepEqual(play(s,end).players.map(p=>p.rp),[6,6]);
  invalid(s,{type:"replace",unit:levy.id},/convoy/);
  for(const type of ["land","embark"])invalid(s,{type,fleet:flagship,units:[levy.id]});
  for(const u of c.units)if(u.player==="p0")u.reserve=true;
  assert.throws(()=>S.create(c),/Deploy at least one/);
});

test("a legacy campaign adds operations once at zero AP without moving or healing either army",()=>{
  const c=D.preset(fifth,"fifth",null,false);
  c.actions=1;c.target=0;c.units[0].remaining=3;
  c.units[0].damage={status:[],damage:{0:1,1:1}};
  const classic=play(S.create(c),end,end,move(flagship,"w1"));
  assert.equal(classic.ap,0);
  assert.equal(classic.operations,undefined);
  const s=play(classic,enable);
  assert.equal(s.ap,0);
  assert.equal(s.round,2);
  assert.deepEqual(s.operations,{start:6,income:2,delay:1,since:2});
  assert.deepEqual(s.units,classic.units);
  assert.deepEqual(s.fleets,classic.fleets);
  assert.equal(s.worlds[0].site,"depot");
  assert.equal(s.relics.length,1);
  assert.deepEqual(s.players.map(p=>p.rp),[6,6]);
  assert.deepEqual(play(s,end).players.map(p=>p.rp),[6,6]);
  assert.deepEqual(play(s,end,end).players.map(p=>p.rp),[9,6]);
  invalid(s,enable,/already/);
  invalid(S.create(c),reserve,/operations/);
  invalid(S.create(c),recall,/operations/);
  assert.equal(L.refit(classic,classic.fleets[0]),0);
  assert.equal(L.cost(classic,classic.units[0]),0);
});

test("each commander collects income and deliveries on their own turn, including separate fleet arrivals",()=>{
  const c=draft();
  c.worlds[0].site="depot";
  c.worlds[1].site="depot";c.worlds[1].owner="p0";
  unit(c,"p1u0").reserve=true;
  const s=S.create(c);
  const a=play(s,reserve);
  assert.equal(a.ap,s.ap-1);
  assert.equal(a.players[0].rp,4);
  assert.deepEqual(a.convoys,[{unit:reserve.unit,world:"w0",fleet:null,arrival:2,cost:2}]);
  invalid(a,reserve,/transit/);
  const b=play(a,end,{...reserve,unit:"p1u0",world:"w3",fleet:other});
  assert.equal(b.players[1].rp,4);
  const first=play(b,end);
  assert.equal(unit(first,reserve.unit).remaining,20);
  assert(!unit(first,reserve.unit).reserve);
  assert.equal(S.ground(first,"w0","p1").own.length,1);
  assert.equal(first.convoys.length,1);
  assert.deepEqual(first.players.map(p=>p.rp),[8,4]);
  const second=play(first,end);
  assert.equal(unit(second,"p1u0").world,null);
  assert.equal(unit(second,"p1u0").fleet,other);
  assert.equal(unit(second,"p1u0").remaining,1);
  assert.equal(second.players[1].rp,6);
  assert.equal(second.convoys.length,0);
  assert.equal(second.ap,s.actions);
});

test("a blockade holds inbound troops and prevents new dispatches, then a reopened route admits them",()=>{
  const s=S.create(draft());
  const block=play(s,reserve,end,move(other,"w2"),move(other,"w0"),end);
  assert.equal(block.round,2);
  assert.equal(block.convoys.length,1);
  assert.match(block.log.at(-1).text,/held/);
  assert.equal(unit(block,reserve.unit).remaining,0);
  assert(!L.secure(block,"w0","p0"));
  const abandoned=play(block,recall);
  assert.equal(abandoned.players[0].rp,8);
  invalid(abandoned,reserve,/route/);
  const clear=play(block,win);
  assert.equal(unit(clear,reserve.unit).remaining,0);
  const arrived=play(clear,end,end);
  assert.equal(arrived.convoys.length,0);
  assert.equal(unit(arrived,reserve.unit).remaining,20);
  assert.equal(arrived.players[0].rp,8);
});

test("a relocated fleet cannot teleport incoming troops, and a returning ship receives them next turn",()=>{
  const a={...reserve,fleet:flagship},s=S.create(draft());
  const pending=play(s,a,move(flagship,"w1"),end,end);
  assert.equal(pending.convoys[0].arrival,2);
  assert.equal(unit(pending,a.unit).remaining,0);
  assert.match(L.blocker(pending,pending.convoys[0],"p0"),/receiving fleet/);
  const result=play(pending,move(flagship,"w0"),end,end);
  assert.equal(result.convoys.length,0);
  assert.equal(unit(result,a.unit).fleet,flagship);
  assert.equal(unit(result,a.unit).remaining,20);
  assert.match(result.log.at(-1).text,/arrived aboard Resolute/);
});

test("convoys wait for the configured delay, refund exact RP across forge changes and respect the deadline",()=>{
  const c=draft();
  c.operations.delay=2;c.roundLimit=3;
  c.worlds[0].site="forge";
  const s=S.create(c),sent=play(s,reserve);
  assert.equal(sent.convoys[0].arrival,3);
  assert.equal(sent.convoys[0].cost,1);
  const incoming=play(sent,end,end);
  assert.equal(unit(incoming,reserve.unit).remaining,0);
  assert.equal(play(incoming,end,end).convoys.length,0);
  const held=play(sent,end,move(other,"w2"),move(other,"w0"),end);
  assert.equal(L.cost(held,unit(held,reserve.unit)),2);
  const cancelled=play(held,recall);
  assert.equal(cancelled.players[0].rp,8);
  assert.equal(cancelled.ap,s.actions-1);
  invalid(cancelled,recall);
  invalid(cancelled,reserve,/after the campaign ends/);
  invalid(play(cancelled,end,end,end,end),enable,/ended/);
});

test("supply checks every controlled hop, including endpoints, and looks for alternate routes",()=>{
  const c=draft();
  D.pattern(c,"ring");
  c.worlds.forEach(w=>w.owner="p0");
  c.worlds[2].site="forge";
  const s=S.create(c);
  assert.equal(L.active(s,"w2"),true);
  D.place(unit(s,"p1u0"),"w1");
  assert.equal(L.active(s,"w2"),false); // the other route leads through an enemy fleet at w3
  s.fleets[1].hull=0;
  assert.equal(L.active(s,"w2"),true);
  assert(S.supplied(s,"w2","p0"));
  s.worlds[4].owner=null;
  assert.equal(L.active(s,"w2"),false);
  D.place(unit(s,"p1u0"),"w0");
  assert(!L.secure(s,"w0","p0"));
  assert(!L.secure(s,"w2","p0"));
  D.place(unit(s,"p1u0"),"w2");
  assert(L.secure(s,"w0","p0"));
  assert(!L.secure(s,"w2","p0"));
  s.units.find(u=>u.id==="p1u0").remaining=0;
  assert(L.secure(s,"w2","p0"));
});

test("a bastion can defend its own walls but cannot supply another planet through an occupied garrison",()=>{
  const c=draft();
  D.pattern(c,"ring");
  c.worlds[1].site="bastion";c.worlds[1].owner="p0";c.worlds[1].defence=1;
  c.worlds[2].site="depot";c.worlds[2].owner="p0";
  D.place(unit(c,"p0u1"),"w1");D.place(unit(c,"p1u1"),"w1");
  const s=S.create(c);
  assert(L.active(s,"w1"));
  assert(!L.secure(s,"w1","p0"));
  assert(!L.active(s,"w2"));
  assert.equal(S.ground(s,"w1","p1").ownBonus,3);
  assert.equal(S.ground(play(s,end),"w1","p0").enemyBonus,3);
  const result=play(s,{type:"ground",world:"w1",enemy:"p1",own:2,other:4});
  assert.equal(result.worlds[1].owner,"p0");
  assert(L.active(result,"w2"));
  s.fleets[1].world="w1";
  assert.equal(S.ground(s,"w1","p1").ownBonus,1);
  assert(!L.active(s,"w1"));
  s.fleets[1].world="w0";
  assert(!L.active(s,"w1"));
});

test("forge and relay effects benefit remote forces without stacking, and one RP is the minimum repair",()=>{
  const c=draft();
  c.worlds[1].owner="p0";
  for(const i of [0,1])c.worlds[i].site="forge";
  c.fleets[0].hull=1;
  const company=unit(c,"p0u0");
  company.remaining=1;
  const s=S.create(c);
  assert.equal(L.cost(s,company),3); // 4 of 5 models at 225 pts costs 4 RP, minus 1
  assert.equal(L.cost(s,unit(s,reserve.unit)),1);
  assert.equal(L.refit(s,s.fleets[0]),2);
  const repaired=play(s,repair,{type:"replace",unit:company.id});
  assert.equal(repaired.players[0].rp,1);
  assert.equal(unit(repaired,company.id).remaining,5);
  assert.equal(repaired.fleets[0].hull,4);
  assert.match(repaired.log.at(-1).text,/3 RP/);
  for(const i of [0,1])c.worlds[i].site="relay";
  const fleets=play(S.create(c),move(flagship,"w2"),end,move(other,"w2"),end);
  assert.equal(L.relay(fleets,"p0"),1);
  assert.deepEqual(S.space(fleets,win),{own:7,enemy:4});
  assert.equal(L.cost(fleets,{...company,max:100,remaining:93,points:5000}),7);
  assert.equal(L.cost(fleets,{...company,points:-5}),1);
  assert.equal(L.cost(fleets,{...company,remaining:5,damage:{damage:{0:1}}}),1);
});

test("unaffordable repairs, replenishments and dispatches never spend AP or RP",()=>{
  const c=draft();
  c.operations.start=0;c.operations.income=0;
  c.fleets[0].hull=0;c.units[0].remaining=2;
  const s=S.create(c);
  for(const a of [repair,reserve,{type:"replace",unit:c.units[0].id}])invalid(s,a,/RP/);
  assert.equal(play(s,end,end).players[0].rp,0);
});

test("destroyed Pask must be dispatched, not instantly restored",()=>{
  const c=draft();
  const pask=c.units.find(u=>u.name.includes("Pask"));
  D.place(pask,"w1");D.place(unit(c,"p1u2"),"w1");
  const loss={type:"ground",world:"w1",enemy:"p1",own:3,other:0,
    losses:[{id:pask.id,remaining:0,damage:{damage:{0:1},status:[]}}]};
  const s=play(S.create(c),loss);
  assert.equal(unit(s,pask.id).remaining,0);
  assert.equal(unit(s,pask.id).world,"w0");
  invalid(s,{type:"replace",unit:pask.id},/convoy/);
  const arrived=play(s,{...reserve,unit:pask.id},end,end);
  assert.equal(arrived.players[0].rp,4);
  assert.equal(unit(arrived,pask.id).damage,null);
  assert.equal(unit(arrived,pask.id).remaining,1);
  assert.equal(unit(arrived,pask.id).source,pask.source);
});

test("invalid economies, orphaned convoys and deployed reinforcements cannot be imported",()=>{
  const s=play(S.create(draft()),reserve);
  for(const change of [
    s=>s.operations.start=31,s=>s.operations.income=11,s=>s.operations.delay=0,s=>s.operations.since=2,
    s=>s.players[0].rp=-1,s=>s.players[0].rp=2.5,s=>s.players[0].rp=3001,s=>s.players[0].rp=6,
    s=>s.worlds[0].site="unknown",s=>s.convoys.push(s.convoys[0]),s=>s.convoys=null,
    s=>s.convoys[0].unit="unknown",s=>s.convoys[0].unit="p0u0",s=>s.convoys[0].world="w9",
    s=>s.convoys[0].arrival=1,s=>s.convoys[0].arrival=4,s=>s.convoys[0].cost=25,
    s=>s.convoys[0].fleet=other,s=>s.convoys[0].fleet="ghost",
    s=>unit(s,reserve.unit).remaining=1,s=>unit(s,reserve.unit).world="w3",
    s=>unit(s,reserve.unit).reserve="yes",s=>delete s.operations
  ]){
    const copy=save(s);change(copy);
    assert.throws(()=>S.validate(copy),change.toString());
  }
  for(const extra of [{world:"w3"},{world:"w1"},{fleet:"nope"},{fleet:other},{unit:"p1u0"},{unit:"p0u0"}])
    invalid(S.create(draft()),{...reserve,...extra});
  invalid(play(s,end),recall);
  invalid(play(s,end),reserve);
});

test("classic imports reject hidden operational state, while a depleted army may opt in to recover",()=>{
  const c=D.preset(fifth,"fifth",null,false);
  const s=S.create(c);
  for(const change of [
    s=>s.relics=[],s=>s.strikes=[],s=>s.convoys=[],s=>s.players[0].rp=1,
    s=>s.fleets[0].fired=true,s=>s.units[0].reserve=true
  ]){
    const copy=save(s);change(copy);
    assert.throws(()=>S.validate(copy),change.toString());
  }
  for(const u of s.units)if(u.player==="p0"){
    u.remaining=0;u.fleet=null;u.world="w0";
  }
  assert.equal(S.validate(s),true);
  const rebuilt=play(s,enable,reserve,end,end);
  assert.equal(unit(rebuilt,reserve.unit).remaining,20);
});

test("orbital fire is target-specific, spent on engagement and lost on withdrawal or handover",()=>{
  const c=draft();
  D.addPlayer(fifth,c,D.starter(fifth,"fifth",0));
  const id="w2";
  c.worlds[2].owner="p1";c.worlds[2].defence=1;
  c.fleets[0].world=id;
  for(const key of ["p0u0","p1u0","p2u0"])D.place(unit(c,key),id);
  const strike={type:"strike",kind:"precision",fleet:flagship,enemy:"p1"};
  const fired=play(S.create(c),strike);
  assert.equal(fired.players[0].rp,4);
  assert.equal(S.ground(fired,id,"p1").ownBonus,5);
  assert.equal(S.ground(fired,id,"p2").ownBonus,2);
  invalid(fired,strike);
  const fight=play(fired,{type:"ground",world:id,enemy:"p1",own:0,other:4});
  assert.equal(fight.strikes.length,0);
  assert.equal(S.ground(fight,id,"p1").ownBonus,2);
  assert.match(fight.log.at(-1).text,/strike/i);
  assert.equal(play(fired,move(flagship,"w0")).strikes.length,0);
  const passed=play(fired,end);
  assert.equal(passed.strikes.length,0);
  assert(!passed.fleets[0].fired);
});

test("relic bearers must be deployed and a shipboard wipe drops the relic at the engagement world",()=>{
  const c=draft();D.setMode(c,"boarding");
  c.worlds[0].site="shrine";c.worlds[0].relic="Vesper banner";
  c.worlds[0].bearer=reserve.unit;
  assert.throws(()=>S.create(c),/bearer/);
  c.worlds[0].bearer="p0u0";
  const s=S.create(c);
  const a={type:"board",fleet:flagship,enemy:other,deck:"engines",own:4,other:2,
    losses:[{id:"p0u0",remaining:0}]};
  assert.equal(H.morale(s,S.board(s,a)).own,"Vesper banner");
  const result=play(s,a);
  assert.equal(result.relics[0].unit,null);
  assert.equal(result.relics[0].world,"w1");
  assert.equal(H.morale(result,S.board(result,a)).own,"");
});

for(const game of ["fifth","hh","tow"])for(const mode of ["conquest","defence","boarding"])
  test(game+" "+mode+" delays a reserve, preserves its equipment and restores it at full strength",()=>{
    const db=window.catalogues[game],c=D.preset(db,game);
    D.setMode(c,mode);
    H.defaults(c);
    c.operations.start=30;c.operations.delay=3;c.target=0;
    const u=c.units.filter(u=>u.player==="p0").at(-1);
    u.reserve=true;
    const start=S.create(c),before=save(start.players[0].roster);
    const s=play(start,{...reserve,unit:u.id},end,end,end,end);
    assert.equal(unit(s,u.id).remaining,0);
    const arrived=play(s,end,end);
    assert.equal(arrived.round,4);
    assert.deepEqual(arrived.players[0].roster,before);
    assert.equal(unit(arrived,u.id).source,u.source);
    assert.equal(unit(arrived,u.id).remaining,u.max);
  });
