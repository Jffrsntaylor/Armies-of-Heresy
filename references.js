"use strict";

// Index only the active edition. Catalogue text is supplied on the device and
// may finish loading after the roster. Never use the wording of another game.
const References = (() => {
  const key = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f’']/g,"")
    .toLowerCase().replaceAll("&"," and ").replace(/[^a-z0-9]+/g," ").trim();
  const stub = s => /^\s*\(?see (?:C:\s*\w+|IA[A-Z]?\d+|Apoc),?\s*p(?:g)?\.?\s*\d+[^.]*\.?\)?\.?\s*$/i.test(s||"")
    || /^See IA1, pg\. 212 \(Schfeer\) and pg\. 214 \(Grizmund\)\.$/i.test(s||"");
  const bookNames={IG:"Imperial Guard",SM:"Space Marines",GK:"Grey Knights",CSM:"Chaos Space Marines"};
  function citation(text){
    const m=String(text||"").match(/\bC:\s*(IG|SM|GK|CSM),?\s*p(?:g)?\.?\s*(\d+)/i);
    if(m)return {book:bookNames[m[1].toUpperCase()],printed:+m[2]};
    const rev=String(text||"").match(/\bp(\d+)\s+C:CSM\b/i);
    if(rev)return {book:bookNames.CSM,printed:+rev[1]};
  }

  // Short, original play reminders for terms without a definition in the
  // pinned catalogues. Page identifiers are for optional private navigation.
  const orders=[
    ["Orders",29,"Issue orders in the Shooting phase, senior officers first, before the officer’s squad shoots or runs. Choose a friendly non-vehicle unit in command range, including the officer’s own squad. An officer cannot issue orders while in combat, embarked, falling back or gone to ground unless an exception applies.\n\nThe target cannot be embarked, have run, shot or already received an order this turn. Normally it cannot be falling back or gone to ground. Test the unit’s Leadership. On success, carry out the order immediately and finish its shooting for this phase. On failure it can act normally.\n\nDouble 1 grants an extra order without a test. Double 6 ends all orders for your side this phase."],
    ["Bring it Down!",30,"Choose a vehicle, vehicle squadron, monstrous creature or unit of monstrous creatures the officer can see. The ordered unit shoots it immediately with Twin-linked weapons."],
    ["Fire on my Target!",30,"Choose an enemy the officer can see. The ordered unit fires at it immediately. The target must re-roll successful cover saves against these shots."],
    ["Get Back in the Fight!",30,"Only a unit falling back or gone to ground can receive this order. It immediately regroups even if normally ineligible, or gets up. It may shoot and assault normally this turn."],
    ["First Rank, FIRE! Second Rank, FIRE!",36,"Shoot immediately at a visible target. Each lasgun fires three times within 12″. Beyond 12″ and up to 24″, each stationary lasgun fires twice if the unit did not move."],
    ["Incoming!",36,"Go to ground immediately with a +2 cover save bonus in place of the usual +1. The unit normally cannot act again until the end of its following turn."],
    ["Move! Move! Move!",36,"Run immediately. Roll three dice and use the highest die for the distance in inches."],
    ["For the Honour of Cadia!",57,"Creed’s order gives the unit Fearless and Furious Charge until the end of this turn."],
    ["Like the Wind!",64,"The ordered unit shoots immediately without running, then moves D6″ in a direction you choose."]
  ];
  const reminders={
    hh:[
      // Age of Darkness (2022), pp. 310–311 and September 2024 FAQ, pp. 7–8.
      ["Deep Strike Assault","Roll once for the group. Scatter the first model, starting at least 1″ from enemies, edges and impassable terrain. If it ends within 1″ of any of these, your opponent relocates it legally within 18″ if possible. Deploy its squad in coherency. Lose models that cannot fit.\n\nRoll a D6. On 1 your opponent places the remaining units within 24″ of the first unit. Otherwise you place them within 12″. They do not scatter. Keep clear of enemies and impassable terrain.\n\nResolve Reserve Reactions. Arrivals cannot move or run again this phase, but can normally shoot and charge. Transport passengers have separate restrictions."],
      ["Flanking Assault","Mark a table edge after deployment and before Infiltrate and Scout. Roll once for the group. On arrival roll a D6. On 1 your opponent can slide the marker up to 24″. Otherwise you can shift it up to 6″.\n\nEnter from there using normal movement. Units can run. Resolve Reserve Reactions. Units that cannot fit arrive next turn without causing Pinning tests."],
      ["Reserve Reactions","For a Deep Strike Assault or Flanking Assault, finish placing the whole group first. Enemy units within 6″ test for Pinning. Eligible opponents can then use Interceptor. Resolve disembarkation afterward. A hovering flyer must be in Hover mode. A flanking transport can move at most half its Movement to let passengers out. Passengers disembarking this way cannot charge that turn even with Assault Vehicle."],
      ["Rapid Fire","Fire twice within half range, once beyond half range up to maximum range. Moving does not change this. Firing normally prevents a charge that turn."],
      ["Assault","Fire the listed number of shots even after moving. Firing this weapon still allows a charge."],
      ["Heavy","The number gives the shots. After moving, normally only Snap Shots are possible. Blast weapons cannot make Snap Shots. Firing normally prevents a charge that turn."],
      ["Pistol","Fire at full range even after moving and still charge. A pistol also counts as a close combat weapon. A model with two pistols can fire both."],
      ["Melee","Use this profile when fighting in close combat. Apply its Strength, AP and special rules to the attacks made with it."],
    ],
    fifth:[
      ["Outflank","During deployment, declare which eligible units with Scouts or Infiltrate are outflanking. Roll a D6 on arrival from reserves. Use the left short edge on 1–2, the right on 3–4, or either on 5–6. Units bringing their dedicated transport this way must enter aboard it."],
      ["Psychic Shooting Attack","This uses a ranged shot and normally counts as an Assault weapon. Check line of sight and normal shooting restrictions. Only the targeted unit can then be assaulted. Extra powers do not grant extra shots. If allowed multiple shots from different weapons, a psyker can substitute powers for them but cannot repeat a power that turn."],
      ["Poisoned","Against a target with Toughness, use the wound roll printed in brackets. This gives no bonus against vehicles. See Poisoned Weapon for the close combat rule."],
      ["Ignores Cover","The target cannot take a cover save against wounds inflicted by this attack."],
      ["Melee","Resolve attacks with this weapon in close combat using the wielder’s characteristics and the weapon’s stated modifiers."],
      ...orders
    ]
  };
  const corrections={
    "Desert Raider":"Al’Rahem can issue two orders per turn within 12″. Choose from Bring it Down!, First Rank, FIRE! Second Rank, FIRE! and Like the Wind!",
    "Grav Chute Insertion":"Even after moving flat out, a Valkyrie or Vendetta can drop passengers at a point along its flight path. Use Deep Strike. If the squad scatters, every model tests for dangerous terrain. If any model cannot deploy, the whole squad is destroyed.",
    "Look out - Arghh!":"While a Bodyguard survives, each time the enemy wounds the Command Squad, resolve up to two wounds assigned to the Company Commander against the Bodyguards instead.",
    "Combined Squad":"At deployment, combine Infantry Squads from the same platoon if you wish. Conscripts, Veterans and other squad types cannot join this way. The combined unit stays together for the battle and can embark only if the entire unit fits.",
    "Send in the Next Wave":"An army with Commander Chenkov can buy this for Conscripts. At the start of your turn you may remove the squad as destroyed. When a squad with this upgrade is removed, you may bring in a fresh, full-strength copy with the same equipment at the start of your next turn. It enters from your board edge as a new unit arriving from reserves.",
    "Chem Cannon":"Against a target with Toughness, a hit wounds on 2+.",
    "Hellfury Missile":"Targets cannot take cover saves against this missile.",
    "Deathstrike Missile":"Indirect fire only. After scatter, roll D3+3 for the blast radius in inches. Hit every model in that radius. Use Strength 10 for armour penetration throughout. No cover saves apply.",
    "T-minus five minutes to launch...and counting":"Do not launch on turn one or after moving. Roll a D6. Add 1 for each full game turn on the table. Subtract 1 per Weapon Destroyed result assigned to the missile and 1 if the launcher suffered any Crew Shaken or Crew Stunned results last turn. Launch on 6+ or an unmodified 6. These results delay the missile instead of destroying it or automatically stopping launch.",
    "Frag Assault Launchers":"Passengers charging on the turn they disembark from a Land Raider Crusader or Redeemer count as having frag grenades.",
    "Jamming Beacon":"Within 6″ of the Land Speeder Storm, gear that prevents Deep Strike scatter stops working. Enemy units attempting to Deep Strike there scatter 4D6″ in place of 2D6″.",
    "Cluster Mines":"After placing terrain, declare the mines and secretly record one area terrain feature per equipped Scout Bike Squad, even if split into Combat Squads. Each feature can be mined once. After the first unit of either side moves in, resolve 2D6 Strength 4, AP – shooting hits without cover saves. Use rear armour for vehicles, then expend the mines."
  };
  // Imperial Armour Vol. 1, August 2009 update, command vehicles.
  const tanks={
    "Command Crew":"The command crew has Ballistic Skill 4. The vehicle profile already includes this change.",
    "Grace of the Throne":"Grizmund commands this Mars Alpha Leman Russ. It starts with a battle cannon and hull heavy bolter and uses the usual Leman Russ options. See Command Crew and Best of the Best for the command benefits.",
    "My Boys Love It!":"When Schfeer’s tank forces a Tank Shock test, reduce the enemy unit’s Leadership by 1 for that test.",
    "Veteran Tank Hunters":"Schfeer’s crew adds 1 to its armour penetration rolls.",
    "Best of the Best":"Other tanks under Grizmund can buy multiple Ace Crew skills. Each vehicle can take a given skill only once."
  };
  function prepare(db,game){
    for(const [name,pageOrText,body] of reminders[game]||[]){
      const order=!!body,reserve=game==="hh"&&/^(?:Deep Strike Assault|Flanking Assault|Reserve Reactions)$/.test(name);
      const corePage=game==="fifth"&&({"Outflank":94,"Psychic Shooting Attack":50})[name];
      db.rules["guide-"+key(name)]={
        name,text:body||pageOrText,summary:true,order,
        source:order?"Imperial Guard":reserve?"Age of Darkness · Reserve actions":game==="hh"?"Age of Darkness · Weapon types":"Warhammer 40,000 5e",
        ...(order?{origin:{book:"Imperial Guard",printed:pageOrText}}:{}),
        ...(corePage?{origin:{book:"Rulebook",printed:corePage}}:{})
      };
    }
    if(game!=="fifth")return;
    const profiles=Object.values(db.profiles), rules=Object.values(db.rules);
    // Some Guard entries point to another codex whose full entry already
    // exists. Resolve only those specific redirects, including plural forms.
    const redirects={
      "Psychic Beacon":rules.find(x=>x.source==="Grey Knights"&&x.name==="Psychic Beacon")?.text,
      "Servo-skull":profiles.find(x=>x.source==="Grey Knights"&&x.name==="Servo-skulls")?.stats.Description,
      "Psyk-out Grenades":profiles.find(x=>x.source==="Grey Knights"&&x.name==="Psyk-out Grenade")?.stats.Description
    };
    function fix(item,fields,k){
      const text=fields[k],origin=citation(text);
      if(!origin)return;
      item.origin=origin;
      if(Object.hasOwn(corrections,item.name)&&(origin.book==="Imperial Guard"||stub(text))){
        fields[k]=corrections[item.name];item.summary=true;
      }else if(stub(text)&&origin.book==="Grey Knights"&&Object.hasOwn(redirects,item.name)&&redirects[item.name]){
        fields[k]=redirects[item.name];
      }
    }
    for(const item of rules){
      if(/^See IA1, pg\. 21[24]/i.test(item.text)&&Object.hasOwn(tanks,item.name)){
        item.text=tanks[item.name];
        item.summary=true;
        item.source="Imperial Armour I · 2009 update";
      }
      fix(item,item,"text");
    }
    for(const item of profiles)for(const k of ["Description","Notes","Ability"])fix(item,item.stats,k);
  }

  const aliases={
    hh:{"template":"template weapons","one shot":"one use one shot","one use":"one use one shot",
        "large blast":"blast","massive blast":"blast","apocalyptic blast":"blast",
        "get hot":"gets hot","poison":"poisoned","ordinance":"ordnance","ordnance1":"ordnance","sundering":"sunder",
        "assult":"assault","deflagerate":"deflagrate","reaping blows":"reaping blow","master 0crafted":"master crafted",
        "pyromanric desolation":"pyromantic desolation","santic":"sanctic"},
    fifth:{"one shot":"one shot only","scout":"scouts","infiltrators":"infiltrate","turbo boost":"turbo boosters",
        "frfsrf":"first rank fire second rank fire","fnp":"feel no pain","atsknf":"and they shall know no fear",
        "order":"orders","twinlinked":"twin linked","ignore cover":"ignores cover","look out arrrgh":"look out arghh",
        "poison":"poisoned","one use only":"one shot only","orgnance":"ordnance"},
    tow:{"magic missile":"magic missiles","magic vortex":"magical vortex","armourbane":"armour bane",
         "multiple wound":"multiple wounds","extra attack":"extra attacks","strikes last":"strike last",
         "quick shoot":"quick shot","require two hands":"requires two hands"}
  };
  const ignore=new Set(("an the all normal one two only must may special rule rules models model units unit base bases turn movement "+
    "phase shooting combat weapons weapon hits damage wound wounds attacks attack strength toughness leadership initiative save saves "+
    "armour range points type dice victory example characters character target enemy order army force line light heavy assault "+
    "move charge fire rapid blast template run fast tank vehicle vehicles march skirmish magic transport building formation "+
    "end start test power pistol melee artillery cavalry infantry standard command champion general size roll rolls "+
    "independent important summary notes note special targeting additional effects rules area long short range armour").split(" "));
  const commonPhrases=new Set(["the turn","the unit","the model","the enemy","a unit","a model","special rules","unit type","a weapon","one shot","the game"]);
  function family(name){
    return key(name?.replace(/\s*\([+\dDXx"″ -]+\)\s*$/,""));
  }
  // Old World tables start with a blank row and an alignment row. A few
  // tables have no headings, so leave their first result in the body.
  function blocks(text){
    const parts=[];
    const table=/^[ \t]*\|(?:[ \t]*\|)+[ \t]*\r?\n\|(?::--\|)+[ \t]*\r?\n/gm;
    const row=/[ \t]*\|([\s\S]*?)\|[ \t]*(?:\r?\n|$)/y;
    let last=0;
    for(const m of text.matchAll(table)){
      // A list of special rules can span multiple lines in the same cell.
      const rows=[];
      let end=m.index+m[0].length,match;
      row.lastIndex=end;
      while((match=row.exec(text))){
        rows.push(match[1].split("|").map(s=>s.trim()));
        end=row.lastIndex;
      }
      if(!rows.length)continue;
      if(m.index>last)parts.push({text:text.slice(last,m.index)});
      const head=/^(?:\*{0,2}(?:2?D6|name|troop type|size of game)\b|$)/i.test(rows[0][0])?rows.shift():[];
      parts.push({head,rows});
      last=end;
    }
    if(last<text.length)parts.push({text:text.slice(last)});
    return parts;
  }
  const token=/[\p{L}\d]+(?:['’][\p{L}\d]+)*|&/gu;
  const category=field=>/^(?:unit type|troop type|sub-type)$/i.test(field)?"unit":
    /^(?:type|special rules?|range|gear|spell|equipment)$/i.test(field)?"field":"body";
  const sourceName=s=>(s||"").split(/ · |, p\. /)[0];
  function create(db,game){
    prepare(db,game);
    const candidates=new Map(), starts=new Map(), traits=new Map(), sections=new Map();
    const entries=[],names=aliases[game]||{};
    function register(term,entry){
      if(!term||term.length<3||/^\d+$/.test(term))return;
      if(!candidates.has(term))candidates.set(term,[]);
      candidates.get(term).push(entry);
      const words=term.split(" ");
      starts.set(words[0],Math.max(starts.get(words[0])||0,words.length));
    }
    function add(kind,id,item){
      const term=key(item.name);
      if(!term)return;
      const entry={kind,id,item,term,num:entries.length};
      entries.push(entry);
      if(kind==="section"){
        if(!sections.has(term))sections.set(term,entry);
        if(/^(?:models|units|bases|weapons|summary|example)$/.test(term))return;
      }
      if(kind==="profile"&&/^(?:Unit|Model|Base|Vehicle|Transport|Fortification|Knights and Titans|.*Walker.*|Super-Heavy Vehicle)$/.test(item.type))return;
      if(game==="hh"&&item.name==="Melee Weapon*")return;
      register(term,entry);
      if(/\s*\(X\+?\)$/i.test(item.name))register(key(item.name.replace(/\s*\(X\+?\)$/i,"")),entry);
      if(kind==="rule"&&game==="hh"&&/ (?:unit )?(?:sub )?type$/.test(term)){
        const stem=term.replace(/ (?:unit )?(?:sub )?type$/,"");
        traits.set(stem,entry);
        if(stem!=="heavy")register(stem,entry);
      }
    }
    for(const [id,item] of Object.entries(db.rules))add("rule",id,item);
    for(const [id,item] of Object.entries(db.profiles))add("profile",id,item);
    for(const [id,item] of (db.sections||[]).entries())add("section",id,item);
    for(const [alias,to] of Object.entries(names))if(!candidates.has(alias)){
      for(const entry of candidates.get(to)||[])register(alias,entry);
    }
    function pick(term,ctx={}){
      const mode=category(ctx.field||"");
      if(mode==="unit"&&traits.has(term))return traits.get(term);
      const group=candidates.get(term);
      if(!group)return;
      const source=sourceName(ctx.owner?.source),force=ctx.force;
      let winner,score=-1,ambiguous=false;
      for(const e of group){
        const {item,kind}=e;
        const s=sourceName(item.source);
        if(kind!=="profile"&&(!item.text||stub(item.text)||item.text.length<80&&key(item.text)===e.term))continue;
        if(kind==="profile"&&!Object.values(item.stats).some(v=>v&&v!=="-"&&!stub(v)))continue;
        const core=/^(?:Main Rules|Both Astartes Army Books|Warhammer 40,000 5e|Warhammer The Old World|Core Rulebook|Age of Darkness)/.test(s);
        const weapon=mode==="field"&&/^(?:type|special rules?)$/i.test(ctx.field);
        let rank=kind==="section"?1:kind==="profile"?2:6;
        if(e.term===term)rank+=1;
        if(kind!=="section"){
          if(core)rank+=6;
          if(game==="hh"&&term.startsWith("legiones astartes ")&&/^LA - /.test(s))rank+=12;
          if(s&&s===force)rank+=7;
          if(s&&s===source)rank+=8;
          if(item.order&&force!=="Imperial Guard"&&!/^Imperial Guard|Death Korps/.test(source)&&ctx.owner)continue;
          if(game==="fifth"&&weapon&&s==="Warhammer 40,000 5e Rulebook")rank+=30;
          if(game==="hh"&&weapon&&term==="psy shock"&&s==="Liber Imperium")rank+=16;
          if(game==="hh"&&weapon&&term==="fearsome ruin"&&item.text?.includes("a weapon with this"))rank+=16;
          if(game==="fifth"&&term==="heavy"&&mode==="unit"&&s.endsWith("Rulebook"))continue;
        }
        if(rank>score){score=rank;winner=e;ambiguous=false;}
        else if(rank===score&&rank<10){
          const body=x=>x.text||JSON.stringify(x.stats);
          if(key(body(winner.item))!==key(body(item)))ambiguous=true;
        }
      }
      if(!ambiguous)return winner;
    }
    function resolve(label,ctx={}){
      const base=label.trim().replace(/\s*\((?:[+X\dD"″/ -]+|[a-z]+ only)\)\s*$/i,"")
        .replace(/\s+(?:\d+|\d*d\d+)(?:\+\d+)?$/i,"");
      return pick(key(label),ctx)||pick(key(base),ctx);
    }
    // Match the longest complete name, preserving the actual printed value,
    // punctuation and case. Links are rendered lazily, so cycles are safe.
    function links(value,ctx={}){
      const mode=category(ctx.field||""), prose=mode==="body";
      const tokens=Array.from(value.matchAll(token),m=>({start:m.index,end:m.index+m[0].length,word:key(m[0])}));
      const found=[],seen=new Set(),owner=family(ctx.owner?.name);
      for(let i=0;i<tokens.length;i++){
        const t=tokens[i],limit=starts.get(t.word);
        if(!limit)continue;
        let best,term="";
        for(let j=i;j<Math.min(i+limit,tokens.length);j++){
          const w=tokens[j];
          if(j>i&&/[.;:\n!?/]/.test(value.slice(tokens[j-1].end,w.start))&&t.word!=="first"&&t.word!=="move")break;
          term+=(j===i?"":" ")+w.word;
          const prayer=game==="tow"&&term==="prayer"&&ctx.owner?.name==="Battle Howl";
          if(!candidates.has(term)&&!prayer)continue;
          if(prose&&commonPhrases.has(term))continue;
          const typed=prose&&/^(?:heavy|assault|pistol|melee|blast|template)$/.test(term)&&/^\s+(?:weapons?\b|\d+\b)/i.test(value.slice(w.end));
          if(prose&&j===i&&!typed&&(ignore.has(term)||term.length<4||!/[A-Z]/.test(value[t.start])&&!/^(?:orders|twinlinked|bolter|lasgun|outflank)$/.test(term)))continue;
          const match=pick(prayer?"prayers of ulric":term,typed?{...ctx,field:"Type"}:ctx);
          if(!match)continue;
          if(prose&&match.kind==="profile"&&j===i&&!/^(?:Spell|Psychic Power|Wargear Item|Ability|Weapons?)$/.test(match.item.type))continue;
          best={start:t.start,end:w.end,index:j,entry:match};
        }
        if(!best)continue;
        i=best.index;
        if(value.slice(t.start,best.end).includes("(")){
          const closing=value.slice(best.end).match(/^[+"″]*\)/);
          if(closing)best.end+=closing[0].length;
        }
        const tail=value.slice(best.end);
        const suffix=tail.match(/^\s*\([\dDXx+″" /-]+\)/)||(!prose&&tail.match(/^\s+(?:\d*D\d+|\d+)(?:\+\d+)?\b/i));
        if(suffix){
          best.end+=suffix[0].length;
          const exact=pick(key(value.slice(t.start,best.end)),ctx);
          if(exact)best.entry=exact;
          while(tokens[i+1]?.start<best.end)i++;
        }
        if((prose||!ctx.owner?.stats||best.entry.kind==="profile")&&family(best.entry.item.name)===owner)continue;
        if(seen.has(best.entry.num)&&prose)continue;
        if(prose&&best.entry.kind==="section"&&tokens[best.index]===t)continue;
        seen.add(best.entry.num);
        found.push(best);
      }
      return found;
    }
    function related(item,force){
      const name=key(item.name);
      const targets=[];
      if(game==="tow"&&name==="giants club")targets.push("Giant Attacks");
      if(game==="tow"&&name==="bonegrinder giants club")targets.push("Bonegrinder Giant Attacks");
      if(game==="hh"&&item.name.endsWith("Legion Inductii Template")){
        targets.push("Inductii Sub-type");
        const legion=item.name.split(" Legion Inductii")[0];
        const trait={"White Scars":"Proof of Valour","World Eaters":"Ravening Madmen","Space Wolves":"Headstrong",
          "Blood Angels":"The Revenant Legion","Salamanders":"Wargear of Heroes","Night Lords":"Unscrupulous Murderers",
          "Word Bearers":"Empty Vessels","Sons of Horus":"Creed of Brutality","Emperor’s Children":"Perfection Embodied"}[legion];
        if(trait)targets.push(trait);
      }
      if(game==="hh"&&name==="archmagos anacharis scoria")targets.push("Rites of the Beast","Patris Cybernetica","Pride of Place");
      if(game==="fifth"&&item.order){
        if(name==="orders")targets.push(...orders.slice(1).map(o=>o[0]));
        else targets.push("Orders");
      }
      if(game==="tow"&&["detachment","regimental unit"].includes(name)){
        targets.push("Creating a Detachment","Creating a Regimental Unit","Detachment Special Rules",
          "Regimental Deployment","Regimental Leadership","Regimental Psychology");
      }
      return targets.map(s=>resolve(s,{owner:item,force})).filter(Boolean);
    }
    return {resolve,links,entries,sections,related};
  }
  return {create,stub,key,blocks};
})();
if(typeof module!=="undefined")module.exports=References;
