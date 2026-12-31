"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const Army=require("../engine.js");
const Battle=require("../battle-units.js");
const State=require("../battle-state.js");
global.window={catalogues:{}};
for(const game of ["hh","fifth","tow"])
  require((process.env.PUBLIC_BUILD?"../dist/site/data/":"../data/")+game+".js");
const {hh,fifth,tow}=window.catalogues;

function prepare(db,faction,name){
  const f=db.factions.find(f=>f.name===faction);
  const id=f.units.find(i=>db.nodes[i].name===name);
  assert.ok(id,name);
  const u={id,faction:f.id,key:"u1",loadoutVersion:3,choices:{}};
  const report=()=>Army.evaluate(db,u);
  const entries=state=>Battle.build(db,{units:[u]},state);
  const pick=(parent,option,value=1,index=0)=>{
    const p=report().chosen.filter(c=>c.n.name===parent &&
      c.n.children?.some(i=>db.nodes[i].name===option))[index];
    assert.ok(p,parent+" / "+option+" #"+index);
    const c=Army.options(db,p.n,p.path,u.choices).find(c=>c.n.name===option);
    Army.setQty(db,u,c.path,value);
    return c.path;
  };
  return {u,report,pick,entries};
}
const profileCount=(r,name)=>r.profiles.find(p=>p.name===name)?.count||0;
const live=(e,s,name)=>Battle.weapons(e,s).find(p=>p.name===name)?.count||0;

test("a version 2 Predator squadron carries every existing selection to each hull once",()=>{
  const {u,pick,report,entries}=prepare(hh,"Blood Angels","Predator Squadron");
  const root=pick("Predator Squadron","Predator",3);
  pick("Main Weapon","Flamestorm Cannon");
  pick("Sponson Mounted Weapons","Lascannon");
  u.loadoutVersion=2;
  const old=JSON.stringify(u);
  const oldEntries=entries({game:"hh"});
  assert.equal(oldEntries.length,1);
  assert.equal(oldEntries[0].report.cost,405);
  assert.equal(profileCount(oldEntries[0].report,"Flamestorm Cannon"),3);
  assert.equal(JSON.stringify(u),old);
  Army.upgrade(hh,u);
  assert.equal(u.loadoutVersion,3);
  assert.equal(report().cost,405);
  assert.equal(profileCount(report(),"Lascannon"),3);
  assert.equal(profileCount(report(),"Predator Cannon"),0);
  assert.ok(Object.keys(u.choices).every(k=>Army.validPath(hh,u,k)));
  const replacement=pick("Main Weapon","Predator Cannon",1,1);
  assert.ok(replacement.startsWith(root+"~1/"));
  assert.equal(report().cost,390);
  assert.equal(profileCount(report(),"Flamestorm Cannon"),2);
  assert.equal(profileCount(report(),"Predator Cannon"),1);
  const cards=entries();
  assert.deepEqual(cards.map(e=>e.slot),["",root+"~1",root+"~2"]);
  assert.deepEqual(cards.map(e=>live(e,null,"Flamestorm Cannon")),[1,0,1]);
  assert.deepEqual(cards.map(e=>live(e,null,"Lascannon")),[2,2,2]);
  const copy=structuredClone(u);
  Army.upgrade(hh,u);
  assert.deepEqual(u,copy);
  assert.equal(Army.validPath(hh,u,replacement.replace("~1","~4")),false);
  pick("Predator Squadron","Predator",1);
  assert.ok(!Object.keys(u.choices).some(k=>k.includes("~")));
  pick("Predator Squadron","Predator",2);
  assert.equal(profileCount(report(),"Flamestorm Cannon"),1);
  assert.equal(profileCount(report(),"Predator Cannon"),1);
});

test("Heresy talons retain separate guns, wounds and casualty ownership",()=>{
  const {pick,report,entries}=prepare(hh,"Blood Angels","Contemptor Dreadnought Talon");
  pick("Contemptor Dreadnought Talon","Contemptor Dreadnought",2);
  pick("Weapon Option 2","Kheres Assault Cannon",1,1);
  assert.equal(report().cost,365);
  const [entry]=entries();
  assert.equal(entry.max,2);
  assert.deepEqual(entry.tracks.map(t=>t.wounds),[6,6]);
  const state=State.create("hh",[entry]);
  State.wound(entry,state,1,-5);
  assert.equal(live(entry,state,"Kheres Assault Cannon"),1);
  State.wound(entry,state,1,-1);
  assert.equal(live(entry,state,"Kheres Assault Cannon"),0);
  assert.equal(live(entry,state,"Gravis Bolt Cannon"),1);
  assert.equal(live(entry,state,"Gravis Power Fist"),1);
});

