"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const A=require("../engine.js");
global.window={catalogues:{}};
require("../data/hh.js");
require("../data/tow.js");
require("../data/fifth.js");
const {hh,tow,fifth}=window.catalogues;

function start(db,army,name) {
  const faction=db.factions.find(f=>f.name===army);
  const id=faction.units.find(id=>db.nodes[id].name===name);
  assert.ok(id,army+" missing "+name);
  const u={id,choices:{}};
  const summary=()=>A.evaluate(db,u);
  const set=(parent,name,qty,copies)=>{
    const p=summary().chosen.find(c=>c.n.name===parent && (!copies||c.copies===copies)
      && c.n.children?.some(key=>db.nodes[key].name===name));
    assert.ok(p,"Missing parent "+parent+" of "+name);
    const opt=A.options(db,p.n,p.path,u.choices).find(c=>c.n.name===name);
    A.setQty(db,u,opt.path,qty);
    return summary();
  };
  return {summary,set};
}

for(const [game,db,count] of [["Heresy",hh,29],["Old World",tow,47]]) {
  test(game+" has complete default profiles and valid starting prices",()=>{
    assert.equal(db.factions.length,count);
    for(const f of db.factions)for(const id of f.units){
      const r=A.evaluate(db,{id});
      if(r.root.role==="Army Options")continue;
      const label=f.name+" / "+r.root.name;
      assert.ok(Number.isFinite(r.cost)&&r.cost>0,label);
      assert.deepEqual(r.warnings,[],label);
      assert.ok(r.profiles.some(p=>["Unit","Vehicle","Model","Knights and Titans","Fortification"].includes(p.type)),label);
    }
    for(const [id,n] of Object.entries(db.nodes)){
      assert.ok(!id.includes("/")&&A.low(n)<=A.high(n),id);
    }
  });
}
test("Legion defaults and faction-specific search",()=>{
  const legions=hh.factions.filter(f=>f.group==="Legiones Astartes");
  assert.equal(legions.length,18);
  for (const {name} of legions) {
    assert.equal(start(hh,name,"Tactical Squad").summary().cost,100);
    assert.equal(start(hh,name,"Praetor").summary().cost,120);
    assert.equal(start(hh,name,"Centurion").summary().cost,60);
  }
  const angels=legions.find(f=>f.name==="Blood Angels");
  const index=A.searchIndex(hh,angels.id);
  const found=A.search(index,"tactical squad")[0];
  assert.ok(angels.units.includes(found.id));
  assert.ok(hh.rules[A.search(index,"fury of the legion")[0].id].text.length>0);
});
test("Squad loadouts scale with size and preserve other units",()=>{
  const {summary,set}=start(hh,"Blood Angels","Tactical Squad");
  assert.equal(summary().models,10);
  assert.equal(set("Legionaries","Legionary",10).cost,110);
  assert.equal(set("Bayonet","Bayonet",1,10).cost,120);
  assert.equal(set("Armor","Artificer Armour",1).cost,130);
  assert.equal(summary().profiles.find(p=>p.name.includes("Sergeant")).stats.Save,"2+");
  assert.equal(set("Bolt Pistol","Plasma Pistol",1,1).cost,140);
  assert.equal(summary().profiles.find(p=>p.name==="Bolt Pistol").count,10);
  const other=start(hh,"Blood Angels","Tactical Squad").summary();
  assert.equal(other.profiles.find(p=>p.name.includes("Sergeant")).stats.Save,"3+");
});
test("Allied infantry and daemons",()=>{
  assert.equal(start(hh,"Solar Auxilia","Infantry Tercio").summary().cost,60);
  assert.equal(start(hh,"Daemons of the Ruinstorm","Ruinstorm Lesser Daemons").summary().cost,120);
});
test("Command, per-model equipment and mounts",()=>{
  const {set}=start(tow,"The Empire of Man","State Troops");
  assert.equal(set("Weapons","Halberd",1).cost,60);
  assert.equal(set("Command","Sergeant",1).cost,65);
  assert.equal(set("Command","Musician",1).cost,70);
  assert.equal(set("State Troops","State Trooper",12).cost,82);
  assert.equal(start(tow,"Kingdom of Bretonnia","Duke").set("Mount","Royal Pegasus",1).cost,245);
});

test("40K 5th edition starter selections across all army lists",()=>{
  assert.equal(fifth.factions.length,22);
  assert.equal(fifth.factions.flatMap(f=>f.units).length,639);
  for(const f of fifth.factions)for(const id of f.units){
    const r=A.evaluate(fifth,{id});
    const desc=f.name+" / "+r.root.name;
    assert.ok(Number.isFinite(r.cost)&&r.cost>0,desc);
    assert.deepEqual(r.warnings,[],desc);
    if(["Artillery Strike","Orbital Strike"].includes(r.root.name))continue;
    assert.ok(r.profiles.some(x=>["Vehicle","Unit","Walker Vehicle","Super-Heavy Vehicle","Super-Heavy Walker"].includes(x.type)),desc);
  }
  for(const [id,n] of Object.entries(fifth.nodes)){
    assert.ok(!id.includes("/")&&A.low(n)<=A.high(n),id);
  }
  for(const [force,name,cost,count] of [
    ["Chaos Space Marines","Chaos Terminators",90,3],
    ["Imperial Guard","Infantry Platoon",130,25],
    ["Necrons","Necron Warriors",65,5],
    ["Tau Empire","Fire Warrior Team",60,6],
    ["Blood Angels","Sanguinary Guard",200,5],
    ["Orks","Ork Boyz",60,10]
  ]){
    const r=start(fifth,force,name).summary();
    assert.deepEqual([r.cost,r.models],[cost,count],force);
  }
});

