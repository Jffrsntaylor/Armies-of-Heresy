"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const Army = require("../engine.js");
const Validation = require("../validation.js");
global.window = {catalogues:{}};
require(process.env.PUBLIC_BUILD ? "../dist/site/data/fifth.js" : "../data/fifth.js");
const db = window.catalogues.fifth;
const guard = db.factions.find(f => f.name === "Imperial Guard");
const marines = db.factions.find(f => f.name === "Space Marines");
const command = "Company Command Squad", platoon = "Infantry Platoon", veterans = "Veteran Squad";
const chimera = "Chimera (dedicated transport)", centaur = "Centaur (dedicated transport)";

function roster(...names) {
  const army = {forces:[guard.id], units:[], limit:5000};
  const add = (name,f=guard) => {
    const id = f.units.find(id => db.nodes[id].name === name);
    assert.ok(id, "Missing " + name);
    const u = {key:"u"+army.units.length, faction:f.id, id, choices:{}, loadoutVersion:2};
    army.units.push(u);
    return u;
  };
  for (const name of names) add(name);
  const evaluate = () => new Map(army.units.map(u => [u.key,Army.evaluate(db,u)]));
  const check = () => Validation.check(db,army,evaluate());
  const issues = pattern => check().issues.filter(i => pattern.test(i.message));
  return {army,add,evaluate,check,issues};
}

// Set exact group counts as they could appear in an imported save. This lets
// us test underfilled and overfilled selections as well as normal UI choices.
function pick(u,parent,name,qty=1,index=0) {
  const p = Army.evaluate(db,u).chosen.filter(c => c.n.name === parent)[index];
  assert.ok(p,parent+" #"+index);
  const c = Army.options(db,p.n,p.path,u.choices).find(c => c.n.name === name);
  assert.ok(c,parent+" / "+name);
  if (p.n.kind === "group" && Army.high(p.n) === 1) Army.setQty(db,u,c.path,qty);
  else u.choices[c.path] = qty;
  return c.path;
}

test("one standard Guard chart, including exact limits for every role",()=>{
  const list = roster();
  assert.deepEqual(list.check().issues.map(x=>x.role),["HQ","Troops"]);
  const limits = [
    ["HQ",1,2,command], ["Troops",2,6,veterans], ["Elites",0,3,"Ratling Squad"],
    ["Fast Attack",0,3,"Scout Sentinel Squadron"], ["Heavy Support",0,3,"Ordnance Battery"]
  ];
  for (const [,,max,name] of limits) for (let i=0;i<max;i++) list.add(name);
  assert.deepEqual(list.check().slots,limits.map(([role,min,max])=>({role,min,max,count:max})));
  assert.deepEqual(list.check().issues,[]);
  for (const [,,,name] of limits) list.add(name);
  assert.equal(list.issues(/slot limit/).length,5);
});

test("every core default passes its selection checks and every supplement prompts review",()=>{
  for (const id of guard.units) {
    const root = db.nodes[id];
    const list = roster(root.name);
    const checks = list.check().issues.filter(i=>i.key);
    assert.deepEqual(checks.map(i=>i.review),root.expansion ? [true] : [],root.name);
  }
});

test("Priests and Enginseers have separate caps and cannot occupy the compulsory HQ slot",()=>{
  const list = roster(platoon,veterans);
  for (let i=0;i<5;i++) list.add("Ministorum Priest");
  for (let i=0;i<2;i++) list.add("Techpriest Enginseer");
  assert.equal(list.check().slots[0].count,0);
  assert.equal(list.check().issues.length,1);
  list.add(command);
  assert.deepEqual(list.check().issues,[]);
  for (const name of ["Ministorum Priest","Techpriest Enginseer"]) {
    const extra = list.add(name);
    assert.equal(list.issues(new RegExp(name))[0].key,extra.key);
  }
});

