"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const D=require("../codex-data.js");
const C=require("../codex-rules.js");
const R=require("../references.js");
const makeExample=require("./codex-examples.cjs");

global.window={catalogues:{}};
const publicBuild=!!process.env.PUBLIC_BUILD;
const examples={};
for(const game of ["hh","fifth","tow"]){
  require((publicBuild?"../dist/site/data/":"../data/")+game+".js");
  const db=window.catalogues[game];
  const refs=R.create(db,game),army=makeExample(db,game);
  const {units}=D.build(db,army);
  const appendix=C.build(db,units,refs);
  examples[game]={db,refs,army,units,...appendix};
  test(game+" creates deterministic unit and keyword indices without modifying the roster",()=>{
    const snapshot=structuredClone(army);
    const {entries,byUnit,primaryByUnit}=appendix;
    const all=new Set(entries.map(e=>e.id)),used=new Set();
    assert.equal(entries.length,all.size);
    assert.equal(units.length,byUnit.size);
    for(const u of units){
      const primary=primaryByUnit.get(u.id),withLinks=byUnit.get(u.id);
      assert.equal(new Set(withLinks).size,withLinks.length);
      assert.deepEqual(withLinks.slice(0,primary.length),primary);
      for(const id of withLinks)used.add(id);
      for(const rule of u.report.rules)
        assert(entries.some(e=>primary.includes(e.id)&&e.name===rule.name),rule.name);
    }
    assert.deepEqual(used,all);
    assert(entries.every(e=>e.name&&e.kind&&e.source&&e.text.trim()));
    assert.equal(entries.some(e=>e.missing),publicBuild);
    assert.deepEqual(C.build(db,D.build(db,army).units,refs),appendix);
    assert.deepEqual(army,snapshot);
  });
}

function forUnit(game,label,primary=false){
  const {units,entries,byUnit,primaryByUnit}=examples[game];
  const u=units.find(u=>u.label===label);
  assert(u,label);
  const ids=(primary?primaryByUnit:byUnit).get(u.id);
  return entries.filter(e=>ids.includes(e.id));
}

test("Guard orders stay with their own officers and do not leak through lasguns or vox-casters",()=>{
  const {entries,db,units,refs}=examples.fifth;
  const orders=label=>forUnit("fifth",label,true).filter(e=>e.kind==="Order").map(e=>e.name);
  assert.equal(orders("Company Command Squad").length,8); // order procedure plus Creed’s seven choices
  assert(orders("Company Command Squad").includes("For the Honour of Cadia!"));
  assert.deepEqual(orders("Frost Command"),["Get Back in the Fight!","Move! Move! Move!","Orders"]);
  assert.equal(orders("Veteran Squad").length,6);
  assert(!entries.some(e=>e.name==="Like the Wind!"));
  assert.equal(entries.filter(e=>e.name==="Flak Armour").length,1);
  const basic=units.filter(u=>u.label==="First Section");
  const only=C.build(db,basic,refs);
  assert(!only.entries.some(e=>e.kind==="Order"));
  assert(only.entries.some(e=>e.name==="Heavy Weapons Teams"));
  assert(!only.entries.some(e=>/Bastonne|Kell|Maggots|Taskmaster|Platoon Standard|Mobile Command Vehicle/.test(e.name)));
  const transport=forUnit("fifth","Chimera",true).find(e=>e.kind==="Transport");
  assert.match(transport.text,/Capacity.*12.*Access Points.*rear.*Fire Points.*5/s);
  const weapon=forUnit("fifth","First Section").find(e=>e.name==="Heavy");
  assert.match(weapon.source,/Rulebook/);
  assert(!forUnit("fifth","First Section",true).includes(weapon));
  if(!publicBuild)assert(forUnit("fifth","Company Command Squad").some(e=>e.name==="Furious Charge"));
});

test("Heresy keeps typed weapons distinct from subtypes and prints attached transport details",()=>{
  const {entries,units}=examples.hh;
  assert(entries.some(e=>e.name==="Heavy Sub-type"));
  assert(entries.some(e=>e.name==="Heavy"));
  assert(entries.some(e=>e.name==="Legiones Astartes (Blood Angels)"));
  const tactical=forUnit("hh","Tactical Squad");
  assert(tactical.some(e=>e.name==="Rapid Fire"));
  const rhino=forUnit("hh","Rhino Transport",true);
  assert.equal(units.find(u=>u.label==="Rhino Transport").attachedTo,units.find(u=>u.label==="Tactical Squad").id);
  assert(rhino.some(e=>e.kind==="Transport"&&/Transport Capacity.*12/.test(e.text)));
  assert(!tactical.some(e=>e.kind==="Transport"));
  assert(!tactical.some(e=>e.name==="Primarch Unit-type"));
  if(!publicBuild){
    assert(tactical.some(e=>e.name==="Feel No Pain (6+)"));
    assert(!tactical.some(e=>e.name==="Feel No Pain (4+)"));
  }
});

