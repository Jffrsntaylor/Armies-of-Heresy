"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const R=require("../references.js");
global.window={catalogues:{}};
const catalogues={};
for(const game of ["hh","fifth","tow"]){
  require("../data/"+game+".js");
  // Check the public coverage without counting any local OCR sections.
  const {profiles,rules}=window.catalogues[game];
  const ref=R.create({profiles,rules},game);
  catalogues[game]=ref;
  test(game+" cross-references have real, same-game targets and preserve the text",t=>{
    let count=0,fields=0,linked=0;
    const gaps=new Set();
    for(const {item,kind} of ref.entries){
      for(const [field,value] of Object.entries(item.stats||{text:item.text})){
        if(R.stub(value))gaps.add(item.name);
        if(!value)continue;
        const links=ref.links(value,{owner:item,field});
        if(["Type","Special Rules"].includes(field)&&value!=="-"){
          fields++;
          if(links.length)linked++;
        }
        let last=0;
        for(const {start,end,entry} of links){
          assert(start>=last&&end>start&&end<=value.length,item.name);
          assert.equal(ref.entries[entry.num],entry);
          assert(entry.item.stats||entry.item.text&&!R.stub(entry.item.text),entry.item.name);
          last=end;count++;
        }
      }
      if(kind==="rule"&&!item.text)assert(ref.related(item).length>=2,item.name);
    }
    t.diagnostic(count+" inline links. "+linked+" of "+fields+" nonempty Type/Special Rules fields have links.");
    assert(linked/fields>0.98);
    assert.deepEqual([...gaps],[],"Page-only references remain in "+game);
  });
}

test("Weapon, subtype and parameter links stay in context",()=>{
  const {hh,fifth,tow}=catalogues;
  const names=(ref,text,field="Type")=>ref.links(text,{field}).map(m=>[text.slice(m.start,m.end),m.entry.item.name]);
  assert.deepEqual(names(hh,"Heavy 4, Rending (6+), Twin-linked"),[
    ["Heavy 4","Heavy"],["Rending (6+)","Rending (6+)"],["Twin-linked","Twin-linked"]]);
  assert.equal(hh.resolve("Heavy",{field:"Unit Type"}).item.name,"Heavy Sub-type");
  assert.match(fifth.resolve("Heavy 2",{field:"Type"}).item.source,/Rulebook/);
  assert.match(fifth.resolve("Heavy",{field:"Unit Type"}).item.text,/vehicle/i);
  assert.match(hh.resolve("Rapid Fire").item.text,/half range/);
  assert.notEqual(hh.resolve("Rapid Fire").item.text,fifth.resolve("Rapid Fire").item.text);
  assert.match(tow.resolve("Rapid Fire").item.text,/repeater bolt thrower/i);
  assert.equal(tow.resolve("Magic Missile").item.name,"Magic Missiles");
  assert.equal(tow.resolve("Fireball").item.type,"Spell");
  assert.equal(fifth.resolve("FRFSRF").item.name,"First Rank, FIRE! Second Rank, FIRE!");
  assert.equal(fifth.resolve("FNP").item.name,"Feel No Pain");
  assert.equal(fifth.links("one shot at the unit.").length,0);
  assert.equal(hh.links("Rending (X) or Rending (6+)",{owner:{name:"Rending (5+)"}}).length,0);
});

test("Old World tables retain the result rows and link to the correct prayer",()=>{
  const {tow}=catalogues;
  let tables=0;
  for(const {item} of tow.entries)if(item.text){
    for(const block of R.blocks(item.text)){
      if(block.rows){tables++;assert.ok(block.rows.length);}
      else assert(!block.text.includes("|:--"));
    }
  }
  assert(tables>=100);
  const p=tow.resolve("Battle Howl").item;
  assert.equal(tow.links("Prayer",{field:"Type",owner:p})[0].entry.item.name,"Prayers of Ulric");
});

