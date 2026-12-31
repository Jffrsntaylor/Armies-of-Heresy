"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const Army = require("../engine.js");
const Validation = require("../validation.js");
const References = require("../references.js");
const Data = require("../codex-data.js");
const Rules = require("../codex-rules.js");
const makeExample = require("./codex-examples.cjs");
global.window = {catalogues:{}};
const publicBuild = process.env.PUBLIC_BUILD === "1";
const path = publicBuild ? "../dist/site/data/" : "../data/";
const marker = "PRIVATE_BOOK_TEXT_DO_NOT_PRINT";
const missingFromSupplements = new Set(["Master of Chirugery","Pride of the Chapter","Void Hardened Armour"]);

function text(value,label) {
  assert.ok(typeof value === "string" && value.trim(),label+" has no text");
  assert.doesNotMatch(value,/^(null|undefined|NaN)$|\[object Object\]|data:application\/pdf|data\/books\//i,label);
  assert.ok(!value.includes(marker),label+" contains private text");
}

function checkCards(db,army,units,total) {
  const evaluations = new Map(army.units.map(u=>[u.key,Army.evaluate(db,u,army.side)]));
  const totals = new Map();
  const slots = new Set();
  for (const u of units) {
    const label = u.faction+" / "+u.label;
    for (const value of [u.id,u.faction,u.role,u.label,...u.gear]) text(value,label);
    assert.ok(evaluations.has(u.key),label);
    assert.ok(army.forces.includes(u.fid),label);
    const slot = JSON.stringify([u.key,u.slot]);
    assert.ok(!slots.has(slot),label+" repeats an inscription slot");
    slots.add(slot);
    assert.ok(Number.isFinite(u.cost) && u.cost >= 0,label);
    totals.set(u.key,(totals.get(u.key)||0)+u.cost);
    // Terrain and off-table attacks can have rules without a model stat line.
    if (u.role !== "Army Options" && !["Defence Line","Herdstone","Artillery Strike","Orbital Strike"].includes(u.report.root.name))
      assert.ok(u.stats.length,label+" missing model stats");
    for (const row of [...u.stats,...u.weapons]) {
      text(row.name,label);
      text(row.type,label);
      assert.ok(row.count > 0,label);
      const values = Object.values(row.stats);
      assert.ok(values.some(v=>!/^[–—\s-]*$/.test(v)),label+" has an empty profile");
      for (const value of values) text(value,label);
    }
    if (u.report.profiles.some(p=>["Weapon","Weapons","Magic Weapons","Psychic Weapon"].includes(p.type)))
      assert.ok(u.weapons.length,label+" lost its weapon profiles");
    for (const weapon of u.weapons)
      for (const k of ["Range","S","AP","Type"]) text(weapon.stats[k],label+" / "+weapon.name);
  }
  // A platoon can become several cards, as can an attached transport. Match
  // each original purchase separately so opposite errors cannot cancel out.
  for (const [key,r] of evaluations) assert.equal(totals.get(key),r.cost,r.root.name);
  assert.equal(total,[...evaluations.values()].reduce((sum,r)=>sum+r.cost,0));
  return evaluations;
}

function checkRules(units,{entries,byUnit,primaryByUnit}) {
  const index = new Map(entries.map(e=>[e.id,e]));
  assert.equal(index.size,entries.length);
  assert.equal(byUnit.size,units.length);
  const used = new Set();
  for (const e of entries) {
    for (const value of [e.id,e.name,e.kind,e.source,e.text]) text(value,e.name);
    assert.doesNotMatch(e.kind,/^(section|page)$/i);
    assert.ok(!e.book && !e.pages && !e.origin);
    if (e.missing) assert.match(e.text,/unavailable/i);
  }
  for (const u of units) {
    const ids = byUnit.get(u.id);
    assert.ok(Array.isArray(ids),u.label);
    assert.equal(ids.length,new Set(ids).size,u.label);
    for (const id of ids) {
      assert.ok(index.has(id),u.label+" has a broken link");
      used.add(id);
    }
    for (const id of primaryByUnit.get(u.id)) assert.ok(ids.includes(id),u.label);
    const names = new Set(ids.map(id=>References.key(index.get(id).name)));
    for (const rule of u.report.rules)
      assert.ok(names.has(References.key(rule.name)),u.label+" is missing "+rule.name);
    if (u.role !== "Army Options")
      assert.ok(u.stats.length || u.weapons.length || u.gear.length || ids.length,u.label+" is blank");
  }
  assert.equal(used.size,entries.length,"Appendix includes unrelated entries");
}

for (const [game,count] of [["fifth",22],["hh",29],["tow",47]]) {
  require(path+game+".js");
  const db = window.catalogues[game];
  // Mark all private sections before registering them with the same links
  // resolver as the app. A leaked definition is detectable even if shortened.
  const refs = References.create({...db,sections:db.sections?.map(s=>({...s,text:marker+s.text}))},game);
  test(game+" · print every default in each of the "+count+" armies",t=>{
    assert.equal(db.factions.length,count);
    if (publicBuild) assert.ok(!db.books && !db.sections);
    let cards=0,profiles=0,weapons=0,definitions=0,gaps=0;
    for (const faction of db.factions) {
      const army = {name:faction.name,game,side:faction.side,forces:[faction.id],units:
        faction.units.map((id,i)=>({id,key:"u"+i,faction:faction.id,choices:{},extras:[],loadoutVersion:2}))};
      const {units,total} = Data.build(db,army);
      checkCards(db,army,units,total);
      const appendix = Rules.build(db,units,refs);
      checkRules(units,appendix);
      cards += units.length;
      profiles += units.reduce((sum,u)=>sum+u.stats.length,0);
      weapons += units.reduce((sum,u)=>sum+u.weapons.length,0);
      definitions += appendix.entries.length;
      for (const entry of appendix.entries.filter(e=>e.missing)) {
        gaps++;
        if (!publicBuild) assert.ok(game==="fifth" && missingFromSupplements.has(entry.name),
          "Missing local definition for "+entry.name);
      }
    }
    t.diagnostic(`${cards} cards, ${profiles} profiles, ${weapons} weapons, ${definitions} appendix entries, ${gaps} missing definitions`);
  });

  test(game+" · example is an editable, fully costed roster with matching cards and rules",()=>{
    const army = makeExample(db,game);
    const original = JSON.parse(JSON.stringify(army));
    for (const u of army.units) {
      for (const path of Object.keys(u.choices)) assert.ok(Army.validPath(db,u,path));
      for (const path of Object.keys(u.squadNames||{})) assert.ok(Army.validPath(db,u,path,true));
    }
    const {units,total} = Data.build(db,army);
    assert.equal(total,army.limit);
    assert.equal(units.length,9);
    for (const value of [army.codex.commander,army.codex.motto,army.codex.notes]) text(value,army.name);
    const inscriptions = units.map(u=>army.units.find(source=>source.key===u.key).inscriptions?.[u.slot]).filter(Boolean);
    assert.ok(inscriptions.length);
    for (const note of inscriptions) {
      text(note.alias,army.name);
      text(note.comment,army.name);
    }
    const reports = checkCards(db,army,units,total);
    for (const r of reports.values()) assert.deepEqual(r.warnings,[],r.root.name);
    const appendix = Rules.build(db,units,refs);
    checkRules(units,appendix);
    assert.deepEqual(army,original);
    if (!publicBuild) assert.deepEqual(appendix.entries.filter(e=>e.missing),[]);
    const card = name=>units.find(u=>u.label===name);
    const rules = u=>appendix.entries.filter(e=>appendix.byUnit.get(u.id).includes(e.id));
    const has = (u,name)=>assert.ok(rules(u).some(e=>e.name===name),u.label+" / "+name);
    const gun = (u,name)=>u.weapons.find(p=>p.name===name)?.count;
    if (game==="fifth") {
      assert.deepEqual(Validation.check(db,army,reports).issues,[]);
      has(card("Company Command Squad"),"For the Honour of Cadia!");
      has(card("Frost Command"),"Taskmaster");
      has(card("Winter Levy"),"Send in the Next Wave");
      assert.equal(gun(card("Winter Levy"),"Lasgun"),20);
      assert.equal(gun(card("First Section"),"Autocannon"),1);
      assert.equal(gun(card("Second Section"),"Lascannon"),1);
      assert.equal(gun(card("Veteran Squad"),"Meltagun"),3);
      assert.equal(gun(units.find(u=>u.label.includes("Pask")),"Plasma Cannon"),2);
    } else if (game==="hh") {
      assert.equal(new Set(units.map(u=>u.fid)).size,2);
      has(card("Tactical Squad"),"Fury of the Legion");
      has(card("Infantry Tercio"),"Tercio");
      assert.equal(gun(card("Predator Squadron"),"Lascannon"),2);
      assert.equal(card("Crimson Paladins").stats.reduce((n,p)=>n+p.count,0),5);
    } else {
      assert.ok(card("Mounted Knights of the Realm").gear.includes("9× Barding"));
      assert.ok(card("Paladin").gear.includes("Battle Standard Bearer"));
      has(card("Damsel"),"Storm Call");
      assert.ok(rules(card("Damsel")).some(e=>e.kind==="Spell"));
      assert.equal(gun(card("Peasant Bowmen"),"Longbow"),12);
    }
  });
}