test("Old World spells retain casting metadata and do not pull in unchosen lores",()=>{
  const chosen=forUnit("tow","Damsel",true);
  const gaze=chosen.find(e=>e.name==="Burning Gaze");
  assert.equal(gaze.kind,"Spell");
  assert.match(gaze.text,/Magic Missile.*9\+.*5D6/);
  assert(!chosen.some(e=>e.name==="Fireball"));
  assert(!chosen.some(e=>e.name==="Magic Missiles"));
  assert(forUnit("tow","Damsel").some(e=>e.name==="Magic Missiles"));
  assert(!forUnit("tow","Duke").some(e=>e.kind==="Spell"));
  assert(forUnit("tow","Field Trebuchet").some(e=>e.name==="Bombardment"));
});

function sample(id,rules=[],profiles=[]){
  return {id,faction:"Test",report:{rules,profiles}};
}
test("same-name variants keep their modifiers while repeated definitions share one ID",()=>{
  const db={rules:{},profiles:{}},refs=R.create(db,"tow");
  const standard={name:"Badge",type:"Wargear",stats:{Description:"Unit’s save +1."}};
  const repeat={...standard,stats:{Description:"Unit's  save +1."}};
  const variant={...standard,stats:{Description:"Unit’s save -1."}};
  const units=[sample("a",[],[standard]),sample("b",[],[repeat]),sample("c",[],[variant])];
  const {entries,byUnit}=C.build(db,units,refs);
  assert.equal(entries.length,2);
  assert.deepEqual(byUnit.get("a"),byUnit.get("b"));
  assert.notDeepEqual(byUnit.get("a"),byUnit.get("c"));
});

test("only direct keywords are included and even exact private section matches never print",()=>{
  const db={rules:{
    first:{name:"First Ability",text:"This unit gains Second Ability and Secret Ability."},
    second:{name:"Second Ability",text:"This unit gains Third Ability."},
    third:{name:"Third Ability",text:"This unit gains First Ability."}
  },profiles:{},sections:[{name:"Secret Ability",book:"Private",text:"UNPUBLISHABLE",page:9}]};
  const refs=R.create(db,"tow");
  assert.equal(refs.resolve("Secret Ability").kind,"section");
  const {entries}=C.build(db,[sample("a",[db.rules.first,db.sections[0]])],refs);
  assert.deepEqual(entries.map(e=>e.name),["First Ability","Second Ability"]);
  assert(!JSON.stringify(entries).includes("UNPUBLISHABLE"));
});

test("an unavailable supplement is identified even after the public catalogue has loaded",()=>{
  const stub={name:"Titan Stomp!",source:"Imperial Guard",text:"(See IA3, pg. 254)."};
  const db={references:[],rules:{stub},profiles:{}};
  const refs=R.create(db,"fifth");
  const {entries}=C.build(db,[sample("a",[stub])],refs);
  assert(entries[0].missing);
  assert.match(entries[0].text,/unavailable in this catalogue/);
  assert.doesNotMatch(entries[0].text,/Reconnect|254/);
});

test("abilities, spells, weapon notes, tables and absent definitions survive public hydration",()=>{
  const db={references:[],rules:{keyword:{name:"Volatile",text:""}},profiles:{
    ability:{name:"Summon",type:"Ability",stats:{Description:null}},
    weapon:{name:"Test gun",type:"Weapon",stats:{R:"12",S:"3",AP:"-",Note:null,"Special Rules":"Volatile"}},
    blank:{name:"Sword",type:"Weapon",stats:{R:"Combat",Notes:"-"}},
    power:{name:"Visions",type:"Psychic Power",stats:{Power:null}},
    spell:{name:"Ward",type:"Spell",stats:{Type:"Hex","Casting Value":"6+",Range:"Self",Effect:null}}
  }};
  function build(){
    const refs=R.create(db,"tow");
    return C.build(db,[sample("a",[],Object.values(db.profiles))],refs).entries;
  }
  const before=build();
  assert(before.every(e=>e.missing));
  assert.equal(before.length,5);
  assert(!before.some(e=>e.name==="Sword"));
  db.rules.keyword.text="Apply the listed effect.";
  db.profiles.ability.stats.Description="Roll one die.";
  db.profiles.weapon.stats.Note="Use once.";
  db.profiles.power.stats.Power="Re-roll the result.";
  db.profiles.spell.stats.Effect="Roll for an effect.\n| | |\n|:--|:--|\n|D6|Effect|\n|1|None|";
  const after=build();
  assert.equal(after.length,before.length);
  assert(after.every(e=>!e.missing));
  assert(R.blocks(after.find(e=>e.name==="Ward").text).some(part=>part.rows));
  assert.equal(after.find(e=>e.name==="Test gun").text,"Use once.");
});