test("Guard, marine and Grey Knight page redirects resolve to definitions",()=>{
  const {fifth}=catalogues;
  const data=window.catalogues.fifth;
  const guard={force:"Imperial Guard"};
  const orders=fifth.resolve("Orders").item;
  assert.equal(fifth.related(orders,"Imperial Guard").length,8);
  const officer=fifth.resolve("Junior Officer",guard).item;
  assert.equal(fifth.links(officer.text,{owner:officer,...guard}).filter(m=>m.entry.item.order).length,3);
  const wave=fifth.resolve("Send in the Next Wave",guard).item;
  assert.match(wave.text,/Commander Chenkov/);
  assert.deepEqual(wave.origin,{book:"Imperial Guard",printed:65});
  assert.equal(fifth.resolve("Psychic Beacon",guard).item.origin.book,"Grey Knights");
  assert.match(fifth.resolve("Command Crew",guard).item.text,/Ballistic Skill 4/);
  for(const item of Object.values(data.profiles)){
    if(["Psyk-out Grenades","Servo-skull","Jamming Beacon","Frag Assault Launchers","Cluster Mines"].includes(item.name))
      assert(!R.stub(item.stats.Description),item.name);
  }
  // A refresh must not duplicate entries or lose links to the original book.
  const again=R.create({rules:data.rules,profiles:data.profiles},"fifth");
  assert.equal(again.entries.length,fifth.entries.length);
  assert.equal(again.resolve("Send in the Next Wave",guard).item.origin.printed,65);
});

const force="Imperial Guard";
test("all selectable Guard branches have rule text and no page-only profiles",t=>{
  const {factions,nodes,rules,profiles}=window.catalogues.fifth;
  const army=factions.find(f=>f.name===force);
  const visited=new Set();
  function visit(id){
    if(visited.has(id))return;
    visited.add(id);
    const n=nodes[id];
    for(const k of n.rules||[]){
      const r=rules[k];
      assert(r.text&&!R.stub(r.text),n.name+" / "+r.name);
    }
    for(const k of n.profiles||[]){
      const p=profiles[k];
      assert(!Object.values(p.stats).some(v=>R.stub(v)),n.name+" / "+p.name);
    }
    for(const i of n.children||[])visit(i);
  }
  army.units.forEach(visit);
  assert(visited.size>1500);
  t.diagnostic(army.units.length+" Guard entries and "+visited.size+" distinct catalogue nodes checked.");
});
const guardItem=name=>catalogues.fifth.resolve(name,{force}).item;
function guardLinks(owner){
  const {fifth}=catalogues;
  return Object.entries(owner.stats||{text:owner.text}).flatMap(([field,text])=>
    fifth.links(text,{owner,field,force}).map(m=>m.entry.item));
}

test("Each Guard officer links only the orders available to that officer",()=>{
  const [bring,fire,back,rank,incoming,move,cadia,wind]=[
    "Bring it Down!","Fire on my Target!","Get Back in the Fight!","First Rank, FIRE! Second Rank, FIRE!",
    "Incoming!","Move! Move! Move!","For the Honour of Cadia!","Like the Wind!"
  ];
  const company=[bring,fire,back,rank,incoming,move];
  for(const [name,page,available] of [
    ["Senior Officer",30,company],["Junior Officer",36,[rank,incoming,move]],
    ["Supreme Commander",57,[...company,cadia]],["It's Up to Us, Lads",59,[bring,fire,rank,incoming,move]],
    ["Desert Raider",64,[bring,rank,wind]],["Taskmaster",65,[back,move]]
  ]){
    const officer=guardItem(name);
    assert.deepEqual(officer.origin,{book:force,printed:page});
    const linked=[...guardLinks(officer),...catalogues.fifth.related(officer,force).map(e=>e.item)];
    assert(linked.includes(guardItem("Orders")),name);
    assert.deepEqual(linked.filter(i=>i.order&&i.name!=="Orders").map(i=>i.name),available,name);
  }
  const orders=guardLinks(guardItem("Orders"));
  for(const name of ["Vox-caster","Leadership Test","Mobile Command Vehicle","Aura of Discipline","Listen up Maggots!"])
    assert(orders.includes(guardItem(name)),name);
  assert(guardLinks(guardItem(rank)).includes(guardItem("Lasgun")));
  assert(!catalogues.fifth.related(guardItem("Hot-shot Lasgun"),force).some(e=>e.item.order));
});

