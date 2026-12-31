"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const Army = require("../engine.js");
const Validation = require("../validation.js");
const makeExample = require("./codex-examples.cjs");
global.window = {catalogues:{}};
for (const game of ["fifth","hh","tow"])
  require((process.env.PUBLIC_BUILD?"../dist/site/data/":"../data/")+game+".js");
const games = window.catalogues;

function evaluate(db,army) {
  const reports = new Map(army.units.map(u=>[u.key,Army.evaluate(db,u,army.side)]));
  return Validation.check(db,army,reports);
}

function roster(game,name,limit=2000,ally) {
  const db = games[game];
  const forces = [name,ally].filter(Boolean).map(n=>db.factions.find(f=>f.name===n));
  const army = {game,side:forces[0].side,forces:forces.map(f=>f.id),limit,units:[]};
  const add = (name,index=0)=>{
    const f = forces[index];
    const id = f.units.find(i=>db.nodes[i].name===name);
    assert.ok(id,f.name+" / "+name);
    const unit = {id,key:"k"+army.units.length,faction:f.id,choices:{},extras:[],loadoutVersion:2};
    army.units.push(unit);
    return unit;
  };
  const set = (unit,name)=>{
    for (const c of Army.evaluate(db,unit).chosen) {
      const choice = Army.options(db,c.n,c.path,unit.choices).find(x=>x.n.name===name);
      if (!choice) continue;
      Army.setQty(db,unit,choice.path,1);
      return choice.path;
    }
    assert.fail("Missing option "+name);
  };
  const check = ()=>evaluate(db,army);
  const slot = (role,index=0)=>check().slots.find(s=>s.role===role&&(s.force||army.forces[0])===army.forces[index]);
  const issues = pattern=>check().issues.filter(i=>pattern.test(i.message));
  return {army,add,set,check,slot,issues};
}

for (const [game,count] of [["fifth",22],["hh",29],["tow",47]]) {
  const db = games[game];
  test(game+" checks all "+count+" armies and every catalogue default without changing the list",()=>{
    assert.equal(db.factions.length,count);
    for (const f of db.factions) {
      const {army,check} = roster(game,f.name,1);
      const empty = check();
      assert.ok(empty.label && empty.help && empty.issues.length,f.name);
      army.units = f.units.map((id,i)=>({id,key:"unit"+i,faction:f.id,choices:{},loadoutVersion:2}));
      const before = structuredClone(army);
      const result = check();
      assert.deepEqual(army,before);
      assert.ok(result.issues.some(i=>i.kind==="budget"),f.name);
      const keys = new Set(army.units.map(u=>u.key));
      for (const i of result.issues) {
        assert.ok(i.message && !/undefined|NaN/.test(i.message),i.message);
        assert.doesNotMatch(i.message,/quantity adjusted/,f.name);
        if (i.key) assert.ok(keys.has(i.key),f.name);
      }
      for (const s of result.slots) {
        assert.ok(s.role && [s.min,s.max,s.count].every(Number.isFinite),f.name);
        assert.ok(s.min<=s.max,f.name);
      }
    }
  });

  test(game+" representative force has no actionable issues",()=>{
    const army = makeExample(db,game);
    const result = evaluate(db,army);
    assert.deepEqual(result.issues.filter(i=>!i.review),[]);
    army.limit--;
    assert.ok(evaluate(db,army).issues.some(i=>i.kind==="budget"));
  });
}

test("fifth edition applies retinue limits, special slot exceptions and unique characters",()=>{
  const m = roster("fifth","Space Marines");
  m.add("Command Squad");
  assert.equal(m.issues(/eligible Space Marine Captain/).length,1);
  m.add("Captain");
  m.add("Marneus Calgar");
  for (let i=0;i<3;i++) m.add("Honour Guard");
  assert.equal(m.slot("HQ").count,2);
  assert.equal(m.issues(/Honour Guard|eligible Space Marine Captain/).length,0);
  assert.equal(m.add("Marneus Calgar").key,m.issues(/Calgar is unique/)[0].key);
  const n = roster("fifth","Necrons");
  n.add("Vargard Obyron");
  n.add("Nemesor Zahndrekh");
  assert.equal(n.slot("HQ").count,1);
  const c = roster("fifth","Chaos Space Marines");
  c.add("Summoned Greater Daemon");
  c.add("Summoned Lesser Daemons");
  c.add("Chaos Spawn");
  assert.ok(c.check().slots.every(s=>!s.count));
});