test("a full platoon uses one slot and attached Chimeras use none",()=>{
  const list = roster(command,veterans);
  const u = list.add(platoon);
  for (const [name,n] of [["Infantry Squad",5],["Heavy Weapons Squad",5],["Special Weapons Squad",2],["Conscripts",1]])
    pick(u,platoon,name,n);
  pick(u,"Infantry Squad",chimera,1,1);
  pick(u,"Platoon Command Squad",chimera);
  assert.deepEqual(list.check().slots.map(s=>s.count),[1,2,0,0,0]);
  assert.deepEqual(list.check().issues,[]);
  pick(u,"Guardsmen","Guardsman",5,2);
  const issues = list.check().issues;
  assert.equal(issues.length,1);
  assert.equal(issues[0].key,u.key);
  assert.match(issues[0].path,/~1$/);
  assert.match(issues[0].message,/Infantry Squad 2.*Guardsmen/);
  u.squadNames = {[issues[0].path]:"Second Company"};
  assert.match(list.check().issues[0].message,/Second Company.*Guardsmen/);
  pick(u,"Guardsmen","Guardsman",5,1);
  assert.equal(list.check().issues.length,2);
  assert.equal(new Set(list.check().issues.map(i=>i.path)).size,2);
});

test("Chenkov authorises Conscripts army-wide, and hidden options stop affecting checks",()=>{
  const list = roster(command);
  const c = list.add(platoon), o = list.add(platoon);
  const path = pick(c,platoon,"Conscripts");
  pick(c,"Conscripts","Send in the Next Wave");
  assert.equal(list.issues(/requires Commander Chenkov/)[0].path,path);
  pick(o,"Officer","Commander Chenkov");
  assert.deepEqual(list.check().issues,[]);
  pick(o,"Officer","Platoon Commander");
  assert.equal(list.check().hasChenkov,false);
  assert.equal(list.issues(/requires Commander Chenkov/).length,1);
  pick(c,platoon,"Conscripts",0);
  assert.deepEqual(list.check().issues,[]);
});

test("all codex characters are unique, including nested officers and tank upgrades",()=>{
  for (const [name,parent,characters] of [
    ["Commissar Yarrick",null,["Commissar Yarrick"]], ["Guardsman Marbo",null,["Guardsman Marbo"]],
    [command,"Commander",["Lord Castellan Creed","Colonel 'Iron Hand' Straken"]],
    [command,"Veterans",["Colour Sergeant Kell"]], [command,command,["Nork Deddog"]],
    [platoon,"Officer",["Commander Chenkov","Captain Al'rahem"]],
    [veterans,"Sergeant",["Gunnery Sergeant 'Stonetooth' Harker","Sergeant Lukas Bastonne"]],
    ["Rough Rider Squad","Sergeant",["Mogul Kamir"]]
  ]) for (const character of characters) {
    const list = roster();
    const first = list.add(name), second = list.add(name);
    if (parent) for (const u of [first,second]) pick(u,parent,character);
    const warnings = list.issues(/unique/);
    assert.equal(warnings.length,1,character);
    assert.ok(warnings[0].message.includes(character));
    assert.equal(warnings[0].key,second.key);
  }
  const list = roster(command,veterans,veterans);
  const u = list.add("Leman Russ Squadron");
  pick(u,"Leman Russ tanks","Leman Russ Battle Tank",2);
  pick(u,"Leman Russ Battle Tank","Knight Commander Pask");
  assert.deepEqual(list.check().issues,[]);
  pick(u,"Leman Russ Battle Tank","Knight Commander Pask",1,1);
  assert.equal(list.issues(/Pask.*unique/).length,1);
});

test("Kell can serve without Creed, but replaces the standard bearer. Nork replaces Bodyguards",()=>{
  const list = roster(veterans,veterans);
  const u = list.add(command);
  pick(u,"Veterans","Veteran",3);
  pick(u,"Veterans","Colour Sergeant Kell");
  pick(u,command,"Nork Deddog");
  assert.deepEqual(list.check().issues,[]);
  pick(u,"Veterans","Veteran",2);
  pick(u,"Veterans","Veteran with regimental standard");
  pick(u,"Regimental Advisors","Bodyguard",2);
  assert.equal(list.issues(/Kell.*standard/).length,1);
  assert.equal(list.issues(/Nork.*Bodyguard/).length,1);
});