test("Guard definitions distinguish the character, squad and target restrictions",()=>{
  assert.match(guardItem("Catachan Devils").text,/Only Harker.*Feel No Pain.*Relentless/);
  assert.match(guardItem("Crack Shot").text,/stayed still.*monstrous creatures.*re-roll/i);
  assert.match(guardItem("Man of Adamantium").text,/extra D6/);
  assert.match(guardItem("Summary Execution").text,/Exclude all Commissars.*randomly/);
  assert.match(guardItem("Mobile Command Vehicle").text,/line of sight.*hull/);
  assert.match(guardItem("Soulstorm").text,/Strength.*Sanctioned Psykers/);
  assert.match(guardItem("Artillery Bombardment").text,/2D6.*3D6/);
  assert.match(guardItem("Heavy Weapons Team").text,/single model.*two places/);
  for(const [name,expected] of [
    ["Sworn Protector","Look out - Arghh!"],["Loyal to the End","Summary Execution"],
    ["Battle Klaw","Power Fist"],["Ultimate Sanction","Perils of the Warp"],
    ["Forward Sentries","Snare Mines"],["Demolitions","Melta Bomb"],["Rosarius","Invulnerable Save"],
    ["Special Operations","Infiltrate"],["Vanquisher Battle Cannon","Armour Penetration"]
  ])assert(guardLinks(guardItem(name)).includes(guardItem(expected)),name);
  for(const name of ["Orders","Special Operations","Rosarius","Intercept Reserves","Artillery Bombardment"]){
    for(const linked of guardLinks(guardItem(name))){
      assert.match(linked.source,/^(Imperial Guard|Warhammer 40,000 5e)/);
      assert(!["Command Squad","Behind Enemy Lines","Fleet","Ordnance"].includes(linked.name),linked.name);
    }
  }
});

test("Guard gear uses fifth-edition profiles and direct printed sources without local OCR",()=>{
  const {fifth}=catalogues;
  for(const [name,page,pattern] of [
    ["Hunting Lance",44,/first charge.*Strength 5 and Initiative 5/],["Inferno Cannon",50,/within 12″/],
    ["Vanquisher Battle Cannon",49,/extra D6/],["Eradicator Nova Cannon",49,/Ignores Cover/],
    ["Camo Netting",70,/Stealth/],["Hunter-Killer Missile",70,/Ballistic Skill 3/],
    ["Regimental Standard",71,/Morale tests and Pinning tests/]
  ]){
    const item=fifth.entries.find(e=>e.kind==="profile"&&e.item.name===name&&e.item.source===force).item;
    assert.deepEqual(item.origin,{book:force,printed:page});
    assert(item.summary);
    assert.match(item.stats.Notes||item.stats.Description,pattern);
    assert.doesNotMatch(JSON.stringify(item.stats),/C:IG|see page/);
  }
  assert.equal(guardItem("Hunting Lance").stats["Str."],"5");
  assert.match(guardItem("Mortar").stats.Type,/Barrage/);
  assert.equal(guardItem("Lasgun").origin.printed,69);
  assert.deepEqual(guardItem("Power Fist").origin,{book:"Rulebook",printed:42});
  for(const name of ["Valkyrie","Vendetta"]){
    const item=fifth.entries.find(e=>e.item.source===force&&e.item.name===name&&e.item.type==="Transport").item;
    assert.match(item.stats.Capacity,/12.*Ogryn/);
    assert(fifth.related(item,force).some(e=>e.item.name==="Grav Chute Insertion"));
  }
});

test("Guard overlay survives delayed catalogue prose and leaves other factions untouched",()=>{
  const rules={guard:{source:force,name:"Taskmaster",text:""}};
  const profiles={
    guard:{source:force,name:"Hunter-Killer Missile",type:"Weapons",stats:{Range:"n/a",Notes:null}},
    other:{source:"Space Marines",name:"Hunter-Killer Missile",type:"Weapons",stats:{Range:"n/a",Notes:"BS 4"}}
  };
  const db={rules,profiles};
  const before=R.create(db,"fifth");
  rules.guard.text="See C:IG, pg. 65.";
  profiles.guard.stats.Notes=profiles.other.stats.Notes;
  const after=R.create(db,"fifth");
  assert.equal(before.entries.length,after.entries.length);
  assert.match(rules.guard.text,/Chenkov/);
  assert.match(profiles.guard.stats.Notes,/Ballistic Skill 3/);
  assert.deepEqual(profiles.other.stats,{Range:"n/a",Notes:"BS 4"});
  assert.equal(profiles.other.origin,undefined);
});

