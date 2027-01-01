"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const S=require("../campaign-state.js");
const D=require("../campaign-data.js");
const L=require("../campaign-logistics.js");
const F=require("../campaign-fog.js");
const H=require("../campaign-support.js");
const B=require("../battle-units.js");
const Battle=require("../battle-state.js");
const Army=require("../engine.js");
global.window={catalogues:{}};
for(const game of ["tow","fifth","hh"])
  require((process.env.PUBLIC_BUILD?"../dist/site/data/":"../data/")+game+".js");

const save=s=>JSON.parse(JSON.stringify(s));
const warband=(s,id="p0f0")=>s.fleets.find(f=>f.id===id);
const unit=(s,id="p0u1")=>s.units.find(u=>u.id===id);
const march=(to,fleet="p1f0")=>({type:"move",fleet,to});
const dispatch=(unit="p0u1",world="w2")=>({type:"dispatch",unit,world});
const raid={type:"raid-train",fleet:"p1f0"};
const end={type:"end"};
const journal=s=>s.log.map(e=>e.text).join("\n");
const road=["w0","w1","w2"],detour=["w0","w5","w4","w2"];

function draft(game="tow",operations=false,count=2){
  const db=window.catalogues[game],c=D.preset(db,game,null,false);
  while(c.players.length<count)D.addPlayer(db,c,D.starter(db,game,0));
  c.actions=8;c.target=0;c.roundLimit=18;c.star="gold";
  if(game==="tow")c.seasonLength=0;
  if(operations){
    H.defaults(c);
    Object.assign(c.operations,{start:20,income:0,delay:1});
    for(const w of c.worlds)w.site="none";
  }
  return c;
}
// The direct road and a longer alternative meet at w2. From w3 an
// opposing warband can reach any of the three stops on the direct road.
function roads(game="tow",count=2){
  const c=draft(game,true,count);
  c.links=[["w0","w5"],["w5","w4"],["w4","w2"],["w1","w0"],["w1","w2"],
    ["w3","w0"],["w3","w1"],["w3","w2"],["w4","w1"]];
  for(const w of c.worlds)w.owner=w.id==="w3"?"p1":"p0";
  if(count===3){
    c.players[2].home=c.fleets[2].world="w4";
    c.worlds[4].owner="p2";
  }
  unit(c).reserve=unit(c,"p0u2").reserve=true;
  return c;
}
function start(c){
  const s=S.create(c);
  if(c.fog)for(const p of s.players){
    const purchases=new Map(B.build(window.catalogues[c.game],p.roster).map(u=>[u.id,u.key]));
    for(const u of s.units)if(u.player===p.id)u.purchase=purchases.get(u.source);
  }
  return save(s);
}
function view(s,id){
  const v=save(F.project(s,id));
  assert.equal(F.validateView(v),true);
  return v;
}
function play(s,...orders){
  for(const a of orders){
    const original=save(s);
    if(a.type!=="probe")assert.equal(S.error(s.fog?view(s,s.turn):s,a),"",JSON.stringify(a));
    const next=s.fog?F.order(s,a):S.apply(s,a);
    assert.deepEqual(s,original);
    s=save(next);
    assert.equal(S.validate(s),true);
  }
  return s;
}
function blocked(s,a){
  const original=save(s);
  assert.ok(S.error(s,a),JSON.stringify(a));
  assert.throws(()=>S.apply(s,a));
  if(s.fog){
    assert.ok(S.error(view(s,s.turn),a));
    assert.throws(()=>F.order(s,a));
  }
  assert.deepEqual(s,original);
}
function invalid(s,edit){
  const bad=save(s);
  edit(bad);
  assert.throws(()=>bad.intel?F.validateView(bad):S.validate(bad));
}

test("The preview matches isolated field and garrison losses, with and without operations",()=>{
  for(const operations of [false,true])for(const star of ["white","gold","red","blue"]){
    const c=draft("tow",operations);
    c.star=star;
    warband(c).world="w1";
    D.place(unit(c,"p0u2"),"w2");
    D.place(unit(c,"p0u3"),"w0");
    warband(c,"p1f0").world="w5";
    const s=start(c),before=save(s),loss=star==="blue"?2:1;
    assert.deepEqual(S.attrition(s),[{unit:"p0u1",world:"w1",loss},{unit:"p0u2",world:"w2",loss}]);
    assert.deepEqual(s,before);
    const next=play(s,end);
    assert.equal(next.turn,"p1");
    for(const u of next.units){
      assert.equal(u.remaining,u.max-(["p0u1","p0u2"].includes(u.id)?loss:0),u.name);
      assert.equal(u.stragglers,undefined);
    }
    for(const w of [s.worlds[1],s.worlds[2]])
      assert.ok(next.log.some(e=>e.text.includes(w.name)&&e.text.includes("lost "+loss)));
    assert.deepEqual(S.attrition(next),S.attrition(s,"p1"));
    assert.ok(S.attrition(next).length);
  }
});

