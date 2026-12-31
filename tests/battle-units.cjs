"use strict";

const {test}=require("node:test");
const assert=require("node:assert/strict");
const A=require("../engine.js");
const B=require("../battle-units.js");
const State=require("../battle-state.js");
global.window={catalogues:{}};
for(const game of ["fifth","hh","tow"])
  require((process.env.PUBLIC_BUILD?"../dist/site/data/":"../data/")+game+".js");
const {fifth:db,hh,tow}=window.catalogues;
const guard=db.factions.find(f=>f.name==="Imperial Guard");

function unit(name,key="u1",f=guard,data=db) {
  const id=f.units.find(id=>data.nodes[id].name===name);
  assert.ok(id,"Missing "+name);
  return {id,key,faction:f.id,choices:{},loadoutVersion:2};
}
function pick(u,parent,name,qty=1,index=0) {
  const p=A.evaluate(db,u).chosen.filter(c=>c.n.name===parent)[index];
  assert.ok(p,"Missing "+parent);
  const c=A.options(db,p.n,p.path,u.choices).find(c=>c.n.name===name);
  assert.ok(c,"Missing "+name);
  A.setQty(db,u,c.path,qty);
  return c.path;
}
const build=(...units)=>B.build(db,{units});

test("disabling one of two identical Hydra guns keeps the other and undo restores both",()=>{
  const [entry]=build(unit("Hydra Flak Tank Battery"));
  const state=State.create("fifth",[entry]);
  const mounts=entry.mounts.filter(m=>m.label.includes("Hydra Autocannon"));
  const count=()=>B.weapons(entry,state).find(p=>p.name.includes("Hydra Autocannon"))?.count||0;
  assert.equal(mounts.length,2);
  assert.notEqual(mounts[0].marker,mounts[1].marker);
  assert.equal(count(),2);
  State.toggle(entry,state,mounts[0].marker);
  assert.equal(count(),1);
  assert(B.weapons(entry,state).some(p=>p.name==="Heavy Bolter"));
  State.toggle(entry,state,mounts[0].marker);
  assert.equal(count(),2);
});
const profiles=entry=>entry.report.profiles.map(p=>p.name);
const points=entries=>entries.reduce((sum,e)=>sum+e.report.cost,0);
const platoon="Infantry Platoon", infantry="Infantry Squad", command="Platoon Command Squad";
const chimera="Chimera (dedicated transport)";

test("platoon squads, their assigned Chimeras and Conscripts keep isolated profiles, IDs and wounds",()=>{
  const u=unit(platoon);
  pick(u,platoon,"Conscripts");
  pick(u,"Conscripts","Conscript",50);
  pick(u,command,chimera);
  pick(u,"Officer","Commander Chenkov");
  pick(u,infantry,chimera,1,1);
  pick(u,infantry,"Commissar",1,1);
  pick(u,"Guardsmen","Heavy Weapons Team",1,1);
  u.squadNames={[A.evaluate(db,u).squads[1].path]:"The Ash Guard"};
  u.extras=[{name:"Campaign adjustment",qty:1,cost:8}];
  const snapshot=JSON.stringify(u);
  const entries=build(u);
  const [officer,commandCar,a,b,infantryCar,conscripts]=entries;
  assert.equal(entries.length,6);
  assert.equal(a.group,"Infantry Platoon 1");
  assert.equal(a.label,"The Ash Guard");
  assert.equal(b.label,"Infantry Squad 2");
  assert.deepEqual(entries.map(e=>e.max),[5,1,9,11,1,50]);
  assert.deepEqual(entries.map(e=>e.vehicle),[false,true,false,false,true,false]);
  assert.equal(officer.commandVehicle,commandCar.id);
  assert.equal(commandCar.attachedTo,officer.id);
  assert.equal(infantryCar.attachedTo,b.id);
  assert.equal(b.commandVehicle,infantryCar.id);
  assert.equal(commandCar.report.cost,55);
  assert.equal(officer.tracks.at(-1).label,"Commander Chenkov");
  assert.equal(officer.tracks.at(-1).wounds,2);
  assert.deepEqual(a.tracks[0],{label:"Guardsman",count:7,wounds:1});
  assert.equal(a.tracks.find(t=>t.label==="Heavy Weapons Team").wounds,2);
  assert.equal(b.tracks[0].count,9);
  assert.deepEqual(conscripts.tracks,[{label:"Conscript",count:50,wounds:1}]);
  assert.ok(!profiles(officer).includes("Chimera"));
  assert.ok(commandCar.report.rules.some(rule=>rule.name==="Mobile Command Vehicle"));
  assert.ok(!officer.report.rules.some(rule=>rule.name==="Mobile Command Vehicle"));
  assert.ok(!profiles(a).includes("Commissar"));
  assert.ok(profiles(b).includes("Commissar"));
  assert.ok(!profiles(infantryCar).includes("Guardsman"));
  assert.equal(points(entries),A.evaluate(db,u).cost);
  assert.equal(JSON.stringify(u),snapshot);
  assert.deepEqual(entries.map(e=>e.id),build(u).map(e=>e.id));
  assert.throws(()=>{a.tracks[0].count=1;},TypeError);
  assert.throws(()=>{a.report.root.name="Changed";},TypeError);
  assert.ok(!Object.isFrozen(db.nodes[u.id]));
});

