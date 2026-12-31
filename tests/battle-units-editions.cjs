"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const Army=require("../engine.js");
const Battle=require("../battle-units.js");
const State=require("../battle-state.js");
const Codex=require("../codex-data.js");
const sample=require("./codex-examples.cjs");
global.window={catalogues:{}};
for(const game of ["hh","tow","fifth"])
  require((process.env.PUBLIC_BUILD?"../dist/site/data/":"../data/")+game+".js");
const {hh,tow,fifth}=window.catalogues;

function choice(db,faction,name){
  const f=db.factions.find(f=>f.name===faction);
  const id=f.units.find(i=>db.nodes[i].name===name);
  assert.ok(id,name);
  const unit={key:"u1",id,faction:f.id,choices:{},loadoutVersion:2};
  const army={units:[unit],side:f.side};
  const pick=(parent,item,qty=1)=>{
    const p=Army.evaluate(db,unit).chosen.find(c=>c.n.name===parent &&
      c.n.children?.some(i=>db.nodes[i].name===item));
    assert.ok(p,parent+" / "+item);
    const c=Army.options(db,p.n,p.path,unit.choices).find(c=>c.n.name===item);
    Army.setQty(db,unit,c.path,qty);
  };
  const cards=saved=>Battle.build(db,army,saved);
  return {unit,army,pick,cards};
}
const live=(unit,state,name)=>Battle.weapons(unit,state).find(p=>p.name===name)?.count||0;
const sum=units=>units.reduce((n,u)=>n+u.report.cost,0);