test("Winter losses precede a change of season and never wipe out the last model",()=>{
  const c=draft();
  c.star="blue";c.seasonLength=1;
  warband(c,"p1f0").world="w2";
  unit(c,"p1u2").remaining=2;unit(c,"p1u3").remaining=1;
  const s=play(start(c),end);
  assert.deepEqual(S.attrition(s),[{unit:"p1u1",world:"w2",loss:2},{unit:"p1u2",world:"w2",loss:1}]);
  const next=play(s,end);
  assert.equal(next.star,"white");
  assert.equal(unit(next,"p1u1").remaining,3);
  assert.equal(unit(next,"p1u2").remaining,1);
  assert.equal(unit(next,"p1u3").remaining,1);
  assert.deepEqual(S.attrition(next,"p1"),[{unit:"p1u1",world:"w2",loss:1}]);
  assert.match(journal(next),/Winter .*lost 3 models/);
  const final=play({...s,roundLimit:1},end);
  assert.ok(final.winner);
  assert.equal(unit(final,"p1u1").remaining,3);
  assert.deepEqual(S.attrition(final),[]);
});

test("A connected road supplies troops and home remains exempt even under siege",()=>{
  for(const ops of [false,true]){
    const c=draft("tow",ops);
    c.worlds[1].owner="p0";
    warband(c).world="w1";
    D.place(unit(c,"p0u2"),"w0");
    assert.deepEqual(S.attrition(start(c)),[]);
    warband(c,"p1f0").world="w0";
    const s=start(c);
    assert.equal(S.supplied(s,"w0","p0"),false);
    assert.deepEqual(S.attrition(s).map(r=>r.unit),["p0u1","p0u3"]);
    assert.equal(unit(play(s,end),"p0u2").remaining,10);
    c.attrition=false;
    const off=start(c);
    assert.deepEqual(S.attrition(off),[]);
    assert.deepEqual(play(off,end).units,off.units);
  }
});

test("An enemy garrison cuts the same road even with campaign operations off",()=>{
  for(const ops of [false,true]){
    const c=draft("tow",ops);
    c.worlds[1].owner="p0";
    warband(c).world="w1";
    D.place(unit(c,"p1u2"),"w1");
    const s=start(c);
    assert.equal(S.supplied(s,"w1","p0"),false);
    assert.equal(unit(play(s,end)).remaining,unit(s).remaining-1);
  }
});

test("Reserves, travelling troops, omitted and routed forces are exempt",()=>{
  const c=roads();
  warband(c).hull=0;
  c.worlds[5].owner=null;
  D.place(unit(c,"p0u3"),"w5");
  unit(c,"p0u3").omitted=true;
  const s=play(start(c),dispatch());
  assert.equal(s.convoys.length,1);
  assert.deepEqual(S.attrition(s),[]);
  assert.deepEqual(play(s,end).units,s.units);
});

test("Repeated attrition preserves wound tracks until replacement or an updated battle report",()=>{
  const c=draft("tow",true);
  warband(c).world="w1";
  const u=unit(c),damage={damage:{0:1},status:[]};
  u.remaining--;u.damage=save(damage);
  const s=play(start(c),end,end,end,end);
  assert.deepEqual(unit(s).damage,damage);
  assert.equal(unit(s).remaining,7);
  assert.equal(unit(s).stragglers,2);
  const replace={type:"replace",unit:u.id};
  blocked(s,replace);
  const restored=unit(play(s,march("w0","p0f0"),replace));
  assert.equal(restored.remaining,u.max);
  assert.equal(restored.damage,null);
  assert.equal(restored.stragglers,undefined);

  const conflict=save(s);
  D.place(unit(conflict),"w1");
  D.place(unit(conflict,"p1u1"),"w1");
  const battle={type:"ground",world:"w1",enemy:"p1",own:20,other:0};
  const unchanged=unit(play(conflict,{...battle,losses:[{id:u.id,remaining:7}]}));
  assert.equal(unchanged.stragglers,2);
  assert.deepEqual(unchanged.damage,damage);
  const fresh={damage:{0:1,1:1,2:1,3:1},status:[]};
  for(const report of [{remaining:6,damage:fresh},{remaining:5},{remaining:0,damage:null}]){
    const after=unit(play(conflict,{...battle,losses:[{id:u.id,...report}]}));
    assert.equal(after.remaining,report.remaining);
    assert.deepEqual(after.damage,report.damage??null);
    assert.equal(after.stragglers,undefined);
  }
  for(const n of [0,-1,4,1.5,"1",null])invalid(s,t=>unit(t).stragglers=n);
  invalid(s,t=>unit(t).damage=null);
  invalid(s,t=>unit(t).remaining=0);
  invalid(s,t=>t.attrition=false);
  u.stragglers=1;
  assert.throws(()=>start(c));
});