test("duplicates across platoons are distinct and legacy shared equipment expands without roster mutation",()=>{
  const first=unit(platoon);
  delete first.loadoutVersion;
  pick(first,infantry,"Commissar");
  const old=structuredClone(first);
  const second={...first,key:"u2"};
  const entries=build(first,second);
  assert.deepEqual(first,old);
  assert.deepEqual(entries.map(e=>e.max),[5,11,11,5,11,11]);
  assert.equal(new Set(entries.map(e=>e.id)).size,entries.length);
  assert.equal(new Set(entries.map(e=>e.label)).size,entries.length);
  assert.ok(entries.every(e=>/^[A-Za-z0-9_-]+$/.test(e.id)));
  assert.deepEqual(build(second,first).filter(e=>e.key===first.key).map(e=>e.id),entries.slice(0,3).map(e=>e.id));
});

test("mixed squadron distinguishes Pask, weapons, shared equipment and per-hull costs",()=>{
  const u=unit("Leman Russ Squadron"),tank="Leman Russ Battle Tank";
  pick(u,"Leman Russ tanks",tank,2);
  pick(u,"Leman Russ Squadron","Camo Netting (whole squadron)");
  pick(u,tank,"Knight Commander Pask");
  pick(u,"Hull weapon","Lascannon",1,1);
  const entries=build(u);
  assert.equal(entries.length,2);
  assert.deepEqual(entries.map(e=>e.report.cost),[220,185]);
  assert.equal(points(entries),A.evaluate(db,u).cost);
  assert.deepEqual(entries.map(e=>e.report.profiles.find(p=>p.type==="Vehicle").stats.BS),["4","3"]);
  assert.match(entries[0].label,/Pask/);
  assert.ok(!profiles(entries[0]).includes("Lascannon"));
  assert.ok(profiles(entries[1]).includes("Lascannon"));
  assert.ok(entries.every(e=>e.max===1 && e.vehicle && profiles(e).includes("Camo Netting")));
  assert.ok(entries[0].report.chosen.some(c=>c.n.name==="Knight Commander Pask"));
  assert.ok(!entries[1].report.chosen.some(c=>c.n.name==="Knight Commander Pask"));
});

