"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const S=require("../campaign-state.js");
const D=require("../campaign-data.js");
const F=require("../campaign-fog.js");
const H=require("../campaign-support.js");
const B=require("../battle-units.js");
global.window={catalogues:{}};
const games=["tow","fifth","hh"];
for(const game of games)require((process.env.PUBLIC_BUILD?"../dist/site/data/":"../data/")+game+".js");

const save=s=>JSON.parse(JSON.stringify(s));
const group=(s,id="p0f0")=>s.fleets.find(f=>f.id===id);
const unit=(s,id="p0u1")=>s.units.find(u=>u.id===id);
const parent=s=>group(s,unit(s).fleet);
const end={type:"end"};
const move={type:"move",fleet:"p0f0",to:"w1"};
const pickup={...move,type:"embark-move",units:["p0u1"]};
const split={type:"split",fleet:"p0f0",units:["p0u1"]};
const transfer={type:"transfer",fleet:"p0f0",target:"p0f1",units:["p0u1"]};
const merge={type:"merge",fleet:"p0f0",target:"p0f1"};
const hide={type:"ambush",fleet:"p0f0"};
function draft(game="tow",fog=false,count=2){
  const db=window.catalogues[game],c=D.preset(db,game,null,false);
  while(c.players.length<count)D.addPlayer(db,c,D.starter(db,game,0));
  c.actions=10;c.roundLimit=18;c.target=0;c.star="gold";c.fog=fog;
  if(game==="tow")c.seasonLength=0;
  return c;
}
function extra(c,i=1,p=0){
  const f=D.fleet(c.players[p],i);
  c.fleets.push(f);
  return f;
}
function start(c){
  const s=S.create(c);
  if(c.fog)for(const p of s.players){
    const purchases=new Map(B.build(window.catalogues[c.game],p.roster).map(u=>[u.id,u.key]));
    for(const u of s.units)if(u.player===p.id)u.purchase=purchases.get(u.source);
  }
  return save(s);
}
function view(s,id=s.turn){
  const v=save(F.project(s,id));
  assert.equal(F.validateView(v),true);
  return v;
}
function play(s,...orders){
  for(const a of orders){
    const before=save(s),cost=S.orderCost(s,a);
    assert.equal(S.error(s,a),"",JSON.stringify(a));
    if(s.fog){
      const preview=view(s);
      assert.equal(S.error(preview,a),"",JSON.stringify(a));
      assert.equal(S.orderCost(preview,a),cost);
    }
    const next=s.fog?F.order(s,a):S.apply(s,a);
    assert.deepEqual(s,before);
    if(a.type!=="end")assert.equal(next.ap,s.ap-cost);
    s=save(next);
    assert.equal(S.validate(s),true);
    if(s.fog)for(const id of [null,...s.players.map(p=>p.id)])view(s,id);
  }
  return s;
}
function blocked(s,a){
  const before=save(s),reason=S.error(s,a);
  assert.ok(reason,JSON.stringify(a));
  assert.throws(()=>S.apply(s,a));
  if(s.fog){
    assert.equal(S.error(view(s),a),reason);
    assert.throws(()=>F.order(s,a));
  }
  assert.deepEqual(s,before);
}

test("Cost quotes include the whole march, cap only its terrain cost and charge no AP for administrative orders",()=>{
  for(const game of games)for(const actions of [1,2,3]){
    const c=draft(game);c.star="blue";c.actions=actions;
    const s=start(c),march=game==="tow"?Math.min(actions,2):1;
    for(const type of ["end","enable","rename","note"])assert.equal(S.orderCost(s,{type}),0);
    for(const a of [transfer,merge,split,{type:"embark"},{type:"probe"}])assert.equal(S.orderCost(s,a),1);
    assert.equal(S.orderCost(s,move),march);
    assert.equal(S.orderCost(s,pickup),march+1);
    assert.equal(S.orderCost({...s,ap:0},pickup),march+1);
    if(game==="tow"){
      const marchOut={...split,to:"w1"};
      assert.equal(S.orderCost(s,marchOut),march+1);
      if(actions<=march)blocked(s,marchOut);
      else assert.equal(play(s,marchOut).ap,0);
    }
  }
});