test("A wounded Chaos Troll retains its last wound when two other models fall to winter attrition",()=>{
  const c=draft("tow",true),db=window.catalogues.tow,p=c.players[1],r=p.roster;
  const purchase=r.units.find(u=>db.nodes[u.id].name==="Chaos Trolls");
  const model=Army.evaluate(db,purchase,r.side).chosen.find(x=>x.n.name==="Chaos Troll");
  Army.setQty(db,purchase,model.path,4);
  D.muster(db,c,p,r);
  const trolls=c.units.find(u=>u.name==="Chaos Trolls");
  const card=B.build(db,p.roster).find(u=>u.id===trolls.source);
  const battle=Battle.create("tow",[card]);
  Battle.wound(card,battle,3,-2);
  assert.equal(Battle.health(card,battle,3),1);
  assert.equal(Battle.remaining(card,battle),4);
  trolls.damage={damage:battle.units[card.id].damage,status:[]};
  c.fog=true;c.star="blue";c.mode="boarding";
  warband(c,"p1f0").world="w1";
  const s=play(start(c),end,end);
  const survivor=unit(view(s,"p1"),trolls.id);
  assert.equal(survivor.remaining,2);
  assert.equal(survivor.stragglers,2);
  assert.deepEqual(survivor.damage,trolls.damage);
  // Reopen the exact wound record, then apply the missing headcount using
  // Battle Mode's model order. A fresh battle report now covers both kinds.
  const later=Battle.create("tow",[card]);
  Object.assign(later.units[card.id],save(survivor.damage));
  assert.equal(Battle.remaining(card,later),survivor.remaining+survivor.stragglers);
  Battle.adjust(card,later,-survivor.stragglers);
  assert.equal(Battle.remaining(card,later),2);
  assert.equal(Battle.health(card,later,3),1);
  const updated={damage:later.units[card.id].damage,status:[]};
  const result=play(s,march("w1","p0f0"),{type:"board",deck:"engines",fleet:"p0f0",enemy:"p1f0",own:0,other:20,
    losses:[{id:trolls.id,remaining:2,damage:updated}]});
  assert.equal(unit(result,trolls.id).stragglers,undefined);
  assert.deepEqual(unit(result,trolls.id).damage,updated);
});

test("Dispatch takes the shortest clear owned road, including both ends and home-only journeys",()=>{
  for(const obstacle of ["none","warband","settlement","enemy owner","neutral"]){
    const c=roads();
    if(obstacle==="warband")warband(c,"p1f0").world="w1";
    if(obstacle==="settlement")D.place(unit(c,"p1u1"),"w1");
    if(obstacle==="enemy owner")c.worlds[1].owner="p1";
    if(obstacle==="neutral")c.worlds[1].owner=null;
    const s=play(start(c),dispatch(),dispatch("p0u2","w0"));
    assert.deepEqual(s.convoys[0].route,obstacle==="none"?road:detour);
    assert.deepEqual(s.convoys[1].route,["w0"]);
    assert.equal(S.trains(s,"w0","p1"),2);
    assert.equal(S.trains(s,"w2","p1"),1);
    assert.equal(S.trains(s,"w0"),0);
    assert.equal(S.trains(s,"w3","p1"),0);
  }
  const c=roads();
  c.worlds[1].owner=c.worlds[5].owner=null;
  blocked(start(c),dispatch());
});