test("Warhound search terms use the original Apocalypse rules and keep IA3 distinct",()=>{
  const {fifth}=catalogues;
  for(const army of [force,"Death Korps of Krieg","Death Korps of Krieg Armoured Battlegroup"]){
    const agile=fifth.resolve("Agile",{force:army}).item;
    const meltdown=fifth.resolve("Reactor Meltdown",{force:army}).item;
    for(const item of [agile,meltdown]){
      assert.equal(item.source,army+" · Apocalypse · Warhound Scout Titan · p. 125");
      assert(item.summary&&!item.origin);
      assert(fifth.related(item,army).some(e=>e.item.name==="Super-Heavy Walker"));
    }
    assert.match(agile.text,/one primary weapon.*D6″.*2D6″/);
    assert.match(meltdown.text,/Apocalyptic Explosion.*6D6″.*Destroyer/);
  }
  for(const [name,pattern] of [
    ["Enginseer Repairs",/Damage Control.*whole turn.*Structure Point.*5\+.*Drive Damaged/],
    ["Leg Armour",/front armour of 14.*13 at the side.*12 at the rear/],
    ["Targeting",/different target.*arc of fire/],
    ["Titan Stomp!",/each engaged enemy model.*Driver Stunned/],
    ["Titan Tank Shock",/except gargantuan.*−1 Leadership.*Death or Glory/]
  ]){
    const item=guardItem(name);
    assert(item.summary&&!item.origin);
    assert.match(item.source,/Apocalypse/);
    assert.match(item.text,/IA3/);
    assert.match(item.text,pattern);
  }
  assert(guardLinks(guardItem("Enginseer Repairs")).includes(guardItem("Damage Control")));
});

test("Shen and both armour records retain fifth-edition equipment and scenario limits",()=>{
  const {fifth}=catalogues;
  const shen=fifth.resolve("Master of Chirurgery").item;
  assert.equal(shen,fifth.resolve("Master of Chirugery").item);
  assert.match(shen.source,/Forge World · Master Harath Shen/);
  assert.match(shen.text,/Narthecium.*Space Marine.*failed Feel No Pain roll of 1/);
  const pride=fifth.resolve("Pride of the Chapter").item;
  assert.match(pride.text,/add 1.*assault result.*Once per Assault phase.*one wound.*eligible save/);
  assert(fifth.related(shen).some(e=>e.item===pride));
  assert(fifth.links(shen.text,{owner:shen}).some(m=>m.entry.item.name==="Feel No Pain"));
  const armour=fifth.resolve("Void Hardened Armour").item;
  assert.equal(armour.text,window.catalogues.fifth.profiles["de13-6f02-6cb0-2d4b"].stats.Description);
  assert.match(armour.text,/Commodus.*Enkomi.*3\+.*unverified.*Imperial Armour IX, page 152/);
  const elite=fifth.resolve("Dark Void Elite").item;
  assert(fifth.links(elite.text,{owner:elite}).some(m=>m.entry.item===armour));
});

test("supplement reminders survive delayed public prose and only affect the pinned records",()=>{
  const db={rules:{},profiles:{}};
  const expected=catalogues.fifth.entries.filter(e=>e.item.summary&&/ · (?:Apocalypse|Forge World|Imperial Armour IX) · /.test(e.item.source));
  assert.equal(expected.length,15);
  const local=window.catalogues.fifth;
  let graph;
  if(process.env.PUBLIC_BUILD==="1"){
    require("../dist/site/data/fifth.js");
    graph=window.catalogues.fifth;
    window.catalogues.fifth=local;
    assert(!graph.books&&!graph.sections);
  }
  for(const {kind,id,item} of expected){
    const source=item.source.split(" · ")[0],name=item.name.replace("Chirurgery","Chirugery");
    const group=kind+"s";
    db[group][id]=graph?structuredClone(graph[group][id]):kind==="rule"?{name,source,text:""}:
      {name,source,type:item.type,stats:{Description:null}};
  }
  db.rules.unrelated={name:"Agile",source:"Space Marines",text:""};
  for(const hydrated of [false,true]){
    if(hydrated){
      for(const item of Object.values(db.rules))item.text="(See Apoc, pg. 125).";
      for(const item of Object.values(db.profiles))item.stats.Description="See IA9, pg. 152.";
    }
    const refs=R.create(db,"fifth");
    for(const {id,item} of expected)assert.deepEqual(refs.entries.find(e=>e.id===id).item,item);
    assert(!db.rules.unrelated.summary);
  }
  const agile=db.rules["f205-10e4-a0df-0ded"];
  agile.text="A new catalogue definition.";
  R.create(db,"fifth");
  assert.equal(agile.text,"A new catalogue definition.");
});
