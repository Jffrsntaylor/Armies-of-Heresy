"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const A=require("../engine.js");
const C=require("../codex-data.js");
global.window={catalogues:{}};
for(const game of ["fifth","hh","tow"])
  require((process.env.PUBLIC_BUILD?"../dist/site/data/":"../data/")+game+".js");
const {fifth,hh,tow}=window.catalogues;

function roster(db,name){
  const f=db.factions.find(f=>f.name===name);
  const army={units:[],forces:[f.id],side:f.side};
  const add=name=>{
    const id=f.units.find(i=>db.nodes[i].name===name);
    assert.ok(id,"Missing "+name);
    const u={key:"u"+army.units.length,id,faction:f.id,choices:{},loadoutVersion:2};
    army.units.push(u);
    return u;
  };
  const pick=(u,parent,name,count=1,which=0)=>{
    const p=A.evaluate(db,u).chosen.filter(c=>c.n.name===parent &&
      c.n.children?.some(i=>db.nodes[i].name===name))[which];
    assert.ok(p,"Missing "+parent+" / "+name);
    const c=A.options(db,p.n,p.path,u.choices).find(c=>c.n.name===name);
    A.setQty(db,u,c.path,count);
    return c.path;
  };
  const build=()=>{
    const old=JSON.stringify(army);
    const result=C.build(db,army);
    assert.equal(result.total,army.units.reduce((s,u)=>s+A.evaluate(db,u,army.side).cost,0));
    assert.equal(JSON.stringify(army),old);
    return result.units;
  };
  return {army,add,pick,build};
}

test("Guard cards preserve loadout paths, squad names and one copy of adjustments",()=>{
  const {add,pick,build}=roster(fifth,"Imperial Guard");
  const u=add("Infantry Platoon");
  const transport=pick(u,"Infantry Squad","Chimera (dedicated transport)",1,1);
  const squad=A.evaluate(fifth,u).squads[2];
  u.squadNames={[squad.path]:"Ridge Watch"};
  u.extras=[{name:"Field kit",qty:2,cost:5}];
  const cards=build();
  const [command,first,second,chimera]=cards;
  assert.equal(cards.length,4);
  assert.equal(second.slot,squad.path);
  assert.equal(second.label,"Ridge Watch");
  assert.equal(second.role,"Troops");
  assert.equal(second.faction,"Imperial Guard");
  assert.notEqual(first.slot,second.slot);
  assert.equal(chimera.slot,transport);
  assert.equal(chimera.role,"Dedicated transport");
  assert.equal(chimera.cost,55);
  assert.equal(chimera.vehicle,true);
  assert.deepEqual(cards.flatMap(c=>c.extras),u.extras);
  assert.equal(command.cost,40);
  command.extras[0].name="Other";
  assert.equal(u.extras[0].name,"Field kit");
  assert.equal(second.weapons.find(p=>p.name==="Lasgun").count,9);
  assert.ok(!second.stats.some(p=>p.name==="Chimera"));
  assert.ok(second.gear.includes("10× Flak Armour"));
  assert.deepEqual(Object.keys(chimera.stats[0].stats),["BS","F","S","R"]);
});

test("traded equipment and body armour follow the evaluated roster",()=>{
  const {add,pick,build}=roster(fifth,"Imperial Guard");
  const veterans=add("Veteran Squad");
  pick(veterans,"Doctrines","Grenadiers");
  pick(veterans,"Veterans","Veteran with special weapon",2);
  const [card]=build();
  assert.equal(card.slot,"");
  assert.ok(card.gear.includes("Grenadiers"));
  assert.ok(card.gear.includes("10× Carapace Armour"));
  assert.ok(!card.gear.some(s=>/Flak Armour|Lasgun|Flamer/.test(s)));
  assert.equal(card.weapons.find(p=>p.name==="Lasgun").count,7);
  assert.equal(card.weapons.find(p=>p.name==="Flamer").count,2);
  assert.ok(card.stats.every(p=>p.stats.Sv==="4+"));
  const marines=roster(fifth,"Space Marines");
  const tactical=marines.add("Tactical Squad");
  marines.pick(tactical,"Tactical Squad","Space Marine",9);
  marines.pick(tactical,"Special weapon (ten models; replaces a boltgun)","Plasma Gun");
  const [sheet]=marines.build();
  assert.equal(sheet.weapons.find(p=>p.name==="Boltgun").count,9);
  assert.equal(sheet.weapons.find(p=>p.name==="Plasma Gun").count,1);
});