test("A blockade holds a due train on its original road even if a detour exists",()=>{
  const s=play(start(roads()),dispatch(),end,march("w1"),end);
  assert.equal(s.round,s.convoys[0].arrival);
  assert.deepEqual(s.convoys[0].route,road);
  assert.ok(L.secure(s,"w2","p0"));
  assert.ok(L.blocker(s,s.convoys[0],"p0"));
  assert.equal(unit(s).remaining,0);
  const rerouted=play(s,{type:"recall",unit:"p0u1"},dispatch());
  assert.deepEqual(rerouted.convoys[0].route,detour);
  assert.equal(rerouted.players[0].rp,s.players[0].rp);
  const delivered=play(s,end,march("w3"),end);
  assert.equal(delivered.convoys.length,0);
  assert.equal(unit(delivered).world,"w2");
  assert.equal(unit(delivered).remaining,unit(s).max);
  assert.equal(unit(delivered).reserve,undefined);
});

test("Legacy trains travel by any clear road but can only be raided at the destination",t=>{
  const s=play(start(roads()),dispatch(),end);
  delete s.convoys[0].route;
  assert.equal(S.validate(s),true);
  assert.equal(S.trains(s,"w0"),0);
  assert.equal(S.trains(s,"w1"),0);
  assert.equal(S.trains(s,"w2"),1);
  const midpoint=play(s,march("w1"));
  blocked(midpoint,raid);
  assert.equal(unit(play(midpoint,end)).world,"w2");
  t.mock.method(Math,"random",()=>0.99);
  assert.equal(play(s,march("w2"),raid).convoys.length,0);
});

test("A train raid spends one AP, uses the referee's D6 and needs 4+ or 5+ against active opposition",t=>{
  let die=1;
  const random=t.mock.method(Math,"random",()=>(die-.5)/6);
  let calls=0;
  for(const defended of [false,true]){
    const c=roads();
    c.attrition=false;
    D.place(unit(c,"p0u3"),"w1"); // a garrison alone does not raise the target
    if(defended)warband(c).world="w1";
    const s=play(start(c),dispatch(),end,march("w1"));
    const needed=defended?5:4;
    for(die=1;die<=6;die++){
      const success=die>=needed;
      const next=play(s,{...raid,die:success?1:6,unit:"p0u2",world:"w3"});
      assert.equal(next.ap,s.ap-1);
      assert.equal(warband(next,"p1f0").raided,true);
      assert.equal(next.convoys.length,success?0:1);
      assert.equal(next.players[0].rp,s.players[0].rp);
      assert.equal(next.players[1].rp,s.players[1].rp);
      assert.equal(unit(next).remaining,0);
      assert.ok(next.log.at(-1).text.includes("Rolled "+die+" (needed "+needed+"+)"));
      blocked(next,raid);
      assert.equal(warband(play(next,end),"p1f0").raided,undefined);
      assert.equal(random.mock.callCount(),++calls);
    }
  }
});

test("A successful raid at any stop consumes the dispatch cost and permits a fresh dispatch",t=>{
  t.mock.method(Math,"random",()=>0.99);
  for(const stop of road){
    const s=play(start(roads()),dispatch());
    const next=play(s,end,march(stop),raid,march("w3"),end);
    assert.equal(next.convoys.length,0);
    assert.equal(next.players[0].rp,next.operations.start-s.convoys[0].cost);
    assert.equal(unit(next).reserve,true);
    blocked(next,{type:"recall",unit:"p0u1"});
    const retry=play(next,dispatch());
    assert.equal(retry.players[0].rp,next.players[0].rp-s.convoys[0].cost);
    assert.equal(retry.convoys[0].arrival,retry.round+1);
    assert.equal(unit(play(retry,end,end)).world,"w2");
  }
});

test("The earliest due train is hit first and a second warband may raid independently",t=>{
  const c=roads();
  c.operations.delay=2;
  c.fleets.push(D.fleet(c.players[1],1));
  D.place(unit(c,"p1u1"),null,"p1f1");
  const s=play(start(c),dispatch(),end,end,dispatch("p0u2"),end,march("w1"),march("w1","p1f1"));
  s.convoys.reverse();
  assert.equal(S.trains(s,"w1"),2);
  assert.deepEqual(s.convoys.map(c=>c.arrival),[4,3]);
  t.mock.method(Math,"random",()=>0.99);
  const first=play(s,{...raid,unit:"p0u2"});
  assert.deepEqual(first.convoys,[s.convoys[0]]);
  blocked(first,raid);
  const second=play(first,{...raid,fleet:"p1f1"});
  assert.equal(second.convoys.length,0);
  assert.ok(second.fleets.filter(f=>f.player==="p1").every(f=>f.raided));
  assert.ok(play(second,end).fleets.every(f=>f.raided===undefined));
});