test("Heresy armour modifiers apply only to the individual who bought the upgrade",()=>{
  const {pick,report}=prepare(hh,"Blood Angels","Apothecarion Detachment");
  pick("Apothecarion Detachment","Apothecary",2);
  pick("Armour","Artificer Armour",1,1);
  assert.deepEqual(report().profiles.filter(p=>p.name==="Apothecary").map(p=>p.stats.Save).sort(),["2+","3+"]);
  assert.equal(report().cost,100);
  pick("Armour","Artificer Armour");
  assert.equal(profileCount(report(),"Apothecary"),2);
  assert.equal(report().profiles.find(p=>p.name==="Apothecary").stats.Save,"2+");
  assert.equal(report().cost,110);
});

test("Blood Angels fifth-edition gunners mix heavy weapons without sharing an upgrade",()=>{
  const {u,pick,report,entries}=prepare(fifth,"Blood Angels","Devastator Squad");
  pick("Squad","Space Marine",2);
  pick("Squad","Space Marine Heavy Gunner",2);
  pick("Loadout","Lascannon");
  pick("Loadout","Plasma Cannon",1,1);
  assert.equal(profileCount(report(),"Lascannon"),1);
  assert.equal(profileCount(report(),"Plasma Cannon"),1);
  assert.equal(report().models,5);
  assert.deepEqual(report().warnings,[]);
  assert.ok(Object.keys(u.choices).every(k=>Army.validPath(fifth,u,k)));
  const [entry]=entries();
  const state=State.create("fifth",[entry]);
  const first=entry.tracks.findIndex(t=>t.label==="Space Marine Heavy Gunner 1");
  assert.ok(first>=0);
  const index=entry.tracks.slice(0,first).reduce((sum,t)=>sum+t.count,0);
  State.wound(entry,state,index,-1);
  assert.equal(live(entry,state,"Lascannon"),0);
  assert.equal(live(entry,state,"Plasma Cannon"),1);
});

test("Gyrocopters mix guns while collective and rank-and-file models keep one control",()=>{
  const {pick,report}=prepare(tow,"Dwarfen Mountain Holds","Gyrocopters");
  pick("Gyrocopters","Gyrocopter",2);
  pick("Weapon","Clattergun",1,1);
  assert.equal(report().cost,130);
  assert.equal(profileCount(report(),"Clattergun"),1);
  assert.equal(profileCount(report(),"Steam Gun"),1);
  for(const [db,faction,name,model] of [
    [tow,"Kingdom of Bretonnia","Peasant Bowmen","Peasant Bowman"],
    [hh,"Blood Angels","Tactical Squad","Legionary"],
    [fifth,"Necrons","Tomb Blade Squadron","Tomb Blade"]
  ]){
    const f=db.factions.find(x=>x.name===faction);
    const id=f.units.find(i=>db.nodes[i].name===name)||f.units.find(i=>db.nodes[i].name.includes(model));
    const r=Army.evaluate(db,{id});
    const c=r.chosen.find(x=>x.n.name===model);
    assert.ok(c,model);
    assert.equal(!!Army.separate(db,r.root,c),false);
  }
});

test("version 2 Guard paths and version 3 imports retain mixed loadouts, aliases and costs",()=>{
  const {u,pick,report}=prepare(fifth,"Imperial Guard","Infantry Platoon");
  pick("Infantry Squad","Commissar",1,1);
  pick("Infantry Squad","Chimera (dedicated transport)");
  const [command,first,second]=report().squads;
  u.squadNames={[second.path]:"Raven"};
  u.inscriptions={[first.path]:{alias:"Vanguard",comment:"Hold the line."}};
  const original=structuredClone(u);
  for(const version of [2,3]){
    const loaded=JSON.parse(JSON.stringify({...u,loadoutVersion:version}));
    Army.upgrade(fifth,loaded);
    assert.deepEqual(loaded,original);
    assert.deepEqual(Army.evaluate(fifth,loaded).squads.map(s=>s.report.cost),[command.report.cost,105,85]);
  }
});