test("Embark and move takes the whole group in one order and resolves the departure settlement once",()=>{
  for(const game of games)for(const fog of [false,true]){
    const c=draft(game,fog);c.star="white";
    D.place(unit(c),"w0");
    D.place(unit(c,"p1u1"),"w0");
    const s=start(c),cost=game==="tow"?3:2;
    const combined=play(s,pickup);
    const sequential=play(s,{type:"embark",fleet:pickup.fleet,units:pickup.units},move);
    for(const key of ["ap","fleets","units","worlds"])assert.deepEqual(combined[key],sequential[key]);
    assert.equal(combined.ap,s.ap-cost);
    assert.equal(combined.worlds[0].owner,"p1");
    assert.equal(parent(combined).world,"w1");
    assert.equal(unit(combined,"p0u0").fleet,pickup.fleet);
    const log=(fog?view(combined):combined).log;
    assert.equal(log.length,(fog?view(s):s).log.length+1);
    for(const name of [unit(c).name,c.worlds[0].name,c.worlds[1].name,cost+" AP"])
      assert.ok(log.at(-1).text.includes(name));
    blocked({...s,ap:cost-1},pickup);
    for(const to of [undefined,null,"w0","w3","unknown"])blocked(s,{...pickup,to});
    for(const units of [[],["p0u1","p0u1"],["p0u0"],["p0u1","p1u1"]])blocked(s,{...pickup,units});
    group(c,"p1f0").world="w0";
    blocked(start(c),pickup);
  }
});

test("A direct transfer moves living cargo between active friendly groups without changing control, damage or strength",()=>{
  for(const game of games)for(const fog of [false,true]){
    const c=draft(game,fog);
    extra(c).attack++;
    Object.assign(unit(c),{damage:{damage:{0:1},status:[]},remaining:unit(c).max-1});
    D.place(unit(c,"p1u1"),"w0");
    const s=start(c),a={...transfer,units:["p0u1","p0u2"]},after=play(s,a);
    assert.equal(after.ap,s.ap-1);
    assert.deepEqual(after.fleets,s.fleets);
    assert.deepEqual(after.worlds,s.worlds);
    for(const u of s.units)assert.deepEqual(unit(after,u.id),a.units.includes(u.id)?{...u,fleet:a.target}:u);
    const back=play(after,{...a,fleet:a.target,target:a.fleet});
    assert.deepEqual(back.units,s.units);
    for(const target of [undefined,"p0f0","p1f0","unknown"])blocked(s,{...transfer,target});
    for(const units of [[],null,"p0u1",["missing"],["p0u1","p1u1"],["p0u1","p0u1"]])blocked(s,{...transfer,units});
    blocked({...s,ap:0},transfer);
    const remote=save(s);group(remote,"p0f1").world="w1";blocked(remote,transfer);
    const contested=save(s);group(contested,"p1f0").world="w0";blocked(contested,transfer);
    for(const id of ["p0f0","p0f1"]){
      const disabled=save(s);group(disabled,id).hull=0;blocked(disabled,transfer);
    }
  }
});

test("The Old World split conserves odd and even cohesion, keeps the parent in place and ignores submitted ratings",()=>{
  for(const [max,hull] of [[2,2],[5,4],[6,5],[7,7],[30,3]]){
    const c=draft("tow",true);
    Object.assign(group(c),{max,hull,attack:6,armor:3});
    const s=start(c);
    const a={...split,units:["p0u1","p0u2"],name:"  Black Oaks  ",id:"chosen",attack:9,hull:29,player:"p1",fired:true};
    const after=play(s,a),child=parent(after),original=group(after);
    assert.equal(after.ap,s.ap-1);
    assert.equal(after.fleets.length,s.fleets.length+1);
    assert.equal(child.name,"Black Oaks");
    assert.equal(child.player,"p0");
    assert.equal(child.world,"w0");
    assert.ok(!group(s,child.id)&&child.id!==a.id);
    assert.equal(child.fired,undefined);
    assert.equal(child.attack,6);assert.equal(child.armor,3);
    assert.equal(child.max,Math.floor(max/2));assert.equal(child.hull,Math.floor(hull/2));
    assert.equal(original.max+child.max,max);assert.equal(original.hull+child.hull,hull);
    assert.equal(unit(after,"p0u2").fleet,child.id);
    assert.equal(unit(after,"p0u3").fleet,original.id);
    const reunited=play(after,{type:"merge",fleet:child.id,target:original.id});
    assert.deepEqual(reunited.units,s.units);
    assert.deepEqual(reunited.fleets,s.fleets);
    assert.equal(reunited.ap,s.ap-2);
  }
});