test("Illegal raids never throw a die or mutate AP, cargo or the board",t=>{
  const c=roads();
  const s=play(start(c),dispatch());
  const random=t.mock.method(Math,"random",()=>0.99);
  blocked(start(draft()),{...raid,fleet:"p0f0"});
  blocked(s,{...raid,fleet:"p0f0"}); // own train
  blocked(s,raid); // enemy warband
  const behind=play(s,end);
  blocked(behind,raid); // no train
  const ready=play(behind,march("w1"));
  blocked({...ready,ap:0},raid);
  const empty=save(ready);
  for(const u of empty.units)if(u.fleet===raid.fleet)D.place(u,"w1");
  blocked(empty,raid);
  const routed=save(ready);
  Object.assign(warband(routed,raid.fleet),{hull:0,world:"w3"});
  blocked(routed,raid);
  assert.equal(random.mock.callCount(),0);
});

test("Imported train roads and raid flags must be legal",()=>{
  const c=roads(),s=play(start(c),dispatch());
  for(const bad of [null,"w0",[],["w1","w2"],["w0","w1"],["w0","w2"],
    ["w0","w1","w0","w1","w2"],["w0","missing","w2"],["w0",1,"w2"]]){
    invalid(s,v=>v.convoys[0].route=bad);
  }
  for(const flag of [false,"true",1,null])invalid(s,v=>warband(v).raided=flag);
  invalid(s,v=>warband(v,"p1f0").raided=true);
  invalid(start(draft()),v=>warband(v).raided=true);
  warband(c).raided=true;
  assert.throws(()=>start(c));
});

test("Fog previews use the owner's actual supply network without exposing the hidden roadblock",()=>{
  const c=roads();
  c.fog=true;c.worlds[4].owner=null;
  warband(c).world="w2";warband(c,"p1f0").world="w1";
  const u=unit(c,"p0u3");
  u.remaining--;u.damage={damage:{0:1},status:[]};
  const s=start(c),own=view(s,"p0");
  assert.equal(warband(own,"p1f0"),undefined);
  assert.ok(!own.sight.includes("w1"));
  assert.deepEqual(S.attrition(own),[{unit:u.id,world:"w2",loss:1}]);
  assert.deepEqual(S.attrition(own),S.attrition(s));
  const next=play(s,end),after=view(next,"p0");
  assert.equal(unit(after,u.id).stragglers,1);
  assert.deepEqual(unit(after,u.id).damage,u.damage);
  assert.match(journal(after),/supply attrition/);
  for(const id of ["p1",null]){
    const v=view(next,id);
    assert.equal(unit(v,u.id),undefined);
    assert.deepEqual(S.attrition(v,"p0"),[]);
    assert.doesNotMatch(journal(v),/supply attrition/);
  }
});

test("Only direct sight reveals enemy train counts. Scouting and leaving the province grant no tracking",()=>{
  const c=roads();
  c.fog=true;
  unit(c).name="Secret banners";
  const s=play(start(c),dispatch(),dispatch("p0u2"),end);
  const own=view(s,"p0");
  assert.deepEqual(own.intel.trains,[]);
  assert.deepEqual(own.convoys,s.convoys);
  const scouted=play(s,{type:"probe",fleet:"p1f0",to:"w1"});
  assert.ok(view(scouted,"p1").scans.some(scan=>scan.world==="w1"));
  for(const v of [view(s,"p1"),view(scouted,"p1"),view(scouted,null)]){
    assert.deepEqual(v.intel.trains,[]);
    assert.deepEqual(v.convoys,[]);
    assert.equal(S.trains(v,"w1","p1"),0);
    assert.doesNotMatch(JSON.stringify(v),/Secret banners|"route"/);
  }
  const contact=play(scouted,march("w1")),v=view(contact,"p1");
  assert.deepEqual(v.intel.trains,[{world:"w1",count:2}]);
  assert.equal(S.trains(v,"w1"),2);
  assert.equal(S.trains(v,"w1","p0"),0);
  assert.equal(S.trains(v,"w2"),0);
  assert.deepEqual(v.convoys,[]);
  assert.doesNotMatch(JSON.stringify(v),/Secret banners|"route"/);
  const lost=play(contact,march("w3"));
  assert.deepEqual(view(lost,"p1").intel.trains,[]);
  blocked(lost,raid);
  const waiting=play(contact,end),commander=view(waiting,"p0");
  assert.equal(L.blocker(commander,commander.convoys[0],"p0"),L.blocker(waiting,waiting.convoys[0],"p0"));
  assert.ok(L.blocker(commander,commander.convoys[0],"p0"));
});