test("walkers retain distinct strength and side armour, and bundled weapons print their physical count",()=>{
  const {add,build}=roster(fifth,"Imperial Guard");
  add("Scout Sentinel Squadron");
  add("Vendetta Gunship Squadron");
  add("Valkyrie Assault Carrier Squadron");
  const [sentinel,vendetta,valkyrie]=build();
  assert.ok(sentinel.stats[0].stats.Str);
  assert.ok(sentinel.stats[0].stats.S);
  assert.equal(vendetta.weapons.find(p=>p.name==="Twin-linked Lascannon").count,3);
  assert.equal(valkyrie.weapons.find(p=>p.name==="Hellstrike Missile").count,2);
});

test("Heresy cards retain the chosen sergeant's kit and omit empty summary choices",()=>{
  const {add,pick,build}=roster(hh,"Blood Angels");
  const u=add("Tactical Squad");
  pick(u,"Armor","Artificer Armour");
  pick(u,"Bolt Pistol","Plasma Pistol");
  pick(u,"Wargear","Meltabombs");
  add("Rite of War");
  const [squad,rite]=build();
  assert.ok(squad.gear.includes("Artificer Armour (Legion Tactical Sergeant)"));
  assert.equal(squad.weapons.find(p=>p.name==="Meltabombs").count,1);
  assert.ok(!squad.gear.some(s=>/Plasma Pistol|^No |^Default/.test(s)));
  assert.equal(squad.weapons.find(p=>p.name==="Bolt Pistol").count,9);
  const pistol=squad.weapons.find(p=>p.name==="Plasma Pistol");
  assert.deepEqual(Object.keys(pistol.stats),["Range","S","AP","Type"]);
  assert.equal(squad.stats[0].stats.Sv,"2+");
  assert.ok(squad.stats[0].stats.M);
  assert.equal(rite.role,"Army Options");
  assert.deepEqual(rite.stats,[]);
});

test("Old World magic weapons, lores, levels and named items appear without rules prose",()=>{
  const {add,pick,build}=roster(tow,"Kingdom of Bretonnia");
  const duke=add("Duke");
  pick(duke,"Extremely Common Weapons","Burning Blade");
  pick(duke,"Command","General");
  const prophetess=add("Prophetess");
  pick(prophetess,"Wizard Level","Wizard Level 4");
  pick(prophetess,"Extremely Common Items","Dispel Scroll");
  const [lord,mage]=build();
  const blade=lord.weapons.find(p=>p.name==="Burning Blade");
  assert.equal(blade.type,"Magic Weapons");
  assert.ok(blade.stats.Type);
  assert.ok(!("Note" in blade.stats));
  assert.ok(lord.gear.includes("General"));
  assert.ok(mage.gear.includes("Wizard Level 4"));
  assert.ok(mage.gear.includes("Dispel Scroll"));
  assert.ok(mage.gear.includes("Battle Magic"));
  assert.ok(mage.gear.some(s=>s.startsWith("Available spells") && s.includes("Fireball")));
  assert.ok(mage.gear.every(s=>!/[*<>\n]|\[\[/.test(s)));
  assert.ok(!mage.stats.some(p=>p.type==="Unit"||p.type==="Base"));
});

test("empty rosters produce no synthetic cards",()=>{
  assert.deepEqual(C.build(fifth,{units:[]}),{units:[],total:0});
});