test("A detachment can march out of a contested field without moving the other regiments",()=>{
  const c=draft("tow",true);c.star="blue";
  group(c,"p1f0").world="w0";
  const s=start(c),a={...split,to:"w1"};
  blocked({...s,ap:2},a);
  const after=play(s,a),child=parent(after);
  assert.equal(after.ap,s.ap-3);
  assert.equal(child.world,"w1");assert.equal(group(after).world,"w0");
  assert.equal(S.orbit(after,"w0"),"contested");
  assert.equal(S.orbit(after,"w1"),"p0");
  const station=play(s,split);
  blocked(station,{...merge,target:parent(station).id});
  blocked(station,{...transfer,target:parent(station).id,units:["p0u0"]});
});

test("Splits validate names, locations, live subsets and per-commander limits before generating IDs",t=>{
  const c=draft("tow",true);
  D.place(unit(c,"p0u2"),"w0");
  const s=start(c),random=t.mock.method(Math,"random",()=>0.5);
  for(const name of ["","   ","x".repeat(43),1,null,{}])blocked(s,{...split,name});
  for(const to of [null,"","w0","w3","bad"])blocked(s,{...split,to});
  for(const units of [[],undefined,["p0u1","p0u1"],["p1u1"],["p0u2"],["p0u1","bad"],
    s.units.filter(u=>u.fleet==="p0f0").map(u=>u.id)])blocked(s,{...split,units});
  for(const hull of [0,1]){
    const weak=save(s);group(weak).hull=hull;blocked(weak,split);
  }
  const dead=save(s);
  for(const u of dead.units)if(u.fleet===split.fleet&&u.id!=="p0u1")u.remaining=0;
  blocked(dead,split);
  for(let i=1;i<=7;i++)extra(c,i);
  blocked(start(c),split);
  assert.equal(random.mock.callCount(),0);
  c.fleets.pop();
  for(let i=1;i<=7;i++)extra(c,i,1);
  const last=play(start(c),{...split,name:"a".repeat(42)});
  assert.equal(last.fleets.length,16);
  assert.equal(parent(last).name.length,42);
});

test("A collision in a generated ID cannot overwrite another active warband",t=>{
  const s=start(draft());
  t.mock.method(Math,"random",()=>0);
  const first=play(s,split),second=play(first,{...split,units:["p0u2"]});
  assert.notEqual(parent(second).id,unit(second,"p0u2").fleet);
  assert.equal(parent(second).id,parent(first).id);
  assert.equal(new Set(second.fleets.map(f=>f.id)).size,4);
  assert.equal(new Set(second.fleets.map(f=>f.name)).size,4);
});

test("A split copies every spent order lock, while a merge keeps the most recent locks from either side",()=>{
  const c=draft("tow",true);c.mode="boarding";H.defaults(c);
  extra(c);
  const s=play(start(c),end,end);
  Object.assign(group(s),{fired:true,raided:true,boardedRound:2});
  group(s,"p0f1").boardedRound=1;
  const after=play(s,split),child=parent(after);
  for(const f of [child,group(after)]){
    assert.equal(f.fired,true);
    assert.equal(f.raided,true);
    assert.equal(f.boardedRound,2);
  }
  for(const reverse of [false,true]){
    const a={type:"merge",fleet:reverse?"p0f1":child.id,target:reverse?child.id:"p0f1"};
    const joined=play(after,a),v=view(joined);
    assert.equal(group(joined,a.fleet),undefined);
    assert.equal(unit(joined).fleet,a.target);
    assert.equal(group(v,a.target).boardedRound,2);
    assert.equal(group(v,a.target).fired,true);
    assert.equal(group(v,a.target).raided,true);
    const next=play(joined,end,end);
    assert.equal(group(next,a.target).fired,undefined);
    assert.equal(group(next,a.target).raided,undefined);
    assert.equal(group(next,a.target).boardedRound,2);
  }
});

