"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const A=require("../engine.js");
global.window={catalogues:{}};
require(process.env.PUBLIC_BUILD?"../dist/site/data/fifth.js":"../data/fifth.js");
const db=window.catalogues.fifth;
const guard=db.factions.find(f=>f.name==="Imperial Guard");
const profile=(r,name)=>r.profiles.find(p=>p.name===name);
function start(name="Infantry Platoon"){
  const id=guard.units.find(i=>db.nodes[i].name===name);
  const u={id,choices:{}};
  const report=()=>A.evaluate(db,u);
  const set=(parent,child,qty=1,index=0)=>{
    const p=report().chosen.filter(c=>c.n.name===parent)[index];
    assert.ok(p,parent+" "+index);
    const opt=A.options(db,p.n,p.path,u.choices).find(c=>c.n.name===child);
    assert.ok(opt,child);
    A.setQty(db,u,opt.path,qty);
    return report();
  };
  return {u,set,report};
}

test("opening a pre-split save clones quantities and equipment once and preserves the former defaults",()=>{
  const {u,set,report}=start();
  set("Infantry Platoon","Infantry Squad",3);
  set("Infantry Squad","Commissar");
  set("Infantry Platoon","Heavy Weapons Squad",2);
  set("Infantry Platoon","Special Weapons Squad",1);
  A.upgrade(db,u);
  const r=report();
  assert.deepEqual(r.squads.map(s=>s.report.cost),[30,85,85,85,70,70,50]);
  assert.equal(r.cost,475);
  assert.equal(profile(r,"Commissar").count,3);
  set("Infantry Squad","Commissar",0,1);
  const data=JSON.parse(JSON.stringify(u));
  A.upgrade(db,u);
  assert.deepEqual(u,data);
  assert.equal(report().cost,440);
  assert.deepEqual(report().squads.slice(1,4).map(s=>s.report.models),[11,10,11]);
  assert(Object.keys(u.choices).every(p=>A.validPath(db,u,p)));
  const path=r.squads[1].path;
  for(const bad of [path+"~5",path+"~0",path+"~01",path+"~2~3","/bad",path+"/bad"])
    assert(!A.validPath(db,u,bad,true));
  assert(A.validPath(db,u,path+"~4",true));
  assert(!A.validPath(db,u,path+"~4"));
  const russ=start("Leman Russ Squadron");
  assert.equal(russ.report().cost,150);
  A.upgrade(db,russ.u);
  assert.equal(russ.report().cost,130);
  assert(profile(russ.report(),"Leman Russ Conqueror"));
});

test("squad copy and removal retain specialists, names and transport choices for each remaining squad",()=>{
  const {u,set,report}=start();
  set("Infantry Squad","Chimera (dedicated transport)");
  set("Infantry Squad","Commissar",1,1);
  const first=report().squads[1];
  u.squadNames={[first.path]:"Delta"};
  const third=A.editSquad(db,u,first,true);
  assert.equal(u.squadNames[third],"Delta (copy)");
  set("Infantry Squad","Chimera (dedicated transport)",0,2);
  assert.equal(report().cost,270);
  A.editSquad(db,u,report().squads[1],false);
  const r=report();
  assert.equal(r.squads[2].label,"Delta (copy)");
  assert.deepEqual(r.squads.map(s=>s.report.cost),[30,85,50]);
  assert.equal(r.cost,165);
  assert.equal(r.models,26);
  assert(!Object.keys(u.choices).some(p=>p.startsWith(third+"/")));
  assert.equal(A.editSquad(db,u,r.squads[1],false),undefined);
});

test("three equal weapons, mixed options and special squad lasgun swaps remain separate",()=>{
  const {set,report}=start();
  set("Infantry Platoon","Heavy Weapons Squad",2);
  set("Heavy weapons (one per team)","Mortar",0,1);
  set("Heavy weapons (one per team)","Lascannon",3,1);
  set("Infantry Platoon","Special Weapons Squad",2);
  set("Three Guardsmen must take one of","Flamer",1);
  set("Three Guardsmen must take one of","Demolition Charge",2);
  const r=report(),[a,b,c,d]=r.squads.slice(3).map(s=>s.report);
  assert.deepEqual([a.cost,b.cost,c.cost,d.cost],[60,105,80,50]);
  assert.equal(profile(a,"Mortar").count,3);
  assert.equal(profile(b,"Lascannon").count,3);
  assert.equal(profile(c,"Lasgun").count,5);
  assert.equal(profile(d,"Lasgun").count,3);
  assert.equal(profile(r,"Lasgun").count,r.squads.reduce((sum,s)=>sum+(profile(s.report,"Lasgun")?.count||0),0));
  assert.deepEqual(r.warnings,[]);
});

test("one weapons team replaces two soldiers and veterans can mix three special weapons",()=>{
  const {set,report}=start("Veteran Squad");
  set("Veterans","Veteran Weapons Team");
  set("Veterans","Veteran with special weapon",3);
  set("Special weapon (replaces lasgun)","Meltagun",1,1);
  const r=set("Special weapon (replaces lasgun)","Plasma Gun",1,2);
  assert.equal(r.models,9);
  assert.equal(profile(r,"Veteran").count,4);
  assert.deepEqual(["Flamer","Meltagun","Plasma Gun"].map(s=>profile(r,s).count),[1,1,1]);
  assert.deepEqual(r.warnings,[]);
  set("Veterans","Veteran Weapons Team",0);
  assert.equal(profile(report(),"Veteran").count,6);
  assert.equal(report().cost,100);
  set("Doctrines","Grenadiers");
  const v=report();
  assert.equal(profile(v,"Veteran").stats.Sv,"4+");
  assert.equal(profile(v,"Carapace Armour").count,10);
  assert(!profile(v,"Flak Armour"));
  assert.equal(profile(start("Veteran Squad").report(),"Veteran").stats.Sv,"5+");
});

test("a tank ace belongs to one vehicle, while camo netting is bought for the whole squadron",()=>{
  const {set}=start("Leman Russ Squadron");
  set("Leman Russ tanks","Leman Russ Battle Tank",2);
  set("Leman Russ Battle Tank","Knight Commander Pask",1,1);
  const r=set("Leman Russ Squadron","Camo Netting (whole squadron)");
  assert.equal(r.cost,390);
  assert.equal(profile(r,"Leman Russ Battle Tank · Pask").stats.BS,"4");
  assert.equal(profile(r,"Leman Russ Battle Tank").stats.BS,"3");
  assert.equal(profile(r,"Camo Netting").count,2);
  assert.deepEqual(r.warnings,[]);
});

test("Guard characters use their own rules, armour and weapons",()=>{
  const {set,report}=start("Company Command Squad");
  assert.deepEqual(report().rules.map(r=>r.name),["Senior Officer"]);
  const creed=set("Commander","Lord Castellan Creed");
  assert.deepEqual(creed.rules.map(r=>r.name),["Supreme Commander","Tactical Genius"]);
  assert.match(profile(creed,"Two hot-shot laspistols (twin-linked)").stats.Type,/Twin-linked/);
  assert.equal(profile(set("Company Command Squad","Nork Deddog"),"Carapace Armour").count,2);
  assert(!start("Guardsman Marbo").report().rules.some(r=>r.name==="Independent Character"));
});
