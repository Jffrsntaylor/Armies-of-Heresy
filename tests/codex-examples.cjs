"use strict";
const Army = require("../engine.js");

// Editable, fictional examples. Use the same catalogue choices and point
// calculations as the app so these can also be imported as ordinary rosters.
function makeExample(db,game) {
  const [name,side,limit,...armies] = {
    fifth:["The Karsk Relief Column","Imperium",1250,"Imperial Guard"],
    hh:["The Host of the Ninth","Loyalist",1500,"Blood Angels","Solar Auxilia"],
    tow:["The Knights of Whitewater","Order",1500,"Kingdom of Bretonnia"]
  }[game];
  const factions = armies.map(name=>db.factions.find(f=>f.name===name));
  const roster = {game,name,side,limit,key:"sample-"+game,forces:factions.map(f=>f.id),units:[]};
  function add(name,force=0) {
    const f = factions[force], id = f.units.find(i=>db.nodes[i].name===name);
    if (!id) throw Error("Missing "+name);
    const unit = {id,key:game+"-"+roster.units.length,faction:f.id,choices:{},extras:[],loadoutVersion:2};
    roster.units.push(unit);
    return unit;
  }
  function pick(unit,parent,option,qty=1,index=0,path="") {
    const current = Army.evaluate(db,unit,side).chosen.filter(c =>
      c.n.name===parent && c.path.startsWith(path) &&
      c.n.children?.some(i=>db.nodes[i].name===option))[index];
    if (!current) throw Error("Missing "+parent+" / "+option);
    const child = Army.options(db,current.n,current.path,unit.choices).find(c=>c.n.name===option);
    Army.setQty(db,unit,child.path,qty);
    if (unit.choices[child.path]!==qty) throw Error("Could not select "+qty+" × "+option);
  }
  if (game==="fifth") {
    roster.codex = {
      commander:"Lord Castellan Creed",
      motto:"Hold until the last train clears.",
      notes:"Three hospital trains stand on the far bank at Karsk. With the station under bombardment, Creed has until dawn to reopen the rail bridge."
    };
    const hq = add("Company Command Squad");
    pick(hq,"Commander","Lord Castellan Creed");
    pick(hq,"Veterans","Colour Sergeant Kell");
    pick(hq,"Veterans","Veteran with vox-caster");
    pick(hq,"Veterans","Veteran with special weapon",2);
    const gun = "Special weapon (replaces lasgun)";
    for (let i=0;i<2;i++) pick(hq,gun,"Plasma Gun",1,i);
    pick(hq,"Company Command Squad","Chimera (dedicated transport)");

    const platoon = add("Infantry Platoon");
    pick(platoon,"Infantry Platoon","Heavy Weapons Squad");
    pick(platoon,"Infantry Platoon","Conscripts");
    const labels = ["Frost Command","First Section","Second Section","The Long Watch","Winter Levy"];
    const parts = Army.evaluate(db,platoon,side).squads;
    platoon.squadNames = Object.fromEntries(parts.map((s,i)=>[s.path,labels[i]]));
    const section = (i,parent,name,qty=1,index=0)=>pick(platoon,parent,name,qty,index,parts[i].path);
    section(0,"Officer","Commander Chenkov");
    section(0,"Guardsmen","Guardsman with vox-caster");
    section(0,"Guardsmen","Guardsman with special weapon",3);
    section(0,gun,"Grenade Launcher",1,2);
    for (const [i,special,heavy] of [[1,"Flamer","Autocannon"],[2,"Grenade Launcher","Lascannon"]]) {
      section(i,"Guardsmen","Guardsman with vox-caster");
      section(i,"Guardsmen","Guardsman with special weapon");
      section(i,gun,special);
      section(i,"Guardsmen","Heavy Weapons Team");
      section(i,"Heavy weapon",heavy);
    }
    const battery = "Heavy weapons (one per team)";
    section(3,battery,"Mortar",1);
    section(3,battery,"Autocannon");
    section(3,battery,"Lascannon");
    section(4,"Conscripts","Send in the Next Wave");

    const veterans = add("Veteran Squad");
    veterans.inscriptions = {"":{
      alias:"Bastonne’s Sappers",
      comment:"Each brass stud on their banner marks a bridge they took intact. There are five so far."
    }};
    pick(veterans,"Sergeant","Sergeant Lukas Bastonne");
    pick(veterans,"Veterans","Veteran with vox-caster");
    pick(veterans,"Veterans","Veteran with special weapon",3);
    for (let i=0;i<3;i++) pick(veterans,gun,"Meltagun",1,i);
    pick(veterans,"Doctrines","Demolitions");
    const tank = add("Leman Russ Squadron");
    pick(tank,"Leman Russ Battle Tank","Knight Commander Pask");
    pick(tank,"Hull weapon","Lascannon");
    pick(tank,"Side sponsons (pair)","Plasma Cannon sponsons");
  } else if (game==="hh") {
    roster.codex = {
      commander:"Chapter Master Raldoron",
      motto:"From the heavens we descend.",
      notes:"The landing beacons at Port Vesper fell silent an hour before the fleet arrived. A lone Auxilia signalman still flashes the approach code from the roof of the customs house."
    };
    const command = add("Chapter Master Raldoron");
    pick(command,"Chapter Master Raldoron","Warlord");
    const line = add("Tactical Squad");
    pick(line,"Armor","Artificer Armour");
    pick(line,"Bolt Pistol","Plasma Pistol");
    for (let i=0;i<2;i++) pick(line,"Bayonet","Bayonet",1,i);
    pick(line,"Dedicated Transport","Rhino Transport");
    const assault = add("Assault Squad");
    assault.inscriptions = {"":{
      alias:"Squad Varo",
      comment:"At the signal, descend on the harbour guns. Leave the beacon towers standing for the second wave."
    }};
    pick(assault,"Armor","Artificer Armour");
    pick(assault,"Chainsword","Power Fist");
    pick(assault,"The Entire unit may take","Combat Shield");
    const paladins = add("Crimson Paladins");
    pick(paladins,"Crimson Paladins","Paladin",4);
    pick(paladins,"Crimson Exemplar","Grenade Harness");
    pick(add("Contemptor Dreadnought Talon"),"Weapon Option 2","Kheres Assault Cannon");
    pick(add("Predator Squadron"),"Sponson Mounted Weapons","Lascannon");
    add("Sicaran Squadron");
    const marshal = add("Legate Marshal",1);
    pick(marshal,"May exchange a Laspistol for one of the following","Plasma Pistol");
    pick(marshal,"May exchange a Close Combat Weapon for one of the following","Thunder Hammer");
    const infantry = add("Infantry Tercio",1);
    pick(infantry,"Auxilia","Auxilia w/ Lasrifle",19);
    pick(infantry,"One Auxilia in the unit may be upgraded to have a","Auxilia Vexilla");
  } else {
    roster.codex = {
      commander:"Duke Thibaut of Whitewater",
      motto:"Though the river rise, we ride.",
      notes:"On the eve of the summer fair, a rider brought the duke a broken spur and a scrap of blue silk. By sunrise every lance in the valley had answered the summons."
    };
    const duke = add("Duke");
    pick(duke,"Command","General");
    pick(duke,"Mount","Royal Pegasus");
    pick(duke,"Duke","Shield");
    pick(duke,"Equipment","Lance");
    pick(duke,"Virtues","Virtue of the Joust");
    pick(duke,"Unique Items","Talisman Of Protection");
    const paladin = add("Paladin");
    pick(paladin,"Command","Battle Standard Bearer");
    pick(paladin,"Mount","Bretonnian Warhorse");
    pick(paladin,"Paladin","Shield");
    pick(paladin,"Equipment","Lance");
    const caster = add("Damsel");
    caster.inscriptions = {"":{
      alias:"Ysabeau of the Ford",
      comment:"The ferrymen leave a silver pin on the riverbank each spring in thanks for the year she held back the flood."
    }};
    pick(caster,"Wizard Level","Wizard Level 2");
    pick(caster,"Lores of Magic","Elementalism");
    pick(caster,"Mount","Bretonnian Warhorse");
    pick(caster,"Extremely Common Items","Dispel Scroll");
    const regiment = (name,model,count,leader)=>{
      const u = add(name);
      pick(u,name,model,count);
      for (const role of [leader,"Standard Bearer","Musician"]) pick(u,"Command",role);
    };
    regiment("Mounted Knights of the Realm","Mounted Knight of the Realm",9,"First Knight");
    regiment("Men-At-Arms","Man-At-Arms",25,"Yeoman");
    const archers = add("Peasant Bowmen");
    pick(archers,"Peasant Bowmen","Peasant Bowman",12);
    pick(archers,"Peasant Bowmen","Defensive Stakes");
    pick(archers,"Peasant Bowmen","Burning Braziers");
    regiment("Pegasus Knights","Pegasus Knight",3,"First Knight");
    regiment("Grail Knights","Grail Knight",6,"Grail Guardian");
    add("Field Trebuchet");
  }
  return roster;
}

module.exports = makeExample;
module.exports.makeExample = makeExample;