test("Ambush remains with its original warband when splitting and is not inherited by merging or transferring",()=>{
  const c=draft("tow",true);c.worlds[0].type="garden";
  const waiting=play(start(c),hide);
  for(const a of [split,{...split,to:"w1"}]){
    const after=play(waiting,a);
    assert.equal(group(after).ambush,true);
    assert.equal(parent(after).ambush,undefined);
  }
  const s=play(waiting,split),child=parent(s);
  const absorbed=play(s,{...merge,target:child.id});
  assert.equal(parent(absorbed).ambush,undefined);
  const kept=play(s,{...merge,fleet:child.id,target:split.fleet});
  assert.equal(parent(kept).ambush,true);
  const transferred=play(s,{...transfer,target:child.id,units:s.units.filter(u=>u.fleet===split.fleet).map(u=>u.id)});
  assert.equal(group(transferred).ambush,undefined);
  assert.equal(parent(transferred).ambush,undefined);
});

test("Merging preserves cargo and rejects mismatched or over-strength warbands, disabled groups and lost control",()=>{
  const c=draft("tow",true);extra(c);
  Object.assign(group(c),{hull:8,max:14});
  Object.assign(group(c,"p0f1"),{hull:13,max:16});
  const s=start(c);
  for(const key of ["attack","armor"]){
    const bad=save(s);group(bad,"p0f1")[key]++;blocked(bad,merge);
  }
  for(const id of ["p0f0","p0f1"]){
    const disabled=save(s);group(disabled,id).hull=0;blocked(disabled,merge);
  }
  for(const target of [null,"p0f0","p1f0","bad"])blocked(s,{...merge,target});
  const tooBig=save(s);group(tooBig).max++;blocked(tooBig,merge);
  const far=save(s);group(far,"p0f1").world="w1";blocked(far,merge);
  const contested=save(s);group(contested,"p1f0").world="w0";blocked(contested,merge);
  const next=play(s,merge);
  assert.equal(group(next),undefined);
  assert.equal(parent(next).max,30);
  assert.equal(parent(next).hull,21);
  assert.equal(next.ap,s.ap-1);
  assert.ok(next.units.filter(u=>u.player==="p0").every(u=>u.fleet===merge.target));
});

test("A receiving warband keeps its incoming train and a firing warband keeps its active siege support",()=>{
  for(const fog of [false,true]){
    const c=draft("tow",fog);extra(c);H.defaults(c);
    unit(c).reserve=true;
    const train=play(start(c),{type:"dispatch",unit:"p0u1",world:"w0",fleet:"p0f0"});
    blocked(train,merge);
    const reverse={type:"merge",fleet:"p0f1",target:"p0f0"};
    const absorbed=play(train,reverse);
    assert.deepEqual(absorbed.convoys,train.convoys);
    assert.equal(unit(play(absorbed,end,end)).fleet,"p0f0");
    const recalled=play(train,{type:"recall",unit:"p0u1"},merge);
    assert.equal(recalled.convoys.length,0);
    D.place(unit(c,"p1u1"),"w0");
    const firing=play(start(c),{type:"strike",fleet:"p0f0",kind:"precision",enemy:"p1"});
    blocked(firing,merge);
    const merged=play(firing,reverse);
    assert.deepEqual(merged.strikes,firing.strikes);
    const divided=play(merged,{...split,units:["p0u2"],to:"w1"});
    assert.equal(group(divided,unit(divided,"p0u2").fleet).fired,true);
    assert.deepEqual(divided.strikes,firing.strikes);
    assert.equal(play(divided,move).strikes.length,0);
  }
});