test("commanders change the roles of the affected units only",()=>{
  for (const [force,commander,name] of [
    ["Space Wolves","Logan Grimnar","Wolf Guard Pack"],
    ["Blood Angels","Commander Dante","Sanguinary Guard"],
    ["Grey Knights","Castellan Crowe","Purifier Squad"],
    ["Dark Eldar","Baron Sathonyx","Hellions"]
  ]) {
    const list = roster("fifth",force);
    list.add(name);
    assert.equal(list.slot("Troops").count,0);
    list.add(commander);
    assert.equal(list.slot("Troops").count,1);
    assert.equal(list.slot("HQ").max,force==="Space Wolves"?4:2);
  }
  const b = roster("fifth","Blood Angels");
  b.add("Death Company Dreadnought");
  assert.equal(b.issues(/five Death Company/).length,1);
  b.add("Death Company");
  b.add("Death Company");
  assert.equal(b.issues(/five Death Company/).length,0);
  assert.equal(b.issues(/Astorath/).length,1);
  b.add("Astorath The Grim");
  assert.equal(b.issues(/Astorath/).length,0);
});

test("Space Marine slot options check the selected model count, mounted HQ and Master of the Forge",()=>{
  const list = roster("fifth","Space Marines");
  const bikes = list.add("Space Marine Bike Squad");
  const dread = list.add("Ironclad Dreadnought");
  list.set(bikes,"Taken as Troops");
  list.set(dread,"Taken as Heavy Support");
  assert.equal(list.slot("Troops").count,1);
  assert.equal(list.slot("Fast Attack").count,0);
  assert.equal(list.slot("Heavy Support").count,1);
  assert.equal(list.slot("Elites").count,0);
  assert.equal(list.issues(/Bike Squad|Master of the Forge/).length,2);
  const captain = list.add("Captain");
  list.set(captain,"Space Marine Bike");
  list.add("Master of the Forge");
  assert.equal(list.issues(/Bike Squad|Master of the Forge/).length,1);
  const path = Army.evaluate(games.fifth,bikes).chosen.find(c=>c.n.name==="Space Marine Biker").path;
  Army.setQty(games.fifth,bikes,path,4);
  assert.equal(list.issues(/Bike Squad|Master of the Forge/).length,0);
  bikes.choices[path]=500;
  const adjusted = list.issues(/quantity adjusted/);
  assert.equal(adjusted.length,1);
  assert.equal(adjusted[0].key,bikes.key);
  assert.equal(bikes.choices[path],500);
});

test("optional Troops changes fill gaps without removing compulsory HQ or moving every unit",()=>{
  const orks = roster("fifth","Orks");
  orks.add("Wazdakka Gutsmek");
  for (let i=0;i<3;i++) orks.add("Warbikes");
  assert.equal(orks.slot("Troops").count,2);
  assert.equal(orks.slot("Fast Attack").count,1);
  assert.equal(orks.issues(/optional selection/).length,2);
  orks.add("Ork Boyz");
  orks.add("Ork Boyz");
  assert.equal(orks.slot("Fast Attack").count,3);
  assert.equal(orks.issues(/optional selection/).length,0);
  const bugs = roster("fifth","Tyranids");
  bugs.add("Tervigon");
  bugs.add("Termagant Brood");
  assert.equal(bugs.slot("HQ").count,1);
  assert.equal(bugs.slot("Troops").count,1);
  bugs.add("Hive Tyrant");
  assert.equal(bugs.slot("HQ").count,1);
  assert.equal(bugs.slot("Troops").count,2);
});

test("Heresy separates Crusade slots, allied slots, compulsory units and the shared Primarch budget",()=>{
  const list = roster("hh","Blood Angels",2000,"Solar Auxilia");
  list.add("Tactical Support Squad");
  list.add("Tactical Squad");
  assert.equal(list.issues(/Support Squads/).length,1);
  list.add("Assault Squad");
  assert.equal(list.issues(/Support Squads/).length,0);
  list.add("Sanguinius");
  assert.equal(list.slot("Lords of War").max,500);
  assert.equal(list.slot("Lords of War").count,485);
  list.add("Fellblade");
  assert.ok(list.issues(/Primarch and Lords/).length);
  list.add("Infantry Tercio",1);
  assert.equal(list.slot("Troops").count,3);
  assert.equal(list.slot("Troops",1).count,1);
  assert.equal(list.slot("HQ",1).max,1);
  assert.equal(list.slot("Elites").max,4);
  const officer = list.add("Chapter Master Raldoron");
  list.add("Chapter Master Raldoron");
  assert.equal(list.issues(/Raldoron is unique/).length,1);
  assert.equal(list.issues(/Master of the Legion per/).length,1);
  list.set(officer,"Warlord");
  assert.equal(list.issues(/one Warlord/).length,1);
});