test("Harker excludes Grenadiers and the Veteran heavy flamer is one of three weapons",()=>{
  const list = roster(command,platoon);
  const u = list.add(veterans);
  pick(u,"Sergeant","Gunnery Sergeant 'Stonetooth' Harker");
  pick(u,"Doctrines","Forward Sentries");
  pick(u,"Veterans","Veteran",6);
  pick(u,"Veterans","Veteran with special weapon",2);
  pick(u,"Veterans","Veteran with heavy flamer");
  assert.deepEqual(list.check().issues,[]);
  pick(u,"Veterans","Veteran",5);
  pick(u,"Veterans","Veteran with special weapon",3);
  pick(u,"Doctrines","Grenadiers");
  assert.equal(list.issues(/Harker.*Grenadiers/).length,1);
  assert.equal(list.issues(/including the heavy flamer/).length,1);
});

test("transport capacity distinguishes oversized squads from multiple purchases",()=>{
  const list = roster(command,veterans,platoon);
  const u = list.add("Ogryn Squad");
  pick(u,"Ogryn Squad",chimera);
  pick(u,"Ogryn Squad","Ogryn",5);
  assert.deepEqual(list.check().issues,[]);
  pick(u,"Ogryn Squad","Ogryn",6);
  assert.equal(list.issues(/six Ogryns/)[0].review,true);
  const s = list.add("Storm Trooper Squad");
  pick(s,"Storm Trooper Squad",centaur);
  pick(s,"Storm Troopers","Storm Trooper",5);
  assert.equal(list.issues(/five Storm Troopers/).length,1);
  pick(s,"Storm Trooper Squad",chimera);
  assert.equal(list.issues(/one dedicated transport/).length,1);
});

test("a Vanquisher only unlocks its own Imperial Armour weapons",()=>{
  const list = roster(command,veterans,platoon);
  const tanks = list.add("Leman Russ Squadron");
  pick(tanks,"Leman Russ tanks","Leman Russ Battle Tank",0);
  pick(tanks,"Leman Russ tanks","Leman Russ Vanquisher",2);
  pick(tanks,"Rules version","Use Imperial Armour version");
  pick(tanks,"Co-axial weapon (Imperial Armour version)","Co-axial Heavy Stubber",1,1);
  assert.equal(list.issues(/co-axial weapon/).length,1);
  pick(tanks,"Rules version","Use Imperial Armour version",1,1);
  assert.equal(list.issues(/co-axial weapon/).length,0);
});

test("supplemental options give scope notices and check explicit catalogue dependencies",()=>{
  const list = roster(command,platoon,veterans);
  const tank = list.add("Manticore Rocket Launcher");
  pick(tank,"Missiles","Sky Eagle Rockets");
  assert.equal(list.issues(/Select the Imperial Armour version/).length,1);
  pick(tank,"Rules version","Use Imperial Armour version");
  assert.equal(list.issues(/Select the Imperial Armour version/).length,0);
  const sentinel = list.add("Scout Sentinel Squadron");
  pick(sentinel,"Crew skills (General Grizmund)","Skilled Driver");
  assert.equal(list.issues(/require General Grizmund/).length,1);
  list.add("General Grizmund");
  assert.equal(list.issues(/require General Grizmund/).length,0);
  assert.equal(list.issues(/Check Imperial Armour/).length,2);
});

test("budget includes custom items and allies, without changing reports or other editions",()=>{
  const list = roster(command,platoon,veterans);
  list.army.limit = 250;
  assert.deepEqual(list.check().issues,[]);
  list.army.units[0].extras = [{name:"Example",qty:2,cost:5}];
  assert.equal(list.issues(/over the points limit by 10/i)[0].kind,"budget");
  assert.equal(list.issues(/Custom items/).length,1);
  list.army.forces.push(marines.id);
  list.add("Captain",marines);
  assert.equal(list.issues(/over the points limit by 110/i).length,1);
  assert.equal(list.check().slots[0].count,1);
  list.army.forces.reverse();
  const reports = list.evaluate();
  const initial = structuredClone([list.army,reports]);
  const result = Validation.check(db,list.army,reports);
  // Space Marines now have a primary chart. Allied Guard choices cannot
  // supply the two compulsory Space Marine Troops choices.
  assert.deepEqual(result.slots.map(s=>s.count),[1,0,0,0,0]);
  assert.ok(result.issues.some(i=>i.kind === "allies" && i.review));
  assert.deepEqual([list.army,reports],initial);
  assert.equal(Validation.check({edition:"hh"},list.army,reports),null);
  assert.equal(Validation.check(db,{forces:[marines.id]},reports),null);
});
