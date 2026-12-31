"use strict";

// Advisory checks for standard rosters across all three games. They consume
// evaluated choices only, so hidden upgrades and removed squads don't count.
const Validation = (() => {
  // Rulebook pp. 67, 87, Guard pp. 89, 93, 96, 99. Count top-level purchases.
  const chart = [["HQ",1,2],["Troops",2,6],["Elites",0,3],["Fast Attack",0,3],["Heavy Support",0,3]];
  const outsideChart = new Map([["Ministorum Priest",5],["Techpriest Enginseer",2]]);
  const unique = new Set([
    "Lord Castellan Creed", "Colour Sergeant Kell", "Colonel 'Iron Hand' Straken", "Nork Deddog",
    "Commissar Yarrick", "Guardsman Marbo", "Commander Chenkov", "Captain Al'rahem",
    "Gunnery Sergeant 'Stonetooth' Harker", "Sergeant Lukas Bastonne", "Mogul Kamir",
    "Knight Commander Pask",
    // Additional one-per-roster and named selections from the pinned fifth catalogues.
    "General Grizmund", "General Myndoras Odon", "Colonel 'Snake' Stranski",
    "Inquisitor Solomon Lok", "Captain Obadiah Schfeer",
    "Emperor's Champion", "High Marshal Helbrecht", "Grimaldus",
    "Commander Dante", "Chapter Master Gabriel Seth", "Astorath The Grim", "The Sanguinor", "Mephiston", "Tycho", "Lemartes",
    "Ku'gath, The Plaguefather", "Fateweaver, Oracle of Tzeentch", "Skarbrand, The Exiled One",
    "The Masque", "Epidemius", "The Blue Scribes", "Skulltaker", "The Changeling", "Karanak, Hound of Vengeance",
    "Abaddon the Despoiler", "Kharn the Betrayer", "Ahriman", "Typhus", "Lucius the Eternal", "Fabius Bile", "Huron Blackheart",
    "Azrael", "Belial", "Sammael", "Ezekiel", "Asdrubael Vect", "Lady Malys", "Drazhar, Master of Blades",
    "Lelith Hesperax", "Urien Rakarth", "Duke Sliscus the Serpent", "Kheradruakh, the Decapitator", "Baron Sathonyx",
    "Avatar of Khaine", "Prince Yriel of Iyanden", "Eldrad Ulthran", "Asurmen", "Jain Zar", "Baharroth", "Karandras", "Fuegan", "Maugan Ra",
    "Justicar Thawn", "Lord Kaldor Draigo", "Grand Master Mordrak", "Brother-Captain Stern", "Castellan Crowe",
    "Inquisitor Coteaz", "Inquisitor Karamazov", "Inquisitor Valeria", "Callidus Assassin", "Culexus Assassin", "Eversor Assassin", "Vindicare Assassin",
    "Imotekh The Stormlord", "Nemesor Zahndrekh", "Vargard Obyron", "Illuminor Szeras", "Orikan the Diviner", "Anrakyr The Traveller", "Trazyn the Infinite",
    "Ghazghkull Thraka", "Mad Dok Grotsnik", "Wazdakka Gutsmek", "Old Zogwort", "Boss Snikrot", "Boss Zagstruk",
    "Saint Celestine", "Arch-Confessor Kyrinov", "Uriah Jacobus",
    "Marneus Calgar", "Chapter Master Pedro Kantor", "Captain Darnath Lysander", "Shadow Captain Kayvaan Shrike",
    "Captain Cato Sicarius", "Kor'sarro Khan", "Forgefather Vulkan He'stan", "Chief Librarian Tigurius", "Chaplain Cassius",
    "Arjac Rockfist", "Lukas the Trickster", "Bjorn the Fell-Handed", "Bran Redmaw", "Canis Wolfborn", "Logan Grimnar",
    "Njal Stormcaller", "Ragnar Blackmane", "Ulrik the Slayer", "Aun'Va and Honour Guard",
    "O'Shovah - Commander Farsight", "O'Shaserra - Commander Shadowsun",
    "The Swarmlord", "The Parasite of Mortrex", "Deathleaper", "The Doom of Malan'tai", "Old One Eye"
  ]);
  const supplementary = new Set([
    "Centaur (dedicated transport)", "Sabre Gun Defence Platform Squad", "Tallarn Mukaali Riders",
    "Leman Russ Conqueror", "Leman Russ Annihilator", "Imperial Mine Plough", "Use Imperial Armour version"
  ]);

  // A price, role and options always come from an evaluated purchase, never a
  // detached transport or a hidden child left in an imported choices object.
  function check(db,army,evaluated) {
    const game = db.edition || army.game;
    if (!["fifth","tow","hh"].includes(game) || !db.factions || !army.forces?.length || !army.units) return null;
    const forces = army.forces.map(id=>db.factions.find(f=>f.id===id));
    if (forces.some(f=>!f)) return null;
    const slots = [], issues = [], seen = new Set();
    const rows = army.units.map(u=>{
      const r = evaluated.get(u.key);
      const issue = (message,review=false)=>issues.push({key:u.key,message,review});
      const offers = name=>r.chosen.some(c=>c.n.children?.some(id=>db.nodes[id].name===name));
      return {u,r,issue,offers,role:r.root.role,name:r.root.name};
    });
    const total = rows.reduce((sum,row)=>sum+row.r.cost,0);
    const limit = army.limit;
    if (total > limit) issues.push({kind:"budget",message:"Over the points limit by "+(total-limit)+" pts."});
    const hasChenkov = rows.some(row=>selected(row,"Commander Chenkov"));
    const hasGrizmund = rows.some(row=>row.name==="General Grizmund");
    for (const row of rows) {
      const {u,r,issue} = row;
      if (u.extras?.length) issue("Custom items count towards points. Check their rules separately.",true);
      const guard = game==="fifth" && forces.some(f=>f.id===u.faction && f.name==="Imperial Guard");
      if (game==="fifth" && r.root.expansion && !guard)
        issue("Check Imperial Armour eligibility, slots and costs separately.",true);
      // An imported count can be outside a catalogue bound even though the
      // evaluator has clamped it to an allowed value. Ignore inactive branches.
      for (const c of r.chosen) {
        if (!c.depth || c.n.kind==="group" || !Object.hasOwn(u.choices||{},c.path)) continue;
        const actual = c.total ?? c.qty;
        if (Number(u.choices[c.path])!==actual)
          issue(c.n.name+" quantity adjusted to "+actual+". Check the saved selection.",true);
      }

      // Platoon warnings appear on the parent and again on their own squad.
      const warnings = new Set(r.warnings);
      for (const s of r.squads || []) for (const w of s.report.warnings) warnings.delete(w);
      for (const warning of warnings) issue(warning);
      for (const squad of r.squads || [{report:r}]) {
        const {report,path} = squad;
        const warn = path ? (message,review=false) =>
          issues.push({key:u.key,path,message:squad.label+" · "+message,review}) : issue;
        if (path) for (const warning of report.warnings) warn(warning);
        if (guard) checkOptions(report,warn,hasChenkov,hasGrizmund);

        function once(name) {
          if (seen.has(name)) warn(name+" is unique. Keep only one in the army.");
          seen.add(name);
        }
        if (game==="fifth") {
          for (const c of report.chosen) {
            if (c.depth && c.n.name===report.root.name) continue;
            if (unique.has(c.n.name)) once(c.n.name);
          }
        } else if (game==="hh") {
          for (const p of report.profiles)
            if (/\bUnique\b/i.test(p.stats["Unit Type"])) once(p.name);
        } else {
          if (row.role==="Named Characters") once(row.name);
          checkOldWorldItems(row,once);
        }
      }
    }

    // Slot limits are numbers of choices except where points is set. Decimal
    // percentages are applied to the agreed game limit, including allies.
    function slot(force,role,min,max,items,options={}) {
      const count = options.points ? items.reduce((n,x)=>n+x.r.cost,0) : items.length;
      const s = {role,min,max,count,...options};
      if (force!==forces[0]) s.force = force.id;
      slots.push(s);
      const low = count < min;
      if (!low && count <= max) return;
      const label = (s.label||role)+(force!==forces[0]?" ("+force.name+")":"");
      const diff = low ? min-count : count-max;
      let message;
      if (s.points) message = low ? "Add at least "+diff+" pts of "+label+"." :
        label+" exceeds the "+max+" pt limit by "+diff+" pts.";
      else message = low ? "Add "+diff+" more "+label+(diff===1?" choice.":" choices.") :
        label+" exceeds the "+max+"-slot limit by "+diff+".";
      issues.push({kind:"slot",role,force:force.id,key:low?undefined:items.at(-1)?.u.key,message});
    }

    const ctx = {db,forces,rows,limit,slot,issues};
    const [label,help] = game==="fifth" ? fifth(ctx) : game==="hh" ? heresy(ctx) : oldWorld(ctx);
    return {label,help,slots,issues,hasChenkov};
  }

  const selected = (row,name)=>row.r.chosen.some(c=>c.n.name===name);
  const rule = (row,name)=>row.r.rules.some(r=>r.name===name);
  const named = (rows,name)=>rows.filter(row=>row.name===name);
  function atMost(rows,count,message) {
    for (const row of rows.slice(count)) row.issue(message);
  }

  // Warhammer 40,000 5e.gst Default Force and the matching army catalogues.
  // Only the primary army uses this chart. Retinues, upgrades, Guard support
  // and dedicated transports do not consume an additional selection.
  function fifth({forces,rows,slot,issues}) {
    for (const [i,f] of forces.entries()) {
      const units = rows.filter(x=>x.u.faction===f.id);
      const count = name=>named(units,name).length;
      const cap = (name,n,message)=>atMost(named(units,name),n,message);
      const move = (name,to="Troops")=>{for(const row of named(units,name))row.role=to;};
      switch (f.name) {
        case "Imperial Guard":
          for (const [name,max] of outsideChart) {
            cap(name,max,"Take up to "+max+" "+name+"s per army. They use no HQ slots.");
            move(name,null);
          }
          break;
        case "Space Marines": {
          const captains = units.filter(x=>/^(Captain( |$)|Shadow Captain |Kor'sarro Khan)/.test(x.name)).length;
          const masters = units.filter(x=>/^Chapter Master/.test(x.name)).length+3*count("Marneus Calgar");
          cap("Command Squad",captains,"Take one Command Squad per eligible Space Marine Captain.");
          cap("Honour Guard",masters,"Honour Guard need a Chapter Master. Marneus Calgar allows up to three squads.");
          const mounted = units.some(x=>(x.name==="Captain" && selected(x,"Space Marine Bike")) ||
            (x.name==="Kor'sarro Khan" && selected(x,"Moondrakkan (Space Marine Bike)")));
          for (const row of units) {
            if (selected(row,"Taken as Heavy Support")) {
              row.role="Heavy Support";
              if (!count("Master of the Forge")) row.issue("A Dreadnought taken as Heavy Support requires a Master of the Forge.");
            }
            if (selected(row,"Taken as Troops")) {
              row.role="Troops";
              if (!mounted || row.r.models<5)
                row.issue("A Bike Squad taken as Troops needs at least five models and a Captain on a Space Marine Bike or Khan on Moondrakkan.");
            }
          }
          break;
        }
        case "Space Wolves":
          if (count("Logan Grimnar")) move("Wolf Guard Pack");
          if (count("Canis Wolfborn")) move("Fenrisian Wolf Pack");
          break;
        case "Blood Angels": {
          if (count("Commander Dante")) move("Sanguinary Guard");
          if (!count("Astorath The Grim")) cap("Death Company",1,"Multiple Death Company units require Astorath the Grim.");
          const models = named(units,"Death Company").reduce((sum,x)=>sum+x.r.models,0);
          cap("Death Company Dreadnought",Math.floor(models/5),"Take one Death Company Dreadnought per five Death Company models.");
          break;
        }
        case "Grey Knights": {
          if (count("Lord Kaldor Draigo")) move("Paladin Squad");
          if (count("Castellan Crowe")) move("Purifier Squad");
          if (!count("Inquisitor Coteaz")) {
            move("Inquisitorial Henchmen Warband",null);
            cap("Inquisitorial Henchmen Warband",units.filter(x=>/\bInquisitor\b/.test(x.name)).length,
              "Each Henchmen Warband needs an Inquisitor unless Coteaz leads the army.");
          }
          if (!count("Grey Knight Terminator Squad"))
            cap("Justicar Thawn",0,"Justicar Thawn replaces a Grey Knight Terminator squad's Justicar.");
          break;
        }
        case "Necrons":
          if (count("Nemesor Zahndrekh")) move("Vargard Obyron",null);
          break;
        case "Dark Eldar":
          if (count("Baron Sathonyx")) move("Hellions");
          if (count("Urien Rakarth") || count("Haemonculus")) move("Wracks");
          break;
        case "Chaos Space Marines":
          for (const name of ["Chaos Spawn","Summoned Greater Daemon","Summoned Lesser Daemons"]) move(name,null);
          cap("Summoned Greater Daemon",1,"Take only one Summoned Greater Daemon.");
          break;
        case "Sisters of Battle":
          move("Ecclesiarchy Preacher",null);
          cap("Ecclesiarchy Preacher",5,"Take up to five Ecclesiarchy Preachers.");
          break;
        case "Witch Hunters":
          move("Priest",null);
          cap("Priest",5,"Take up to five Priests.");
          break;
        case "Orks":
          cap("Ork 'Ard Boyz",1,"Only one mob can become ’Ard Boyz.");
          break;
      }
      if (i) continue;
      // The catalogue has no separate switch for these optional promotions.
      // Apply them only to meet a compulsory slot or relieve an excess.
      const promote = (names,n,reason)=>{
        if (!n) return;
        const used = role=>units.filter(x=>x.role===role).length;
        for (const row of units.filter(x=>names.includes(x.name))) {
          const [,min,max] = chart.find(([role])=>role===row.role) || [];
          if (min===undefined || used(row.role)<=min || used("Troops")>=6) continue;
          if (used("Troops")>=2 && used(row.role)<=max) continue;
          row.role="Troops";
          row.issue("Counted as Troops with "+reason+". Confirm this optional selection.",true);
          if (!--n) break;
        }
      };
      if (f.name==="Tyranids") promote(["Tervigon"],count("Termagant Brood"),"a Termagant Brood");
      if (f.name==="Orks") {
        promote(["Nobz","Meganobz"],count("Warboss")+count("Warboss in Mega-Armour")+count("Ghazghkull Thraka"),"a Warboss");
        promote(["Deff Dread"],count("Big Mek"),"a Big Mek");
        if (count("Wazdakka Gutsmek")) promote(["Warbikes"],count("Warbikes"),"Wazdakka Gutsmek");
      }
      for (const [role,min,max] of chart)
        slot(f,role,min,f.name==="Space Wolves" && role==="HQ" ? 4 : max,units.filter(x=>x.role===role));
    }
    if (forces.length>1) issues.push({kind:"allies",review:true,
      message:"Only the primary army counts towards the standard chart. Confirm allied selection rules separately."});
    return ["Standard force organisation","The primary army needs one HQ and two Troops. A platoon uses one Troops slot. Confirm mission, supplement and optional role changes separately."];
  }

  // 2022 - Horus Heresy.gst Crusade and Allied Detachment entries, plus
  // Questoris Household and Titan Legions' own force charts.
  const crusade = [["HQ",1,3],["Troops",2,6],["Elites",0,4],["Fast Attack",0,3],
    ["Heavy Support",0,3],["Fortification",0,1],["Primarch",0,1]];
  const allied = [["HQ",1,1],["Troops",1,4],["Elites",0,2],["Fast Attack",0,1],["Heavy Support",0,1]];

  // Explicit Crusade category modifiers in the same GST. These change the
  // chart only. A Rite may also change eligibility, transport or deployment.
  function crusadeChart(units,rite) {
    const picks = new Set([rite,...named(units,"Oaths of Vengeance and Wrath")].filter(Boolean)
      .flatMap(x=>x.r.chosen.map(c=>c.n.name)));
    const has = (...names)=>names.some(name=>picks.has(name));
    const limits = {};
    if (has("The Swift Blade (NL)","Brotherhood of the Phoenix (Corrupted RoW)")) limits.HQ=[1,5];
    if (has("The Awakening Fire (SAL)")) limits.HQ=[1,4];
    if (has("The Logos Lectora (UM)")) {
      limits.HQ=[2,3];
      limits.Troops=[3,6];
    }
    if (has("In Disgrace All Are Equal")) limits.HQ=[0,0];
    if (has("Pride Is Our Armour")) {
      limits.Troops=[0,0];
      limits.Elites=[1,6];
    }
    if (has("The Head Of The Gorgon (IH)","Pride Of The Legion")) limits["Fast Attack"]=[0,1];
    if (has("The Black Reaving (SoH)","Headhunter Leviathal (AL)")) {
      const heavy = units.filter(x=>x.role==="Heavy Support").length;
      limits["Fast Attack"]=[Math.min(3,heavy+1),3];
      if (heavy>=3) rite.issue("This Rite needs more Fast Attack than Heavy Support choices. Reduce Heavy Support.");
    }
    if (has("Terror Assault (NL)","The Seeker's Arrow (DA)","Pride Of The Legion",
      "The Pale Hunters (SW)","Decapitation Strike (RG)","The Crimson Path (WE)")) limits["Heavy Support"]=[0,1];
    if (has("Drop Pod Assault^","Recon Company","Underworld Assault^","Angel's Wrath^","Pride Of The Legion",
      "Fury Of The Ancients","Armoured Spearhead^","Chogorian Brotherhood^ (WS)","Sky-Hunter Phalanx",
      "Decapitation Strike (RG)","Hammerfall Strike Force (IF)")) limits.Fortification=[0,0];
    if (has("The Awakening Fire (SAL)","Company Of Bitter Iron (IH)")) limits.Primarch=[0,0];
    return crusade.map(s=>limits[s[0]] ? [s[0],...limits[s[0]]] : s);
  }

  function heresy({forces,rows,limit,slot,issues}) {
    const [primary] = forces;
    const warlords = rows.filter(x=>selected(x,"Warlord"));
    const masters = rows.filter(x=>rule(x,"Master of the Legion"));
    for (const x of warlords) if (x.u.faction!==primary.id)
      x.issue("Choose your Warlord from the primary detachment.");
    const disgrace = named(rows,"Oaths of Vengeance and Wrath").some(x=>
      x.u.faction===primary.id && selected(x,"In Disgrace All Are Equal"));
    if (disgrace) issues.push({review:true,message:"Confirm Warlord selection under In Disgrace All Are Equal."});
    else if (!warlords.length && primary.name!=="Bound Daemons")
      issues.push({key:rows.find(x=>x.u.faction===primary.id && x.offers("Warlord"))?.u.key,
        message:"Designate a Warlord in the primary detachment."});
    atMost(warlords,1,"Only one Warlord can lead the army.");
    atMost(masters,Math.floor(limit/1000),"Allow one Master of the Legion per full 1,000 points across the army.");
    const daemons = forces.find(f=>["Bound Daemons","Daemons of the Ruinstorm"].includes(f.name));
    if (daemons) {
      const dominions = named(rows,"Ætheric Dominion (Whole Army)");
      if (!dominions.length) issues.push({force:daemons.id,role:"Army Options",message:"Choose an Ætheric Dominion for the army."});
      atMost(dominions,1,"Choose a single Ætheric Dominion for the whole army.");
    }
    let title = "Crusade";
    for (const [i,f] of forces.entries()) {
      const units = rows.filter(x=>x.u.faction===f.id);
      const role = key=>units.filter(x=>x.role===key);
      const troops = role("Troops");
      const lords = role("Lords of War");
      if (f.name==="Bound Daemons") {
        if (!i) title = "Bound Daemons";
        issues.push({review:true,message:"Check the summoning and detachment requirements for Bound Daemons separately."});
        continue;
      }
      if (f.name==="Questoris Household") {
        if (!i) title = f.name;
        slot(f,"Troops",2,10,troops);
        slot(f,"Lords of War",0,Math.floor(troops.length/2),lords);
        continue;
      }
      if (f.name==="Titan Legions") {
        if (!i) title = "Titan Maniple";
        slot(f,"HQ",0,2,role("HQ"));
        slot(f,"Troops",0,6,troops);
        slot(f,"Lords of War",0,3,lords);
        if (!troops.length && !lords.length)
          issues.push({message:"A Titan Maniple needs a Troops or Lords of War choice."});
        continue;
      }
      const rites = named(units,"Rite of War");
      atMost(rites,1,"Choose a single Rite of War for this detachment.");
      const rite = rites.find(x=>x.r.chosen.some(c=>c.depth && c.n.kind!=="group"));
      if (rite && !units.some(x=>rule(x,"Master of the Legion")))
        rite.issue("A Rite of War requires a Master of the Legion in this detachment.");
      if (rite) rite.issue("Confirm any role changes and restrictions from this Rite of War.",true);
      for (const [name,min,max] of i?allied:crusadeChart(units,rite)) {
        const entries = role(name);
        const support = entries.filter(x=>rule(x,"Support Squad"));
        if (!rite && entries.length>=min && entries.length-support.length<min)
          support[0].issue("Support Squads cannot fill compulsory "+name+" slots. Choose "+min+" eligible "+name+" "+(min===1?"unit.":"units."));
        slot(f,name,min,max,entries);
      }
      if (i) {
        for (const item of units.filter(x=>["Primarch","Lords of War","Fortification"].includes(x.role)))
          item.issue("Check this choice separately. The Allied Detachment chart has no "+item.role+" slot.",true);
      } else {
        atMost(lords,1,"A standard Lord of War detachment has one choice.");
        slot(f,"Lords of War",0,Math.floor(limit/4),[...lords,...role("Primarch")],
          {label:"Primarch and Lords of War",points:true,limitText:"≤ 25%"});
      }
    }
    if (forces.length>1) issues.push({kind:"allies",review:true,message:"Check the alliance level and any restrictions between these detachments."});
    return [title,"Based on catalogue roles and the selected points limit. Check special detachments, Rites of War and units that change roles separately."];
  }

  // Pinned Warhammer_Old_World.json, Open War and its allied contingent.
  // Columns are minimum Core and maximum Special, Rare and Mercenaries.
  const oldWorldLimits = {
    "Minotaur Blood Herd":[33,50,33,20], "Wild Herd":[33,50,33,20],
    "Expeditionary Force":[25,50,33,25], "Royal Clan":[25,50,25,25], "Slayer Host":[20,50,25,20],
    "Jade Fleet":[25,50,25,33], "Chracian Warhost":[33,50,33,0], "Sea Guard Garrison":[33,50,33,0],
    "Bretonnian Exiles":[25,33,33,25], "Errantry Crusade":[33,50,33,25],
    "Troll Horde":[33,50,25,20], "Renegade Crowns":[25,33,25,33], "City-State of Nuln":[25,50,25,25],
    "Mortuary Cult":[33,50,33,20], "Royal Host":[33,50,25,20],
    "Heralds of Darkness":[33,50,25,20], "Hordes of Chaos":[33,33,33,20],
    "Wolves of the Sea":[25,50,33,25], "Host of Talsyn":[25,50,33,20]
  };

  // TOW Limitations & Uniqueness. Follow the option's own group so that
  // extremely common purchases and a named character's built-in kit are safe.
  function checkOldWorldItems(row,once) {
    const groups = new Map();
    const used = new Set();
    for (const c of row.r.chosen) {
      if (c.n.kind==="group") {
        groups.set(c.path,c.n.name);
        continue;
      }
      if (c.n.kind!=="item") continue;
      const parent = c.path.slice(0,c.path.lastIndexOf("/"));
      const group = groups.get(parent);
      if (["Virtues","Chaos Mutations","Gifts of Chaos","Gifts of Chaos and Chaos Mutations"].includes(group)) {
        once(c.n.name);
        continue;
      }
      if (row.role==="Named Characters" || !["Unique Items","Unique Weapons"].includes(group)) continue;
      once(c.n.name);
      const category = parent.slice(0,parent.lastIndexOf("/"));
      if (used.has(category)) row.issue("Choose one non-common item from "+groups.get(category)+" for this model.");
      used.add(category);
    }
  }

  function oldWorld({db,forces,rows,limit,slot,issues}) {
    const normal = [25,50,25,20];
    for (const [i,f] of forces.entries()) {
      const units = rows.filter(x=>x.u.faction===f.id);
      const variant = f.name.split(" - ")[1];
      const limits = i && ["Hordes of Chaos","Renegade Crowns","Jade Fleet","Slayer Host"].includes(variant)
        ? normal : oldWorldLimits[variant] || normal;
      const [core,special,rare,merc] = limits;
      const pct = (role,value,min=false)=>{
        const pct = value/(i?4:1);
        const points = limit*pct/100;
        const items = units.filter(x=>x.role===role || (role==="Characters" && x.role==="Named Characters"));
        slot(f,role,min?Math.ceil(points):0,min?Math.floor(limit/(i?4:1)):Math.floor(points),items,
          {points:true,limitText:(min?"≥ ":"≤ ")+pct+"%"});
      };
      if (i) {
        slot(f,"Allies",0,Math.floor(limit/4),units,{points:true,limitText:"≤ 25%"});
        issues.push({kind:"allies",review:true,message:"Confirm that "+f.name+" is an allowed ally. Allied limits use one quarter of the game budget."});
      }
      pct("Characters",50);
      pct("Core",core,true);
      pct("Special",special);
      pct("Rare",rare);
      if (f.units.some(id=>db.nodes[id].role==="Mercenaries")) pct("Mercenaries",merc);
      const generals = units.filter(x=>selected(x,"General"));
      const standards = units.filter(x=>selected(x,"Battle Standard Bearer"));
      if (!generals.length) {
        const candidate = units.find(x=>x.offers("General") && !standards.includes(x));
        issues.push({key:candidate?.u.key,force:f.id,role:candidate?undefined:"Characters",
          message:"Choose a General for "+f.name+"."});
      }
      atMost(generals,1,"Choose only one General for "+f.name+".");
      atMost(standards,1,"Choose only one Battle Standard Bearer for "+f.name+".");
      for (const general of generals) {
        if (standards.includes(general)) general.issue("A Battle Standard Bearer normally cannot also be General. Check for a specific exception.",true);
        if (rule(general,"Loner")) general.issue("Choose a General without the Loner rule.");
      }
      // Minimum Three Units / Creating an Allied Contingent. A mixed unit
      // with ordinary infantry and beasts remains a single unit.
      const count = units.filter(x=>{
        if (["Characters","Named Characters"].includes(x.role)) return false;
        if (i) return true;
        const types = x.r.profiles.map(p=>p.stats["Troop Type"]).filter(Boolean);
        return !types.length || !types.every(t=>/^(?:swarms?|war beasts?|war machines?)$/i.test(t.trim()));
      }).length;
      if (!i && count<3) issues.push({message:"Include three non-character units. Swarms, war beasts and war machines do not count ("+count+" selected)."});
      if (i && !count) issues.push({message:"Add a non-character unit to the allied contingent."});
    }
    return ["Open War","Percentages use the game limit. Named Characters count towards Characters. Check faction-specific unit requirements, magic items and exceptions separately."];
  }

  function checkOptions(report, warn, hasChenkov, hasGrizmund) {
    const {chosen,root} = report;
    const picks = new Map();
    for (const {n,copies} of chosen) picks.set(n.name,(picks.get(n.name) || 0) + copies);
    const has = name => picks.has(name);
    const count = name => picks.get(name) || 0;
    // Guard pp. 91, 97–98. Kell doesn't require Creed. Chenkov can be
    // anywhere in the army, even in a different platoon.
    if (has("Send in the Next Wave") && !hasChenkov)
      warn("Send in the Next Wave requires Commander Chenkov in the army.");
    if (has("Colour Sergeant Kell") && has("Veteran with regimental standard"))
      warn("Kell carries the regimental standard. Remove the other standard bearer.");
    if (has("Nork Deddog") && has("Bodyguard"))
      warn("Choose Nork Deddog or regular Bodyguards.");
    if (has("Gunnery Sergeant 'Stonetooth' Harker") && has("Grenadiers"))
      warn("Harker cannot lead Grenadiers. Change the sergeant or remove that doctrine.");
    if (root.name === "Veteran Squad" && count("Veteran with special weapon") + count("Veteran with heavy flamer") > 3)
      warn("A Veteran Squad can take three special weapons in total, including the heavy flamer.");

    const chimera = has("Chimera (dedicated transport)");
    const centaur = has("Centaur (dedicated transport)");
    if (chimera && centaur) warn("Choose one dedicated transport for this squad.");
    // A squad can still buy a Chimera and deploy on foot (Guard pp. 42, 94, 99).
    if (chimera && root.name === "Ogryn Squad" && report.models > 6)
      warn("Only six Ogryns fit in a Chimera. This squad must deploy outside it.",true);
    if (centaur && root.name === "Storm Trooper Squad" && count("Storm Trooper") + count("Storm Trooper with special weapon") > 4)
      warn("A Centaur can carry five Storm Troopers including their sergeant.",true);

    // The public graph only marks supplemental roots. Recognise nested
    // options separately and check the dependencies encoded in the catalogue.
    const parents = new Map(chosen.map(c => [c.path,c.n.name]));
    const parent = path => path.slice(0,path.lastIndexOf("/"));
    const inGroup = (c,name) => parents.get(parent(c.path)) === name;
    const crew = chosen.some(c => inGroup(c,"Crew skills (General Grizmund)"));
    const versions = new Set(chosen.filter(c => c.n.name === "Use Imperial Armour version")
      .map(c => parent(parent(c.path))));
    const coaxial = chosen.some(c => inGroup(c,"Co-axial weapon (Imperial Armour version)") &&
      !versions.has(parent(parent(c.path))));
    const missiles = root.name === "Manticore Rocket Launcher" && (has("Sky Eagle Rockets") || has("Manticore Missile"));
    if (crew && !hasGrizmund) warn("Veteran crew skills require General Grizmund in the army.");
    if (coaxial || (missiles && !has("Use Imperial Armour version")))
      warn("Select the Imperial Armour version to use " + (coaxial ? "a co-axial weapon." : "these missiles."));
    if (has("Mogul Kamir") && has("Tallarn Mukaali Riders"))
      warn("Mogul Kamir cannot lead Tallarn Mukaali Riders.");
    const turret = chosen.some(c => inGroup(c,"Turret weapon") &&
      ["Autocannon","Twin-linked Heavy Bolter"].includes(c.n.name));
    if (root.expansion || chosen.some(c => supplementary.has(c.n.name)) || turret)
      warn("Check Imperial Armour eligibility, slots and costs separately.",true);
  }

  return {check};
})();
if (typeof module !== "undefined") module.exports = Validation;