test("mixed weapons and multi-wound models use distinct tracks",()=>{
  const u=unit(platoon);
  pick(u,platoon,"Heavy Weapons Squad");
  pick(u,platoon,"Special Weapons Squad");
  pick(u,"Heavy weapons (one per team)","Mortar",2);
  pick(u,"Heavy weapons (one per team)","Lascannon");
  const [,,,heavy,special]=build(u);
  assert.deepEqual(heavy.tracks,[
    {label:"Heavy Weapons Team · Mortar",count:2,wounds:2},
    {label:"Heavy Weapons Team · Lascannon",count:1,wounds:2}
  ]);
  assert.deepEqual(special.tracks,[
    {label:"Guardsman",count:3,wounds:1},
    {label:"Guardsman · Flamer",count:3,wounds:1}
  ]);
  const veterans=unit("Veteran Squad");
  pick(veterans,"Veterans","Veteran with special weapon",2);
  pick(veterans,"Special weapon (replaces lasgun)","Meltagun");
  pick(veterans,"Special weapon (replaces lasgun)","Plasma Gun",1,1);
  assert.deepEqual(build(veterans)[0].tracks.map(t=>t.label),["Veteran","Veteran · Meltagun","Veteran · Plasma Gun","Veteran Sergeant"]);
  const [ogryns]=build(unit("Ogryn Squad"));
  assert.deepEqual(ogryns.tracks.map(t=>[t.count,t.wounds]),[[2,3],[1,3]]);
  const company=unit("Company Command Squad");
  pick(company,"Commander","Lord Castellan Creed");
  pick(company,"Veterans","Colour Sergeant Kell");
  assert.deepEqual(build(company)[0].tracks.map(t=>[t.label,t.wounds]),
    [["Veteran",1],["Colour Sergeant Kell",2],["Lord Castellan Creed",3]]);
});

test("mandatory transport, dedicated transport group and attached Centaur each split once",()=>{
  const colonel=unit("Colonel 'Snake' Stranski");
  const storm=unit("Storm Trooper Squad","u2");
  pick(storm,"Storm Trooper Squad","Centaur (dedicated transport)");
  const marines=db.factions.find(f=>f.name==="Space Marines");
  const tactical=unit("Tactical Squad","u3",marines);
  pick(tactical,"Dedicated transport","Rhino");
  const entries=build(colonel,storm,tactical);
  assert.deepEqual(entries.map(e=>e.vehicle),[false,true,false,true,false,true]);
  assert.equal(entries[2].commandVehicle,undefined);
  assert.equal(entries[3].attachedTo,entries[2].id);
  assert.equal(entries[5].label,"Rhino");
  assert.equal(points(entries),[colonel,storm,tactical].reduce((sum,u)=>sum+A.evaluate(db,u).cost,0));
});

test("Heresy hull points and mounted Old World models retain one track per model type",()=>{
  const angels=hh.factions.find(f=>f.name==="Blood Angels");
  const [praetor,tank]=B.build(hh,{units:[unit("Praetor","u1",angels,hh),unit("Predator Squadron","u2",angels,hh)]});
  assert.equal(praetor.tracks[0].wounds,3);
  assert.equal(tank.vehicle,true);
  assert.equal(tank.tracks[0].wounds,3);
  const knights=unit("Pegasus Knights","u1",tow.factions.find(f=>f.name==="Kingdom of Bretonnia"),tow);
  const [pegasus]=B.build(tow,{units:[knights]});
  assert.deepEqual(pegasus.tracks,[{label:"Pegasus Knight",count:3,wounds:2}]);
});

test("every fifth-edition default has positive model tracks and retains its roster price",()=>{
  for(const f of db.factions)for(const id of f.units){
    const u={id,faction:f.id,key:"test",choices:{},loadoutVersion:2};
    const entries=build(u);
    assert.equal(points(entries),A.evaluate(db,u).cost,db.nodes[id].name);
    for(const entry of entries){
      assert.equal(entry.max,Math.max(1,entry.report.models));
      assert.equal(entry.max,entry.tracks.reduce((sum,t)=>sum+t.count,0));
      assert.ok(entry.tracks.every(t=>t.count>=1 && t.wounds>=1));
    }
  }
});

const live=(entry,state)=>Object.fromEntries(B.weapons(entry,state).map(p=>[p.name,p.count]));
function modelIndex(entry,label){
  let index=0;
  for(const t of entry.tracks){
    if(t.label===label)return index;
    index+=t.count;
  }
  assert.fail("Missing track "+label);
}