test("Under fog only the two participants receive the raid roll, and only the owner sees the cargo and cost",t=>{
  const c=roads("tow",3);
  c.fog=true;
  unit(c).name="Secret banners";
  const s=play(start(c),dispatch(),end,march("w1"),end,march("w1","p2f0"),end,end);
  assert.equal(s.turn,"p1");
  const witness=view(s,"p2");
  assert.ok(witness.sight.includes("w1"));
  assert.deepEqual(witness.intel.trains,[{world:"w1",count:1}]);
  let die=4;
  const random=t.mock.method(Math,"random",()=>(die-.5)/6);
  for(die=4;die<=5;die++){
    const next=play(s,{...raid,die:die===4?6:1});
    const owner=view(next,"p0"),raider=view(next,"p1"),other=view(next,"p2");
    const roll="Rolled "+die+" (needed 5+)";
    assert.ok(owner.log.at(-1).text.includes(roll));
    assert.ok(raider.log.at(-1).text.includes(roll));
    assert.match(owner.log.at(-1).text,/Secret banners/);
    if(die===5)assert.ok(owner.log.at(-1).text.includes("Lost "+s.convoys[0].cost+" RP"));
    assert.equal(owner.convoys.length,die===5?0:1);
    assert.equal(S.trains(raider,"w1"),owner.convoys.length);
    assert.equal(warband(raider,"p1f0").raided,true);
    assert.equal(warband(other,"p1f0").raided,undefined);
    blocked(next,raid);
    assert.doesNotMatch(raider.log.at(-1).text,/Secret banners| RP/);
    assert.deepEqual(other.log,witness.log);
    for(const v of [other,view(next,null)])assert.doesNotMatch(JSON.stringify(v),/Secret banners|Supply train raid|Rolled /);
  }
  assert.equal(random.mock.callCount(),2);
});

test("Fog rejects fabricated contacts, extra cargo details and pre-play raid or casualty flags",()=>{
  const c=roads();c.fog=true;
  const initial=start(c);
  const picks=initial.players.map((_,i)=>F.seat(initial,i));
  assert.doesNotThrow(()=>F.assemble(initial,picks));
  for(const edit of [p=>p.fleets[0].raided=true,p=>p.units[0].stragglers=1]){
    const altered=save(picks);
    edit(altered[0]);
    assert.throws(()=>F.assemble(initial,altered));
  }
  const s=play(initial,dispatch(),end,march("w1")),v=view(s,"p1");
  invalid(v,t=>t.intel.trains[0].world="w2");
  invalid(v,t=>t.intel.trains.push({...t.intel.trains[0]}));
  for(const count of [0,-1,1.5,"1",null,Number.MAX_SAFE_INTEGER])
    invalid(v,t=>t.intel.trains[0].count=count);
  for(const key of ["owner","unit","cost","route","arrival","name"])
    invalid(v,t=>t.intel.trains[0][key]=1);
  invalid(view(s,"p0"),t=>t.convoys[0].route=["w0","w2"]);
});

test("Imperial Guard and Heresy campaigns retain normal convoys, no supply losses or train raids",()=>{
  for(const game of ["fifth","hh"])for(const fog of [false,true]){
    const c=roads(game);
    c.fog=fog;
    warband(c).world="w3";
    const s=play(start(c),dispatch());
    assert.equal(S.supplied(s,"w3","p0"),false);
    assert.deepEqual(S.attrition(s),[]);
    assert.equal(s.convoys[0].route,undefined);
    const next=play(s,end,march("w2"));
    assert.deepEqual(next.units,s.units);
    assert.equal(S.trains(next,"w2"),0);
    blocked(next,raid);
    invalid(s,t=>t.convoys[0].route=road);
    invalid(s,t=>warband(t).raided=true);
    invalid(s,t=>Object.assign(unit(t,"p1u1"),{remaining:2,damage:{damage:{0:1},status:[]},stragglers:1}));
    if(fog){
      const v=view(next,"p1");
      assert.equal(v.intel.trains,undefined);
      invalid(v,t=>t.intel.trains=[{world:"w2",count:1}]);
    }
    assert.equal(unit(play(next,march("w3"),end)).world,"w2");
  }
});