test("Households and Titan Maniples use their own charts",()=>{
  const knights = roster("hh","Questoris Household");
  knights.add("Knight Questoris");
  assert.equal(knights.slot("Lords of War").max,0);
  knights.add("Armiger Helverin Talon");
  knights.add("Armiger Warglaive Talon");
  assert.equal(knights.slot("Lords of War").max,1);
  const titans = roster("hh","Titan Legions");
  assert.equal(titans.issues(/Titan Maniple needs/).length,1);
  titans.add("Warhound Scout Titan");
  assert.equal(titans.issues(/Titan Maniple needs/).length,0);
  assert.equal(titans.slot("Lords of War").max,3);
});

test("a lone allied Warlord does not fulfil primary detachment command",()=>{
  const list = roster("hh","Blood Angels",2000,"Solar Auxilia");
  const marshal = list.add("Legate Marshal",1);
  list.set(marshal,"Warlord");
  assert.equal(list.issues(/primary detachment/)[0].key,marshal.key);
});

test("Crusade chart applies active Rite and Blackshield oath modifiers only to their own detachment",()=>{
  const list = roster("hh","Blood Angels",3000,"Solar Auxilia");
  const rite = list.add("Rite of War");
  list.set(rite,"Pride Of The Legion");
  assert.equal(list.slot("Heavy Support").max,1);
  assert.equal(list.slot("Fast Attack").max,1);
  assert.equal(list.slot("Fortification").max,0);
  assert.equal(list.issues(/requires a Master/).length,1);
  list.add("Praetor");
  assert.equal(list.issues(/requires a Master/).length,0);
  list.set(rite,"Recon Company");
  assert.equal(list.slot("Heavy Support").max,3);
  assert.equal(list.slot("Heavy Support",1).max,1);
  const ultra = roster("hh","Ultramarines");
  ultra.set(ultra.add("Rite of War"),"The Logos Lectora (UM)");
  assert.equal(ultra.slot("HQ").min,2);
  assert.equal(ultra.slot("Troops").min,3);
  const black = roster("hh","Blackshields");
  const oaths = black.add("Oaths of Vengeance and Wrath");
  black.set(oaths,"Pride Is Our Armour");
  black.set(oaths,"In Disgrace All Are Equal");
  assert.equal(black.slot("HQ").max,0);
  assert.equal(black.slot("Troops").max,0);
  assert.equal(black.slot("Elites").max,6);
});

test("a Daemon force shares one whole-army Ætheric Dominion",()=>{
  const list = roster("hh","Daemons of the Ruinstorm",2000,"Bound Daemons");
  assert.equal(list.issues(/Ætheric Dominion/).length,1);
  list.add("Ætheric Dominion (Whole Army)");
  assert.equal(list.issues(/Ætheric Dominion/).length,0);
  list.add("Ætheric Dominion (Whole Army)",1);
  assert.equal(list.issues(/Ætheric Dominion/).length,1);
});

test("Open War applies army variants and the allied fraction of the agreed limit",()=>{
  const b = roster("tow","Kingdom of Bretonnia - Errantry Crusade",1501,"The Empire of Man");
  assert.equal(b.slot("Core").min,496);
  assert.equal(b.slot("Rare").max,495);
  assert.equal(b.slot("Characters").max,750);
  assert.equal(b.slot("Allies",1).max,375);
  assert.equal(b.slot("Core",1).min,94);
  assert.equal(b.slot("Characters",1).max,187);
  assert.equal(roster("tow","Dwarfen Mountain Holds - Slayer Host").slot("Core").min,400);
  assert.equal(roster("tow","Kingdom of Bretonnia - Bretonnian Exiles").slot("Special").max,660);
});

test("Old World counts named characters, command, ordinary units, uncommon items and virtues",()=>{
  const list = roster("tow","Kingdom of Bretonnia");
  const duke = list.add("Duke"), paladin = list.add("Paladin");
  list.add("The Green Knight");
  assert.equal(list.slot("Characters").count,510);
  for (const hero of [duke,paladin]) for (const option of ["General","Virtue of the Joust","Talisman Of Protection","Luckstone"])
    list.set(hero,option);
  assert.equal(list.issues(/only one General/).length,1);
  assert.equal(list.issues(/Virtue of the Joust is unique/).length,1);
  assert.equal(list.issues(/Talisman Of Protection is unique/).length,1);
  assert.equal(list.issues(/Luckstone/).length,0);
  list.add("Field Trebuchet");
  list.add("Men-At-Arms");
  list.add("Peasant Bowmen");
  assert.equal(list.issues(/non-character units/).length,1);
  list.add("Mounted Knights of the Realm");
  assert.equal(list.issues(/non-character units/).length,0);
  list.add("The Green Knight");
  assert.equal(list.issues(/Green Knight is unique/).length,1);
});