test("new Heresy battle splits an equipped Rhino, old saves retain original cards and damage indices",()=>{
  const roster=sample(hh,"hh"),snapshot=JSON.stringify(roster);
  const legacy=Battle.build(hh,roster,{game:"hh"});
  const oldSquad=legacy.find(u=>u.label==="Tactical Squad");
  const saved=State.create("hh",legacy);
  State.wound(oldSquad,saved,9,-1);
  const resumed=Battle.build(hh,roster,JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(resumed.map(e=>e.id),Object.keys(saved.units));
  assert.equal(resumed.length,9);
  assert.equal(oldSquad.report.cost,165);
  assert.equal(State.health(resumed.find(u=>u.id===oldSquad.id),saved,9),0);

  const current=Battle.build(hh,roster);
  const squad=current.find(u=>u.label==="Tactical Squad");
  const transport=current.find(u=>u.attachedTo===squad.id);
  assert.equal(current.length,10);
  assert.equal(squad.id,oldSquad.id);
  assert.equal(squad.slot,"");
  assert.equal(transport.label,"Rhino Transport");
  assert.equal(transport.tracks[0].wounds,3);
  assert.equal(transport.report.cost,35);
  assert.equal(squad.report.cost,130);
  assert.equal(sum(current),sum(legacy));
  assert.equal(live(transport,null,"Twin-linked Bolter"),1);
  assert.equal(live(squad,null,"Twin-linked Bolter"),0);
  const state={...State.create("hh",current),layout:2};
  State.wound(transport,state,0,-2);
  State.adjust(squad,state,-1);
  assert.equal(live(squad,state,"Bolt Pistol"),8);
  assert.equal(live(squad,state,"Bolter"),9);
  assert.equal(live(squad,state,"Plasma Pistol"),1);
  State.wound(squad,state,9,-1);
  assert.equal(live(squad,state,"Plasma Pistol"),0);
  const restored=Battle.build(hh,roster,JSON.parse(JSON.stringify(state)));
  assert.equal(State.health(restored.find(u=>u.id===transport.id),state,0),1);
  assert.equal(JSON.stringify(roster),snapshot);
});

test("repeated Solar Auxilia sections receive distinct transports and a single points adjustment",()=>{
  const {unit,pick,cards}=choice(hh,"Solar Auxilia","Infantry Tercio");
  pick("Infantry Tercio","Rifle Sections",2);
  pick("Dedicated Transports","Aurox Transport");
  unit.extras=[{name:"Supply",qty:1,cost:5}];
  const [section,a,b]=cards();
  assert.equal(section.max,20);
  assert.equal(section.report.cost,125);
  assert.equal(a.attachedTo,section.id);
  assert.equal(b.attachedTo,section.id);
  assert.notEqual(a.slot,b.slot);
  assert.notEqual(a.id,b.id);
  assert.equal(a.report.cost,30);
  assert.equal(b.report.cost,30);
  assert.equal(sum(cards()),Army.evaluate(hh,unit).cost);
  const state=State.create("hh",cards());
  State.adjust(section,state,-3);
  assert.equal(live(section,state,"Lasrifle (Volley)"),17);
  assert.equal(live(section,state,"Lasrifle (Blast Charger)"),17);
});

test("Heresy squadrons track hulls, dual sponsons and each hull point independently",()=>{
  const {pick,cards,army}=choice(hh,"Blood Angels","Predator Squadron");
  pick("Predator Squadron","Predator",2);
  pick("Sponson Mounted Weapons","Lascannon");
  const [first,second]=cards(),state=State.create("hh",cards());
  assert.equal(first.slot,"");
  assert.ok(second.slot);
  assert.equal(cards({}).length,1);
  assert.equal(sum(cards()),sum(cards({})));
  assert.equal(live(first,state,"Lascannon"),2);
  const mounts=first.mounts.filter(m=>m.label.startsWith("Lascannon"));
  assert.equal(mounts.length,2);
  State.toggle(first,state,mounts[0].marker);
  assert.equal(live(first,state,"Lascannon"),1);
  assert.equal(live(second,state,"Lascannon"),2);
  State.wound(first,state,0,-3);
  assert.deepEqual(Battle.weapons(first,state),[]);
  assert.equal(State.health(second,state,0),3);
  assert.equal(Codex.build(hh,army).units[0].weapons.find(p=>p.name==="Lascannon").count,2);
});

test("Old World champions inherit rank weapons and mounts without adding another model",()=>{
  const roster=sample(tow,"tow");
  const units=Battle.build(tow,roster),state=State.create("tow",units);
  const duke=units.find(u=>u.label==="Duke");
  assert.equal(duke.max,1);
  assert.equal(duke.tracks[0].wounds,5);
  assert.equal(Battle.build(tow,roster,{}).find(u=>u.label==="Duke").tracks[0].wounds,4);
  const knights=units.find(u=>u.label==="Pegasus Knights");
  assert.deepEqual(knights.tracks,[
    {label:"Pegasus Knight",count:2,wounds:2},
    {label:"First Knight",count:1,wounds:2}
  ]);
  const codex=Codex.build(tow,roster).units.find(u=>u.label===knights.label);
  assert.equal(codex.stats.find(p=>p.name==="Pegasus Knight").count,2);
  assert.equal(codex.stats.find(p=>p.name==="Barded Pegasus").count,3);
  State.wound(knights,state,2,-1);
  assert.equal(live(knights,state,"Lance"),3);
  State.wound(knights,state,2,-1);
  assert.equal(live(knights,state,"Lance"),2);
  assert.equal(live(knights,state,"Hand Weapon"),4);
  const archers=units.find(u=>u.label==="Peasant Bowmen");
  State.adjust(archers,state,-3);
  const bows=Battle.weapons(archers,state).find(p=>p.name==="Longbow");
  assert.equal(bows.count,9);
  assert.equal(bows.stats.Range,bows.stats.R);
  assert.equal(bows.stats["Str."],bows.stats.S);
  assert.ok(bows.stats.Type);
});

test("fifth-edition Marines retain exchanged rifles on the right models and lose both missile modes together",()=>{
  const {pick,cards}=choice(fifth,"Space Marines","Tactical Squad");
  pick("Tactical Squad","Space Marine",9);
  pick("Special weapon (ten models; replaces a boltgun)","Plasma Gun");
  pick("Heavy weapon (ten models; replaces a boltgun)","Missile Launcher");
  const [entry]=cards();
  assert.deepEqual(entry.tracks.map(t=>t.count),[7,1,1,1]);
  assert.deepEqual(cards({})[0].tracks.map(t=>t.count),[9,1]);
  assert.equal(live(cards({})[0],null,"Boltgun"),8);
  const state=State.create("fifth",[entry]);
  State.wound(entry,state,8,-1);
  assert.equal(live(entry,state,"Missile Launcher (Frag)"),0);
  assert.equal(live(entry,state,"Missile Launcher (Krak)"),0);
  assert.equal(live(entry,state,"Plasma Gun"),1);
  assert.equal(live(entry,state,"Boltgun"),8);
  assert.equal(live(entry,state,"Bolt Pistol"),9);
  State.adjust(entry,state,-2);
  assert.equal(live(entry,state,"Boltgun"),6);
});

test("older fifth-edition vehicle records retain their original combined transport",()=>{
  const {cards}=choice(fifth,"Imperial Guard Armoured Battlegroup","Armoured Fist Squad");
  const [squad,chimera]=cards();
  assert.equal(chimera.label,"Chimera");
  assert.equal(chimera.attachedTo,squad.id);
  assert.equal(live(squad,null,"Multi-laser"),0);
  assert.equal(live(chimera,null,"Multi-laser"),1);
  const old=cards({game:"fifth"});
  assert.equal(old.length,1);
  assert.equal(old[0].id,squad.id);
  assert.equal(sum(cards()),sum(old));
});

test("all distinct selectable Heresy transport branches split and preserve points",t=>{
  const seen=new Set();
  for(const f of hh.factions)for(const id of f.units){
    const unit={key:"u",faction:f.id,id,choices:{},loadoutVersion:2};
    for(const branch of Army.evaluate(hh,unit).chosen.filter(c=>c.n.kind==="group" && /dedicated transport/i.test(c.n.name))){
      for(const child of Army.options(hh,branch.n,branch.path,unit.choices)){
        const pair=branch.id+"/"+child.id;
        if(seen.has(pair))continue;
        seen.add(pair);
        const copy=structuredClone(unit);
        Army.setQty(hh,copy,child.path,1);
        const entries=Battle.build(hh,{units:[copy]});
        const split=entries.find(e=>e.attachedTo===entries[0].id);
        const label=f.name+" / "+hh.nodes[id].name+" / "+child.n.name;
        assert.ok(split?.vehicle,label);
        assert.ok(!entries[0].report.chosen.some(c=>c.path===child.path),label);
        assert.ok(entries.every(u=>u.report.cost>=0),label);
        assert.equal(sum(entries),Army.evaluate(hh,copy).cost,label);
      }
    }
  }
  assert.ok(seen.size>600);
  t.diagnostic("Checked "+seen.size+" distinct transport selections.");
});