function woods(){
  const c=draft("tow",true,3);c.star="blue";c.worlds[1].type="garden";
  Object.assign(group(c),{world:"w1",name:"Hidden wardens"});
  unit(c).name="Night pickets";
  Object.assign(group(c,"p1f0"),{world:"w2",name:"Secret host"});
  group(c,"p2f0").world="w5";
  return c;
}
test("Both combined marches trigger exactly one private ambush, pay full winter AP and keep routed troops attached",()=>{
  for(const type of ["split","embark-move"])for(const routed of [false,true]){
    const c=woods(),attacker=group(c,"p1f0");
    if(type==="embark-move")D.place(unit(c,"p1u1"),"w2");
    attacker.hull=type==="split"?(routed?2:4):(routed?1:2);
    const waiting=play(start(c),hide,end);
    const a={type,fleet:attacker.id,units:["p1u1"],to:"w1"};
    if(type==="split")a.name="Secret patrol";
    const plain=save(waiting);delete group(plain).ambush;
    assert.deepEqual(view(waiting),view(plain));
    assert.equal(S.error(waiting,a),S.error(plain,a));
    blocked({...waiting,ap:2},a);
    const next=play(waiting,a),mine=view(next),enemy=view(next,"p0");
    const force=group(mine,unit(mine,"p1u1").fleet);
    assert.equal(mine.ap,waiting.ap-3);
    assert.equal(force.world,routed?c.players[1].home:"w1");
    assert.equal(force.hull,routed?0:1);
    assert.equal(group(next).ambush,undefined);
    assert.equal(mine.log.at(-1).ambushResult,"hit");
    assert.match(mine.log.at(-1).text,/3 AP.*ambush.*1 cohesion/);
    assert.match(enemy.log.at(-1).text,/ambush.*1 cohesion/);
    assert.doesNotMatch(enemy.log.at(-1).text,/Secret host|Secret patrol/);
    assert.doesNotMatch(JSON.stringify(view(next,"p2")),/ambush|Secret host|Secret patrol|Hidden wardens/i);
    assert.deepEqual(view(next,null).log,[]);
    if(type==="split"){
      assert.equal(group(mine,attacker.id).world,"w2");
      assert.equal(group(mine,attacker.id).hull,attacker.hull/2);
      assert.doesNotMatch(JSON.stringify(enemy),/Secret host/);
    }else assert.equal(force.id,attacker.id);
    if(routed){
      assert.match(mine.log.at(-1).text,/routed/);
      assert.ok(!mine.sight.includes("w1"));
      assert.deepEqual(mine.lastSeen,[]);
      assert.doesNotMatch(JSON.stringify(mine),/Hidden wardens|Night pickets/);
      assert.doesNotMatch(JSON.stringify(enemy),/Secret host|Secret patrol/);
    }else{
      assert.ok(mine.sight.includes("w1"));
      assert.equal(group(enemy,force.id).hull,1);
    }
  }
});

test("An observer at the source only sees the old carrier and never follows a split to a hidden destination",()=>{
  const c=woods();
  D.place(unit(c,"p2u1"),"w2");
  const s=play(start(c),end);
  assert.equal(unit(view(s,"p2"),"p1u1").fleet,"p1f0");
  const next=play(s,{type:"split",fleet:"p1f0",units:["p1u1"],name:"Secret patrol",to:"w1"});
  const observer=view(next,"p2"),child=group(next,unit(next,"p1u1").fleet);
  assert.equal(group(observer,child.id),undefined);
  const report=observer.lastSeen.find(r=>r.id==="p1u1");
  assert.equal(report.world,"w2");
  assert.equal(report.fleet,"p1f0");
  assert.equal(report.cleared,true);
  assert.ok(!JSON.stringify(observer).includes(child.id));
  assert.doesNotMatch(JSON.stringify(observer),/Secret patrol/);
  assert.deepEqual(observer.log,[]);
});

test("A lost contact survives a hidden merge and is never reused for a subsequent detachment",t=>{
  const c=draft("tow",true);
  D.place(unit(c,"p1u1"),"w0");
  const s=start(c);
  t.mock.method(Math,"random",()=>0);
  const formed=play(s,split),old=parent(formed);
  assert.equal(group(view(formed,"p1"),old.id).name,old.name);
  const lost=play(formed,{...move,fleet:old.id},move);
  const reports=view(lost,"p1").lastSeen;
  assert.ok(reports.some(r=>r.kind==="fleet"&&r.id===old.id));
  const merged=play(lost,{...merge,fleet:old.id,target:move.fleet});
  assert.deepEqual(view(merged,"p1").lastSeen,reports);
  const reformed=play(merged,{...split,to:"w0"});
  assert.notEqual(parent(reformed).id,old.id);
  const seen=view(reformed,"p1");
  assert.ok(seen.lastSeen.some(r=>r.id===old.id));
  assert.equal(group(seen,parent(reformed).id).world,"w0");
});

test("Imperial Guard and Heresy cannot split or merge, even when compatible friendly fleets are available",()=>{
  for(const game of ["fifth","hh"])for(const fog of [false,true]){
    const c=draft(game,fog);extra(c);
    const s=start(c);
    for(const a of [split,{...split,to:"w1"},merge])blocked(s,a);
    assert.deepEqual(play(s,transfer).fleets,s.fleets);
  }
});
