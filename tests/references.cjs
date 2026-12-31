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
    if(gaps.size)t.diagnostic("Still depend on supplements: "+[...gaps].join(", "));
    assert(linked/fields>0.98);
    assert([...gaps].every(name=>game==="fifth"&&["Agile","Reactor Meltdown","Enginseer Repairs",
      "Leg Armour","Targeting","Titan Stomp!","Titan Tank Shock","Master of Chirugery",
      "Pride of the Chapter","Void Hardened Armour"].includes(name)));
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