test("Conscripts retain their own profile, equipment, model limits and cost inside the platoon",()=>{
  const {summary,set}=start(fifth,"Imperial Guard","Infantry Platoon");
  const squad=name=>summary().squads.find(x=>x.report.root.name===name);
  const conscripts=()=>squad("Conscripts").report;
  assert.equal(squad("Conscripts"),undefined);
  assert.deepEqual(summary().squads.map(s=>s.label),["Platoon Command Squad","Infantry Squad 1","Infantry Squad 2"]);
  assert.equal(squad("Infantry Squad").report.models,10);
  set("Infantry Platoon","Conscripts",1);
  for(const [request,count] of [[20,20],[31,31],[60,50],[2,20]]){
    const platoon=set("Conscripts","Conscript",request);
    const s=conscripts();
    assert.deepEqual([s.models,s.cost],[count,4*count]);
    assert.deepEqual([platoon.models,platoon.cost],[25+count,130+4*count]);
    assert.deepEqual(s.profiles.map(p=>[p.name,p.count]),[
      ["Conscript",count],["Lasgun",count],["Close Combat Weapon",count],["Flak Armour",count]]);
    assert.deepEqual(s.profiles[0].stats,{WS:"2",BS:"2",S:"3",T:"3",W:"1",I:"3",A:"1",Ld:"5",Sv:"5+"});
    assert.deepEqual(s.rules,[]);
  }
  set("Officer","Commander Chenkov",1);
  assert(!conscripts().rules.length);
  set("Conscripts","Send in the Next Wave",1);
  assert.equal(conscripts().cost,155);
  assert.deepEqual(conscripts().rules.map(r=>r.name),["Send in the Next Wave"]);
  assert.equal(summary().cost,335);
  assert.equal(set("Infantry Platoon","Conscripts",0).models,25);
  assert.equal(squad("Conscripts"),undefined);
});
test("Tactical Squad size, specialist swaps, transport and independent copies",()=>{
  const {summary,set}=start(fifth,"Space Marines","Tactical Squad");
  assert.equal(summary().cost,90);
  assert.equal(summary().models,5);
  assert.ok(set("Special weapon (ten models; replaces a boltgun)","Meltagun",1).warnings.length);
  assert.equal(set("Tactical Squad","Space Marine",9).cost,175);
  const full=set("Heavy weapon (ten models; replaces a boltgun)","Lascannon",1);
  assert.equal(full.cost,185);
  assert.deepEqual(full.warnings,[]);
  assert.equal(full.profiles.find(p=>p.name==="Boltgun").count,8);
  assert.equal(full.chosen.filter(c=>c.n.name==="Boltgun").reduce((s,c)=>s+(c.equipped??c.copies),0),8);
  assert.equal(set("Dedicated transport","Rhino",1).cost,220);
  assert.equal(summary().models,10);
  assert.equal(start(fifth,"Space Marines","Tactical Squad").summary().cost,90);
});

test("40K mixed Terminator and Scout loadouts only retain unexchanged weapons",()=>{
  const chaos=start(fifth,"Chaos Space Marines","Chaos Terminators");
  const heavy="Heavy weapon (replaces a twin-linked bolter; two with ten models)";
  assert.ok(chaos.set(heavy,"Heavy Flamer",2).warnings.length);
  assert.deepEqual(chaos.set("Terminators","Terminator",10).warnings,[]);
  const r=chaos.set("Replace twin-linked bolters","Lightning Claws (pair; replace both weapons)",1);
  assert.equal(r.profiles.find(p=>p.name==="Power Weapon").count,9);
  assert.equal(r.profiles.find(p=>p.name==="Twin-linked Bolter").count,7);
  const scouts=start(fifth,"Space Marines","Scout Squad");
  const s=scouts.set("Scout weapons (replace boltguns)","Sniper Rifle",4);
  assert.equal(s.profiles.find(p=>p.name==="Boltgun").count,1);
});

test("40K reference search keeps faction variants and resolves local PDF pages",()=>{
  const marines=fifth.factions.find(f=>f.name==="Space Marines");
  const index=A.searchIndex(fifth,marines.id);
  const matches=A.search(index,"Tactical Squad").filter(r=>r.name==="Tactical Squad"&&r.kind==="unit");
  assert.equal(matches[0].force,marines.id);
  assert.ok(matches.some(r=>r.force===fifth.factions.find(f=>f.name==="Blood Angels").id));
  assert.ok(A.search(index,"Gauss").some(r=>r.name==="Gauss"&&r.kind==="rule"));
  if(!fifth.books)return;
  const fs=require("node:fs");
  for(const b of fifth.books){
    assert.equal(b.pages.length,b.count);
    for(let i=1;i<=b.count;i++){
      assert.ok(fs.existsSync(require("node:path").join(__dirname,"../data/books",b.key,i+".jpg")),b.name+" "+i);
    }
  }
  if(fifth.books.some(b=>b.name==="Rulebook"&&b.count===123)){
    for(const [name,page] of [["Feel No Pain",84],["Deep Strike",104],["Vehicle Damage Table",70]]){
      const hit=A.search(index,name)[0];
      assert.equal(hit.kind,"section");
      assert.equal(fifth.sections[hit.id].page,page);
    }
  }
});