test("casualties remove only their own rifles and special weapons, with restoration and destruction",()=>{
  const u=unit("Veteran Squad");
  pick(u,"Doctrines","Demolitions");
  pick(u,"Veterans","Veteran with special weapon",2);
  pick(u,"Special weapon (replaces lasgun)","Meltagun");
  pick(u,"Special weapon (replaces lasgun)","Plasma Gun",1,1);
  const [entry]=build(u),state=State.create("fifth",[entry]);
  const initial={Lasgun:7,Laspistol:1,Meltagun:1,"Plasma Gun":1,"Demolition Charge":1};
  assert.deepEqual(live(entry,state),initial);
  State.adjust(entry,state,-2);
  const plasma=modelIndex(entry,"Veteran · Plasma Gun");
  State.wound(entry,state,plasma,-1);
  assert.deepEqual(live(entry,state),{Lasgun:5,Laspistol:1,Meltagun:1,"Demolition Charge":1});
  State.wound(entry,state,plasma,1);
  assert.deepEqual(live(entry,state),{...initial,Lasgun:5});
  State.toggle(entry,state,"Destroyed");
  assert.deepEqual(B.weapons(entry,state),[]);
  State.toggle(entry,state,"Destroyed");
  assert.deepEqual(live(entry,state),initial);
  assert.equal(entry.report.profiles.find(p=>p.name==="Lasgun").count,7);
});

test("team losses remove both missile profiles and their rifle only on the final wound",()=>{
  const u=unit(platoon);
  pick(u,platoon,"Heavy Weapons Squad");
  pick(u,"Heavy weapons (one per team)","Mortar",2);
  pick(u,"Heavy weapons (one per team)","Missile Launcher");
  const heavy=build(u).at(-1),state=State.create("fifth",[heavy]);
  const index=modelIndex(heavy,"Heavy Weapons Team · Missile Launcher");
  State.wound(heavy,state,index,-1);
  assert.deepEqual(live(heavy,state),{Mortar:2,Lasgun:3,"Missile Launcher (Frag)":1,"Missile Launcher (Krak)":1});
  State.wound(heavy,state,index,-1);
  assert.deepEqual(live(heavy,state),{Mortar:2,Lasgun:2});
  State.adjust(heavy,state,-1);
  assert.deepEqual(live(heavy,state),{Mortar:1,Lasgun:1});
});

test("a special squad loses the replacement gun, while a demolition charge carrier keeps a rifle",()=>{
  const u=unit(platoon),group="Three Guardsmen must take one of";
  pick(u,platoon,"Special Weapons Squad");
  pick(u,group,"Flamer",2);
  pick(u,group,"Demolition Charge");
  const special=build(u).at(-1),state=State.create("fifth",[special]);
  const damage=label=>State.wound(special,state,modelIndex(special,label),-1);
  assert.deepEqual(live(special,state),{Lasgun:4,Flamer:2,"Demolition Charge":1});
  damage("Guardsman · Flamer");
  assert.deepEqual(live(special,state),{Lasgun:4,Flamer:1,"Demolition Charge":1});
  damage("Guardsman · Demolition Charge");
  assert.deepEqual(live(special,state),{Lasgun:3,Flamer:1});
});

test("officer weapons disappear when their owner falls, even on a renamed weapon profile",()=>{
  const u=unit("Company Command Squad");
  pick(u,"Commander","Lord Castellan Creed");
  pick(u,"Veterans","Colour Sergeant Kell");
  const [entry]=build(u),state=State.create("fifth",[entry]);
  const creed=modelIndex(entry,"Lord Castellan Creed");
  State.wound(entry,state,creed,-2);
  assert.deepEqual(live(entry,state),{Lasgun:3,Laspistol:1,"Two hot-shot laspistols (twin-linked)":1});
  State.wound(entry,state,creed,-1);
  assert.deepEqual(live(entry,state),{Lasgun:3,Laspistol:1});
  State.wound(entry,state,modelIndex(entry,"Colour Sergeant Kell"),-2);
  assert.deepEqual(live(entry,state),{Lasgun:3});
});
