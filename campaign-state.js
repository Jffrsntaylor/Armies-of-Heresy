"use strict";

// Original campaign rules. No DOM, catalogue lookups or edits to the builder.
// A unit's fleet and surface location are mutually exclusive. Its Battle Mode
// source is unique inside its own player's roster, not across opponents.
const CampaignState=(()=>{
  const L=typeof module==="undefined"?CampaignLogistics:require("./campaign-logistics.js");
  const H=typeof module==="undefined"?CampaignSupport:require("./campaign-support.js");
  const T=typeof module==="undefined"?CampaignTerrain:require("./campaign-terrain.js");
  const types=["hive","forge","ocean","ice","desert","garden","volcanic","gas"];
  const beats={broadside:"screen",screen:"intercept",intercept:"broadside"};
  const fieldTactics=T.tactics;
  const campTargets={bridge:"command tent",engines:"supply wagons",hangar:"horse lines"};
  const between=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
  const record=o=>o!==null&&typeof o==="object"&&!Array.isArray(o);
  const string=(s,n=160)=>typeof s==="string"&&s.trim().length>0&&s.length<=n;
  const player=(s,id)=>s.players.find(p=>p.id===id);
  const world=(s,id)=>s.worlds.find(w=>w.id===id);
  const fleet=(s,id)=>s.fleets.find(f=>f.id===id);
  const onGround=(s,id)=>s.units.filter(u=>u.world===id&&u.remaining>0);
  const blocked=(s,id,p)=>s.fleets.some(f=>f.world===id&&f.player!==p&&f.hull>0);
  function check(condition,message){
    if(!condition)throw Error(message);
  }
  function neighbors(s,id){
    return s.links.filter(pair=>pair.includes(id)).map(([a,b])=>id===a?b:a);
  }
  function reachable(s,start,allow=()=>true){
    const reached=new Set();
    if(allow(start))reached.add(start);
    for(const id of reached)for(const next of neighbors(s,id))if(allow(next))reached.add(next);
    return reached;
  }
  function orbit(s,id){
    const owners=new Set(s.fleets.filter(f=>f.world===id&&f.hull>0).map(f=>f.player));
    return owners.size>1?"contested":owners.values().next().value??null;
  }
  function supplied(s,id,p){
    if(s.intel)return s.viewer===p&&s.intel.supply.includes(id);
    if(s.game==="tow")return L.connected(s,p).has(id);
    if(s.operations)return L.secure(s,id,p);
    const start=player(s,p)?.home;
    return !!start&&reachable(s,start,w=>world(s,w).owner===p&&!blocked(s,w,p)).has(id);
  }
  function income(s,p){
    if(s.intel)return s.viewer===p?s.intel.income:0;
    if(s.mode==="defence"||s.mode==="boarding")return 0;
    // Trade requires control, but remote holdings can score without a supply
    // line. They still need that line to replenish troops or repair ships.
    return s.worlds.reduce((n,w)=>w.owner===p&&!blocked(s,w.id,p)&&
      !s.units.some(u=>u.world===w.id&&u.player!==p&&u.remaining>0)?n+w.value:n,0);
  }
  function log(s,text,details){
    s.log.push({round:s.round,player:s.turn,text,...details});
  }
  // Starting areas constrain placement only. Once a campaign starts, orders
  // and reinforcements use the ordinary movement and supply rules.
  function zoneProblem(s,p,checkPositions=true){
    const zone=p.deployWorlds;
    if(zone===undefined)return "";
    if(!Array.isArray(zone)||!between(zone.length,1,s.worlds.length)||new Set(zone).size!==zone.length||
      Array.from(zone).some(id=>!world(s,id)))return "Choose a valid deployment zone.";
    if(s.mode==="defence"&&s.defender===p.id&&!zone.includes(s.capital))
      return "Include the capital in the defender’s deployment zone.";
    if(!checkPositions)return "";
    if(s.fleets.some(f=>f.player===p.id&&!zone.includes(f.world)))
      return s.game==="tow"?"Place all warbands inside your deployment zone.":"Place all fleets inside your deployment zone.";
    if(s.units.some(u=>u.player===p.id&&!u.reserve&&!u.omitted&&u.world&&!zone.includes(u.world)))
      return s.game==="tow"?"Place all garrisons inside your deployment zone.":"Place all ground units inside your deployment zone.";
    return "";
  }
  function create(config){
    const s=structuredClone(config);
    const fantasy=s.game==="tow";
    check(Array.isArray(s.players)&&s.players.length,"Choose your players.");
    for(const p of s.players)p.score=0;
    Object.assign(s,{round:1,turn:s.players[0].id,ap:s.actions,log:[],winner:null});
    if(s.operations){
      L.initialize(s);
      H.initialize(s);
    }
    validate(s);
    check(!s.fleets.some(f=>f.ambush||f.raided)&&!s.units.some(u=>u.stragglers),"Ambushes, train raids and supply losses begin after deployment.");
    for(const p of s.players){
      const reason=zoneProblem(s,p);
      check(!reason,p.name+" · "+reason);
    }
    if(s.mode==="defence"){
      const capital=world(s,s.capital);
      check(capital.owner===s.defender,"Give the defender control of "+capital.name+" before starting.");
      check(onGround(s,s.capital).some(u=>u.player===s.defender),
        fantasy?"Garrison "+capital.name+" with at least one defending regiment.":"Deploy at least one defending unit on the surface of "+capital.name+".");
      for(const p of s.players)if(p.id!==s.defender)check(hasCrew(s,p.id),
        (fantasy?"Assign an invasion regiment to an active warband for ":"Deploy an invasion force aboard an operational fleet for ")+p.name+".");
    }
    if(s.mode==="boarding")for(const p of s.players)
      check(hasCrew(s,p.id),(fantasy?"Assign a raiding regiment to an active warband for ":"Deploy a boarding party aboard an operational fleet for ")+p.name+".");
    log(s,s.name+" begins. "+s.players[0].name+" has the initiative.");
    if(s.mode==="defence")log(s,player(s,s.defender).name+" must defend "+world(s,s.capital).name+
      " through round "+s.roundLimit+(fantasy?". Invaders must hold the settlement and drive enemy warbands from the field.":
        ". Invaders must take and hold the surface and clear hostile ships."));
    if(s.mode==="boarding")log(s,(fantasy?"Only camp raids score.":"Only shipboard actions score.")+" Earn 2 VP for a successful raid or 1 VP for repelling one.");
    return s;
  }
  function hasCrew(s,p){
    return s.units.some(u=>u.player===p&&u.fleet&&u.remaining&&fleet(s,u.fleet).hull>0);
  }

  // Roster choices, wound limits and catalogue IDs are checked by the caller
  // against the local catalogue. Check the strategic board and its references
  // here before accepting an imported archive.
  function validate(s,view=false){
    check(record(s)&&string(s.name)&&["fifth","hh","tow"].includes(s.game),"Unknown campaign or game.");
    const fantasy=s.game==="tow";
    check(s.fog===undefined||typeof s.fog==="boolean","Invalid fog of war setting.");
    check(view?s.fog===true&&s.viewer!==undefined:s.viewer===undefined&&s.sight===undefined&&s.intel===undefined,
      "A limited view cannot replace the campaign.");
    check(between(s.seed,-2147483648,4294967295)&&["red","gold","blue","white"].includes(s.star),
      fantasy?"Choose a season and a valid map seed.":"Choose a star and a valid system seed.");
    check(s.seasonLength===undefined||fantasy&&between(s.seasonLength,0,3),"Invalid season length.");
    check(between(s.actions,1,20)&&between(s.bonus,0,10)&&between(s.roundLimit,1,100)&&
      between(s.target,0,99999)&&typeof s.attrition==="boolean","Check campaign limits and attrition.");
    check(s.pointsLimit===undefined||between(s.pointsLimit,0,999999),"Use a whole number from 0 to 999,999 for the army points limit.");
    function ids(rows,min,max,kind,nameLimit=160){
      check(Array.isArray(rows)&&between(rows.length,min,max),"Choose "+min+" to "+max+" "+kind+".");
      const used=new Set();
      for(const r of rows){
        check(record(r)&&string(r.id,2048)&&/^[a-zA-Z0-9_-]+$/.test(r.id)&&
          !["draw","contested","__proto__","prototype","constructor"].includes(r.id)&&
          !used.has(r.id),"Invalid or repeated ID in "+kind+".");
        check(string(r.name,nameLimit),"Please name all "+kind+".");
        used.add(r.id);
      }
      return used;
    }
    const players=ids(s.players,2,4,"players"),worlds=ids(s.worlds,3,12,fantasy?"provinces":"worlds");
    // Campaigns created before the mode selector are standard conquest.
    check(s.mode===undefined||["conquest","defence","boarding"].includes(s.mode),"Unknown campaign mode.");
    if(s.mode==="defence"){
      check(players.has(s.defender)&&worlds.has(s.capital),"Choose a defender and a capital.");
      check(!s.players.some(p=>p.id!==s.defender&&p.home===s.capital),
        fantasy?"Choose a capital outside the invaders’ home provinces.":"Choose a capital outside the invading players’ home worlds.");
    }
    ids(s.fleets,view?0:players.size,8*players.size,fantasy?"warbands":"fleets");
    ids(s.units,view?0:players.size,3000*players.size,fantasy?"regiments":"units",256);
    check(between(s.round,1,s.roundLimit)&&players.has(s.turn)&&between(s.ap,0,s.actions)&&
      (s.winner===null||s.winner==="draw"||players.has(s.winner)),"Invalid campaign turn.");
    for(const p of s.players){
      check(typeof p.color==="string"&&/^#[\da-f]{6}$/i.test(p.color)&&worlds.has(p.home)&&between(p.score,0,24000),
        "Check the colour, home and score for "+p.name+".");
      const zoneError=zoneProblem(s,p,false);
      check(!zoneError,p.name+" · "+zoneError);
      const minimum=view&&s.viewer!==p.id?0:1;
      check(between(s.fleets.filter(f=>f.player===p.id).length,minimum,8),(fantasy?"Choose 1 to 8 warbands for ":"Choose 1 to 8 fleets for ")+p.name+".");
      const troops=s.units.filter(u=>u.player===p.id);
      check(between(troops.length,minimum,3000),(fantasy?"Assign 1 to 3,000 regiments to ":"Assign at least one unit and at most 3,000 to ")+p.name+".");
      check(new Set(troops.map(u=>u.source)).size===troops.length,(fantasy?"Repeated regiment in ":"Repeated unit in ")+p.name+".");
    }
    for(const w of s.worlds){
      check(types.includes(w.type)&&between(w.value,0,20)&&between(w.defence,0,10)&&
        (w.owner===null||players.has(w.owner)),"Check the type, owner, value and defence of "+w.name+".");
      check([w.x,w.y,w.z].every(n=>Number.isFinite(n)&&Math.abs(n)<=2),"Invalid position for "+w.name+".");
    }
    const pairs=new Set();
    check(Array.isArray(s.links)&&s.links.length<=66,fantasy?"Invalid road list.":"Invalid route list.");
    for(const pair of s.links){
      check(Array.isArray(pair)&&pair.length===2&&pair.every(id=>worlds.has(id))&&pair[0]!==pair[1],
        fantasy?"Roads must link two different provinces.":"Routes must link two different worlds.");
      const key=pair.slice().sort().join(":");
      check(!pairs.has(key),fantasy?"Remove duplicate roads.":"Remove duplicate routes.");
      pairs.add(key);
    }
    check(reachable(s,s.worlds[0].id).size===worlds.size,fantasy?"Connect every province to the road network.":"Connect every world to the route network.");
    for(const f of s.fleets){
      check(players.has(f.player)&&worlds.has(f.world)&&between(f.max,1,30)&&between(f.hull,0,f.max)&&
        between(f.attack,0,10)&&between(f.armor,0,10),"Check the owner, location and ratings of "+f.name+".");
      check(f.hull||f.world===player(s,f.player).home,fantasy?"Routed warbands must return to their home province.":"Disabled fleets must be in home reserve.");
      if(f.boardedRound!==undefined)check(between(f.boardedRound,1,s.round),fantasy?"Invalid camp raid date.":"Invalid boarding action date.");
      if(f.ambush!==undefined)check(f.ambush===true&&(!view||s.viewer===f.player)&&
        T.waiting(s,f.world)===f&&T.canHide(s,f),"Invalid woodland ambush.");
      if(f.raided!==undefined)check(fantasy&&s.operations&&f.raided===true&&f.player===s.turn&&
        (!view||s.viewer===f.player),"Invalid supply train raid.");
    }
    for(const u of s.units){
      check(players.has(u.player)&&string(u.source,2048)&&Number.isFinite(u.points)&&
        between(u.max,1,100000)&&between(u.remaining,0,u.max)&&
        (u.damage===null||record(u.damage)),(fantasy?"Check regiment strength for ":"Check unit strength for ")+u.name+".");
      check(u.world===null?fleet(s,u.fleet)?.player===u.player:u.fleet===null&&worlds.has(u.world),
        u.name+(fantasy?" must be in a settlement or with a friendly warband.":" must be on one world or aboard a friendly fleet."));
      check(between(u.battles??0,0,s.round*s.players.length*s.actions)&&between(u.wins??0,0,u.battles??0),
        "Invalid service record for "+u.name+".");
      if(u.stragglers!==undefined)check(fantasy&&s.attrition&&u.damage&&u.remaining>0&&
        between(u.stragglers,1,u.max-u.remaining),"Invalid supply losses for "+u.name+".");
    }
    check(Array.isArray(s.log)&&s.log.every(e=>record(e)&&players.has(e.player)&&
      between(e.round,1,s.round)&&string(e.text,4096)),"Invalid campaign history.");
    if(s.operations){
      check(record(s.operations),"Invalid campaign operations.");
      L.validate(s,view);
    }else{
      check(s.operations===undefined&&s.convoys===undefined&&s.players.every(p=>p.rp===undefined)&&
        s.units.every(u=>u.reserve===undefined),"Unexpected resources in a classic campaign.");
    }
    H.validate(s,view);
    return true;
  }

  function space(s,a){
    const f=fleet(s,a.fleet),op=fleet(s,a.enemy);
    check(f&&op&&f.player!==op.player,s.game==="tow"?"Choose two opposing warbands.":"Choose two opposing fleets.");
    check([a.tactic,a.counter].every(t=>typeof t==="string"&&Object.hasOwn(beats,t)),s.game==="tow"?"Select a tactic for each warband.":"Select a tactic for each fleet.");
    const rating=(ship,stance)=>stance==="broadside"?2*ship.attack:
      stance==="screen"?2*ship.armor:ship.attack+ship.armor;
    const total=(unit,tactic,counter)=>rating(unit,tactic)+(beats[tactic]===counter?2:0)+
      L.relay(s,unit.player)+T.field(s,world(s,unit.world),unit.player,tactic);
    return {own:total(f,a.tactic,a.counter),enemy:total(op,a.counter,a.tactic)};
  }
  function ground(s,id,enemy){
    const troops=onGround(s,id),control=orbit(s,id),owner=world(s,id)?.owner;
    const bonus=p=>(control===p?s.bonus:0)+(owner===p?world(s,id).defence:0)+
      T.settlement(s,world(s,id),p)+(s.operations?L.bastion(s,id,p)+H.bonus(s,id,p,enemy):0);
    return {own:troops.filter(u=>u.player===s.turn),enemy:troops.filter(u=>u.player===enemy),
      ownBonus:bonus(s.turn),enemyBonus:bonus(enemy)};
  }
  function board(s,a){
    const selected=Array.isArray(a.units)?new Set(a.units):null;
    return {own:s.units.filter(u=>u.fleet===a.fleet&&u.remaining&&(!selected||selected.has(u.id))),
      enemy:s.units.filter(u=>u.fleet===a.enemy&&u.remaining),ownBonus:0,enemyBonus:0};
  }
  function captor(s){
    if(s.mode!=="defence")return null;
    const p=world(s,s.capital).owner;
    if(!p||p===s.defender||blocked(s,s.capital,p))return null;
    const garrison=onGround(s,s.capital);
    return garrison.length&&garrison.every(u=>u.player===p)?p:null;
  }
  function finishSiegeRound(s){
    const taken=captor(s),capital=world(s,s.capital).name;
    if(!taken&&s.round<s.roundLimit){
      const left=s.roundLimit-s.round;
      log(s,capital+" holds. "+left+" round"+(left===1?"":"s")+" left to secure the capital.");
      return;
    }
    s.winner=taken||s.defender;
    s.ap=0;
    log(s,player(s,s.winner).name+(taken?" secured "+capital:" defended "+capital+" until the deadline")+
      " and wins the campaign.");
  }
  function finishScoringRound(s){
    const ledger=s.players.map(p=>{
      const vp=income(s,p.id);
      p.score+=vp;
      return p.name+(s.mode==="boarding"?"":" +"+vp)+" ("+p.score+" VP)";
    });
    log(s,"Round "+s.round+" scored. "+ledger.join(" · ")+".");
    const high=Math.max(...s.players.map(p=>p.score));
    if(s.round===s.roundLimit||s.target>0&&high>=s.target){
      const leaders=s.players.filter(p=>p.score===high);
      s.winner=leaders.length>1?"draw":leaders[0].id;
      s.ap=0;
      log(s,leaders.length>1?"Campaign drawn at "+high+" VP.":leaders[0].name+" wins with "+high+" VP.");
    }
  }
  // Snapshot all losses on the current road network, before the weather
  // or the active commander changes. Use this same list in the preview.
  function attrition(s,p=s.turn){
    if(s.game!=="tow"||!s.attrition||s.winner||s.intel&&s.viewer!==p)return [];
    const home=player(s,p)?.home,byId=new Map(s.fleets.map(f=>[f.id,f]));
    const open=L.connected(s,p);
    const losses=[];
    for(const u of s.units){
      if(u.player!==p||u.remaining<2||u.reserve||u.omitted)continue;
      const f=byId.get(u.fleet),id=u.world??f?.world;
      if(!id||id===home||open.has(id)||f&&!f.hull)continue;
      losses.push({unit:u.id,world:id,loss:Math.min(u.remaining-1,s.star==="blue"?2:1)});
    }
    return losses;
  }
  function loseStragglers(s){
    const rows=attrition(s);
    if(!rows.length)return;
    const units=new Map(s.units.map(u=>[u.id,u])),totals=new Map();
    for(const {unit,world,loss} of rows){
      const u=units.get(unit);
      u.remaining-=loss;
      // Only the device running Battle Mode knows model wound profiles.
      // Carry headcount losses separately from any exact wound tracks.
      if(u.damage)u.stragglers=(u.stragglers||0)+loss;
      totals.set(world,(totals.get(world)||0)+loss);
    }
    for(const [id,n] of totals)log(s,player(s,s.turn).name+" · "+T.seasons[s.star]+" supply attrition at "+
      world(s,id).name+". Cut off from home, lost "+n+" model"+(n===1?"":"s")+".",{attrition:true});
  }
  function endTurn(s){
    if(s.game==="tow"){
      loseStragglers(s);
      for(const f of s.fleets)delete f.raided;
    }
    if(s.operations)H.end(s);
    const index=s.players.findIndex(p=>p.id===s.turn);
    const first=index===s.players.length-1;
    if(first){
      if(s.mode==="defence")finishSiegeRound(s);
      else finishScoringRound(s);
      if(s.winner)return;
      const season=T.forecast(s);
      if(season?.round===s.round+1)s.star=season.star;
      s.round++;
    }
    const next=s.players[first?0:index+1];
    s.turn=next.id;
    s.ap=s.actions;
    if(s.game==="tow")for(const f of s.fleets)if(f.player===s.turn)delete f.ambush;
    log(s,next.name+" takes command."+(first&&s.game==="tow"&&s.seasonLength&&(s.round-1)%s.seasonLength===0?
      " "+T.seasons[s.star]+" begins. "+T.weather[s.star]:""));
    if(s.operations)L.begin(s);
  }
  function retreat(s,f){
    if(f.hull===0){
      f.world=player(s,f.player).home;
      return f.name+(s.game==="tow"?" was routed and fell back to ":" disabled, in reserve at ")+world(s,f.world).name;
    }
    // Withdraw one lane. Prefer open friendly territory, even if the only
    // escape from a home-system siege is an unclaimed neighbour.
    const rank=id=>(blocked(s,id,f.player)?0:4)+(world(s,id).owner===f.player?2:0)+
      (world(s,id).owner===null?1:0);
    f.world=neighbors(s,f.world).sort((a,b)=>rank(b)-rank(a))[0];
    return f.name+" retreats to "+world(s,f.world).name+" with "+f.hull+"/"+f.max+(s.game==="tow"?" cohesion":" hull");
  }
  function duel(s,a,f,op,mods){
    const die=()=>1+Math.floor(Math.random()*6);
    const roll=a.die??die(),reply=a.other??die();
    const x=mods.own+roll,y=mods.enemy+reply;
    const fantasy=s.game==="tow",loss=fantasy?" cohesion.":" hull.";
    const tactic=key=>fantasy?fieldTactics[key]:key;
    const text=(fantasy?"Field battle at ":"Orbit of ")+world(s,f.world).name+". "+f.name+" ("+tactic(a.tactic)+") "+roll+" + "+mods.own+
      " = "+x+" vs "+op.name+" ("+tactic(a.counter)+") "+reply+" + "+mods.enemy+" = "+y+". ";
    if(x===y){
      f.hull--;op.hull--;
      const consequences=[f,op].filter(h=>!h.hull).map(h=>retreat(s,h));
      log(s,text+"Draw. Both lose 1"+loss+consequences.map(c=>" "+c+".").join(""));
    }else{
      const winner=x>y?f:op,loser=x>y?op:f;
      const damage=Math.min(loser.hull,Math.abs(x-y)>=3?2:1);
      loser.hull-=damage;
      log(s,text+winner.name+" wins. "+loser.name+" loses "+damage+loss+" "+retreat(s,loser)+".");
    }
  }
  // Loss of a ground battle forces a withdrawal, regardless of the attrition
  // setting. Evacuate to the nearest available carrier in hop order.
  function rescue(s,id,p){
    const ships=s.fleets.filter(f=>f.player===p);
    for(const w of reachable(s,id)){
      const ship=ships.find(f=>f.world===w&&f.hull>0);
      if(ship)return ship;
    }
    return ships[0];
  }
  function settle(s,w){
    const sides=new Set(onGround(s,w.id).map(u=>u.player));
    const before=w.owner;
    if(sides.size===1)w.owner=sides.values().next().value;
    else if(!sides.has(before))w.owner=null;
    return w.owner===before?"":w.owner?" "+player(s,w.owner).name+" takes "+w.name+".":" "+w.name+" is unclaimed.";
  }
  function resolveDeck(s,a,victor,text){
    const attacker=fleet(s,a.fleet),target=fleet(s,a.enemy);
    attacker.boardedRound=s.round;
    if(!victor)return;
    const won=victor===s.turn;
    if(s.mode==="boarding"){
      const score=won?2:1;
      player(s,victor).score+=score;
      text.push((won?"Raid successful":"Raid repelled")+" (+"+score+" VP).");
    }
    if(won&&a.deck==="hangar"){
      const home=player(s,target.player).home;
      let count=0;
      for(const u of s.units)if(u.fleet===target.id&&u.remaining){
        u.world=home;u.fleet=null;count++;
      }
      if(s.game==="tow")text.push(count?count+" regiment"+(count===1?"":"s")+" fell back from "+target.name+" to garrison "+world(s,home).name+".":
        "No defenders remain in the camp of "+target.name+".");
      else text.push(count?target.name+" evacuated "+count+" unit"+(count===1?"":"s")+" to "+world(s,home).name+".":
        "No defenders remain aboard "+target.name+".");
      return;
    }
    const ship=won?target:attacker;
    const hit=Math.min(ship.hull,won&&a.deck==="engines"?2:1);
    ship.hull-=hit;
    text.push(ship.name+" loses "+hit+(s.game==="tow"?" cohesion.":" hull."));
    if(!ship.hull||won&&a.deck==="bridge")text.push(retreat(s,ship)+".");
  }
  function engagement(s,a,w,b,losses){
    const raid=a.type==="board",enemy=b.enemy[0].player;
    const x=a.own+b.ownBonus,y=a.other+b.enemyBonus;
    const strength=u=>losses.get(u.id)?.remaining??u.remaining;
    const alive=list=>list.some(u=>strength(u)>0);
    const left=alive(b.own),right=alive(b.enemy);
    const victor=!left&&!right?null:!left?enemy:!right?s.turn:x===y?null:x>y?s.turn:enemy;
    const target=raid&&s.game==="tow"?campTargets[a.deck]:a.deck;
    const text=[raid?fleet(s,a.fleet).name+" raids the "+target+" of "+fleet(s,a.enemy).name+" at "+w.name+
      ". "+player(s,s.turn).name+" "+x+" vs "+player(s,enemy).name+" "+y+".":
      (s.game==="tow"?"Battle for the settlement of ":"Battle for ")+w.name+". "+player(s,s.turn).name+" "+a.own+" + "+b.ownBonus+
      " = "+x+" vs "+player(s,enemy).name+" "+a.other+" + "+b.enemyBonus+" = "+y+".",
      victor?player(s,victor).name+" wins.":left?"Draw. Both forces hold.":"Both forces were wiped out."];
    for(const group of [b.own,b.enemy]){
      const p=group[0].player;
      const ship=!raid&&(!left&&!right||victor&&victor!==p)?rescue(s,w.id,p):null;
      let casualties=0,evacuated=0;
      for(const u of group){
        const loss=losses.get(u.id);
        if(loss){
          casualties+=u.remaining-loss.remaining;
          if(s.attrition){
            if(loss.damage!==undefined||loss.remaining!==u.remaining){
              u.damage=structuredClone(loss.damage??null);
              delete u.stragglers;
            }
            u.remaining=loss.remaining;
          }
        }
        if(!u.remaining){
          u.world=player(s,p).home;u.fleet=null;
        }else if(ship){
          u.fleet=ship.id;u.world=null;evacuated++;
        }
      }
      if(casualties)text.push(player(s,p).name+" lost "+casualties+" model"+(casualties===1?"":"s")+
        (s.attrition?".":" (restored)."));
      if(evacuated)text.push(evacuated+(s.game==="tow"?" regiment":" unit")+(evacuated===1?"":"s")+
        (s.game==="tow"?" fell back to join ":" evacuated to ")+ship.name+".");
    }
    if(raid)resolveDeck(s,a,victor,text);
    const extra=s.operations?H.afterBattle(s,a,b,w.id):"";
    log(s,text.join(" ")+(raid?"":settle(s,w))+extra);
  }

  function boardingParty(s,a){
    const fantasy=s.game==="tow";
    check(s.mode==="boarding"||s.mode==="defence",fantasy?"Choose Camp raids or Capital defence to raid enemy camps.":"Boarding requires a boarding or system defence campaign.");
    const attacker=fleet(s,a.fleet),target=fleet(s,a.enemy);
    check(attacker?.player===s.turn&&attacker.hull,fantasy?"Choose one of your warbands with cohesion remaining.":"Choose an operational fleet under your command.");
    check(target&&target.player!==s.turn&&target.hull&&target.world===attacker.world,
      fantasy?"Choose an enemy warband in the same province.":"Choose a hostile fleet in the same orbit.");
    check(attacker.boardedRound!==s.round,fantasy?"This warband has already raided a camp this turn.":"This fleet has already launched a raid this turn.");
    check(["bridge","engines","hangar"].includes(a.deck),fantasy?"Choose a target in the enemy camp.":"Choose a deck to attack.");
    const b=board(s,a);
    check(a.units===undefined||Array.isArray(a.units)&&b.own.length===a.units.length,
      fantasy?"Select each regiment in your warband at most once.":"Select each living unit aboard your fleet at most once.");
    if(fantasy){
      check(b.own.length,a.units?.length===0?"Select at least one raiding regiment.":"Assign troops to this warband before raiding.");
      check(b.enemy.length,"The enemy camp has no defending regiments.");
      return b;
    }
    check(b.own.length,a.units?.length===0?"Select at least one unit to board.":"Embark troops before launching a raid.");
    check(b.enemy.length,"The target has no troops aboard.");
    return b;
  }

  // The march is priced from the destination, even if the party has yet to
  // form. Combining actions never discounts the extra order or caps the sum.
  function orderCost(s,a){
    if(["end","enable","note","rename"].includes(a.type))return 0;
    if(a.type!=="move"&&a.type!=="embark-move"&&!(a.type==="split"&&a.to!==undefined))return 1;
    const dest=world(s,a.to);
    return (a.type==="move"?0:1)+(dest?T.march(s,dest).cost:1);
  }
  function journey(s,a,w){
    const fantasy=s.game==="tow";
    check(neighbors(s,w.id).includes(a.to),fantasy?"Choose a neighbouring province linked by road.":"Choose a destination one route away.");
    const dest=world(s,a.to),march=T.march(s,dest),cost=orderCost(s,a);
    const action=a.type==="move"?"Marching":a.type==="split"?"Splitting and marching":
      fantasy?"Joining and marching":"Embarking and moving";
    check(s.ap>=cost,(march.reason?march.reason+" · ":"")+action+" to "+dest.name+" costs "+cost+" AP.");
    return (f,prefix="")=>{
      const trap=fantasy&&T.waiting(s,dest.id);
      delete f.ambush;
      f.world=dest.id;
      const route=prefix+f.name+(fantasy?" marched from ":" moved from ")+w.name+" to "+dest.name+
        (fantasy||prefix?" ("+cost+" AP"+(march.reason?" · "+march.reason:"")+")":"");
      if(trap&&trap.player!==f.player){
        delete trap.ambush;
        f.hull--;
        log(s,route+". Woodland ambush! Lost 1 cohesion. "+(f.hull?
          f.hull+"/"+f.max+" cohesion remaining.":retreat(s,f)+"."),{ambushResult:"hit"});
        return;
      }
      const warning=fantasy?". Enemy warbands block the road into the settlement.":". Hostile fleets bar landing.";
      log(s,route+(blocked(s,dest.id,s.turn)?warning:"."));
    };
  }
  function inheritLocks(target,source){
    if(source.fired)target.fired=true;
    if(source.raided)target.raided=true;
    if(source.boardedRound)target.boardedRound=Math.max(target.boardedRound||0,source.boardedRound);
  }
  function merge(s,f,target,w){
    check(f.attack===target.attack&&f.armor===target.armor,"Choose warbands with matching attack and armour.");
    check(f.max+target.max<=30,"The combined maximum cohesion cannot exceed 30.");
    check(!s.strikes?.some(x=>x.fleet===f.id),"Spend this warband’s siege bombardment before merging it.");
    check(!s.convoys?.some(c=>c.fleet===f.id),"Recall the supply train bound for this warband or wait for it to arrive.");
    return ()=>{
      target.hull+=f.hull;
      target.max+=f.max;
      inheritLocks(target,f);
      for(const u of s.units)if(u.fleet===f.id)u.fleet=target.id;
      s.fleets.splice(s.fleets.indexOf(f),1);
      log(s,f.name+" merged into "+target.name+" at "+w.name+". Combined cohesion "+target.hull+"/"+target.max+".");
    };
  }
  function detachmentId(s){
    // Never include the parent ID, location or order number in a contact.
    // An old sighting may still refer to a warband that has since merged.
    const used=new Set([...s.fleets,...s.units,...s.worlds,...s.players].map(r=>r.id));
    if(s.fog)for(const reports of s.sightings||[])for(const r of reports)used.add(r.kind==="fleet"?r.id:r.fleet);
    const base="band-"+Math.floor(Math.random()*Number.MAX_SAFE_INTEGER).toString(36);
    let id=base;
    for(let n=2;used.has(id);n++)id=base+"-"+n;
    return id;
  }
  function detachmentName(s,id){
    // An automatically named contact should not reveal its parent's name
    // or how many other warbands this commander has in the fog.
    const names=["Ash Spears","Red Banners","High Watch","Storm Guard","Black Briars","Iron Talons","Dawn Riders","Grey Wardens"];
    const start=parseInt(id.at(-1),36)%names.length;
    const used=new Set(s.fleets.filter(f=>f.player===s.turn).map(f=>f.name));
    return [...names.slice(start),...names.slice(0,start)].find(name=>!used.has(name));
  }
  function split(s,a,f,w,troops){
    check(f.hull>=2,"A warband needs at least 2 cohesion to split.");
    const count=s.fleets.filter(x=>x.player===s.turn).length;
    check(count<8,"A commander can field at most 8 warbands.");
    check(a.name===undefined||string(a.name,42),"Give the new warband a name of 1 to 42 characters.");
    check(s.units.filter(u=>u.fleet===f.id&&u.remaining>0&&!u.reserve&&!u.omitted).length>troops.length,
      "Leave at least one living regiment with the original warband.");
    const move=a.to===undefined?null:journey(s,a,w);
    return ()=>{
      const id=detachmentId(s);
      const child={id,player:f.player,world:w.id,name:a.name?.trim()??detachmentName(s,id),
        max:Math.floor(f.max/2),hull:Math.floor(f.hull/2),attack:f.attack,armor:f.armor};
      inheritLocks(child,f);
      f.hull-=child.hull;f.max-=child.max;
      s.fleets.push(child);
      for(const u of troops)u.fleet=child.id;
      const text=f.name+" formed "+child.name+" at "+w.name+" with "+troops.length+
        (troops.length===1?" regiment":" regiments")+" and "+child.hull+"/"+child.max+" cohesion.";
      if(move)move(child,text+" ");
      else log(s,text);
    };
  }

  // Run all legality checks before touching the board or rolling dice.
  // Button availability and order resolution use exactly the same checks.
  function order(s,a,preview){
    const fantasy=s.game==="tow";
    check(!s.winner,"This campaign has ended.");
    check(record(a),"Choose an order.");
    if(a.type==="enable"){
      check(!s.operations,"Campaign operations are already enabled.");
      return ()=>{
        // Existing games keep every wound, deployed unit and order. Starting
        // resources cover the activation round for every commander.
        for(const w of s.worlds){delete w.site;delete w.relic;delete w.bearer;}
        H.defaults(s);
        if(s.round>1)s.operations.since=s.round;
        L.initialize(s,true);
        H.initialize(s);
        validate(s);
        log(s,"Campaign operations enabled. Each commander starts with "+s.operations.start+" RP.");
      };
    }
    if(a.type==="end")return ()=>endTurn(s);
    check(s.ap>0,"No actions left. End your turn.");
    const p=player(s,s.turn);
    if(["strike","recover","pass-relic"].includes(a.type))return H.order(s,a);
    if(a.type==="dispatch"||a.type==="recall"){
      check(s.operations,"Enable campaign operations first.");
      return L.order(s,a);
    }
    if(a.type==="ground"||a.type==="board"){
      const raid=a.type==="board";
      const w=world(s,raid?fleet(s,a.fleet)?.world:a.world);
      if(!raid)check(w&&a.enemy!==s.turn&&player(s,a.enemy),fantasy?"Choose a province and an opposing commander.":"Choose a world and an opposing commander.");
      const b=raid?boardingParty(s,a):ground(s,a.world,a.enemy);
      check(b.own.length&&b.enemy.length,fantasy?"Both forces need troops in the settlement.":"Both forces need troops on the surface.");
      if(!preview||a.own!==undefined||a.other!==undefined)
        check(between(a.own,0,9999999)&&between(a.other,0,9999999),
          fantasy?(raid?"Enter both camp raid scores.":"Enter both settlement battle scores."):
            (raid?"Enter both boarding scores.":"Enter both ground scores."));
      const force=new Map([...b.own,...b.enemy].map(u=>[u.id,u]));
      const losses=new Map();
      check(a.losses===undefined||Array.isArray(a.losses),"Invalid casualty list.");
      for(const loss of a.losses||[]){
        const u=force.get(loss?.id);
        check(u&&!losses.has(u.id),fantasy?"Report each engaged regiment at most once.":"Report each engaged unit at most once.");
        check(between(loss.remaining,0,u.remaining),"Check survivors for "+u.name+".");
        check(loss.damage==null||record(loss.damage),"Invalid damage for "+u.name+".");
        losses.set(u.id,loss);
      }
      return ()=>engagement(s,a,w,b,losses);
    }
    if(a.type==="replace"){
      const u=s.units.find(x=>x.id===a.unit);
      check(u?.player===s.turn,fantasy?"Choose one of your own regiments.":"Choose one of your own units.");
      check(!s.operations||u.remaining,fantasy?"Send a supply train for reserves and destroyed regiments.":"Dispatch a convoy for reserves and destroyed units.");
      const id=u.world??fleet(s,u.fleet).world;
      check(u.remaining<u.max||u.damage,fantasy?"This regiment is already at full strength.":"This unit is already at full strength.");
      check(id===p.home||supplied(s,id,s.turn),fantasy?"Open a supply road or return home to replace losses.":"Open a supply route or return home to replace losses.");
      const cost=L.cost(s,u);
      if(s.operations)L.affordable(p,cost);
      return ()=>{
        const reinforcement=u.world!==null&&!u.remaining;
        u.remaining=u.max;u.damage=null;delete u.stragglers;
        const w=world(s,id);
        if(s.operations)p.rp-=cost;
        log(s,u.name+" restored to full strength at "+w.name+(cost?" for "+cost+" RP":"")+"."+
          (reinforcement?settle(s,w):""));
      };
    }
    const f=fleet(s,a.fleet);
    check(f?.player===s.turn,fantasy?"Choose a warband under your command.":"Choose a fleet under your command.");
    const w=world(s,f.world);
    if(a.type==="repair"){
      check(f.hull<f.max,fantasy?"This warband is already at full cohesion.":"This fleet is undamaged.");
      check(f.world===p.home||supplied(s,f.world,s.turn),fantasy?"Open a supply road or return home to rally.":"Open a supply route or return home to repair.");
      const cost=L.refit(s,f);
      if(s.operations)L.affordable(p,cost);
      return ()=>{
        f.hull=f.max;
        if(s.operations)p.rp-=cost;
        log(s,f.name+(fantasy?" rallied to full cohesion at ":" refitted at ")+w.name+(cost?" for "+cost+" RP":"")+".");
      };
    }
    check(f.hull>0,fantasy?"Rally this warband before giving orders.":"Repair this fleet before giving orders.");
    if(a.type==="raid-train")return L.raid(s,f);
    if(a.type==="ambush"){
      check(fantasy&&w.type==="garden","Ambushes require woodland.");
      check(!T.waiting(s,w.id),"An ambush is already waiting here.");
      check(T.canHide(s,f),"Control the field and attach at least one living regiment to lay an ambush.");
      return ()=>{
        f.ambush=true;
        log(s,f.name+" laid an ambush at "+w.name+" until the start of your next turn.");
      };
    }
    if(a.type==="move"){
      const move=journey(s,a,w);
      return ()=>move(f);
    }
    if(a.type==="space"){
      const op=fleet(s,a.enemy);
      check(op&&op.player!==s.turn&&op.world===w.id&&op.hull,fantasy?"Choose an enemy warband in the same province.":"Choose a hostile fleet in the same orbit.");
      const mods=space(s,a);
      check([a.die,a.other].every(d=>d==null||between(d,1,6)),"Enter a roll from 1 to 6, or roll automatically.");
      return ()=>duel(s,a,f,op,mods);
    }
    check(["land","embark","embark-move","transfer"].includes(a.type)||fantasy&&["split","merge"].includes(a.type),"Unknown campaign order.");
    if(a.type!=="split")check(!blocked(s,w.id,s.turn),fantasy?"Take control of the field before transferring troops.":"Win control of orbit before transferring troops.");
    const landing=a.type==="land",transfer=a.type==="transfer";
    const target=transfer||a.type==="merge"?fleet(s,a.target):f;
    if(transfer||a.type==="merge"){
      check(target?.player===s.turn&&target!==f&&target.hull&&target.world===w.id,
        fantasy?"Choose another active friendly warband here.":"Choose another operational friendly fleet here.");
      if(a.type==="merge")return merge(s,f,target,w);
    }
    check(Array.isArray(a.units)&&a.units.length,fantasy?"Choose at least one regiment to transfer.":"Choose at least one unit to transfer.");
    const selection=new Set(a.units);
    check(selection.size===a.units.length,fantasy?"Select each regiment at most once.":"Select each unit at most once.");
    const troops=s.units.filter(u=>selection.has(u.id));
    const attached=landing||transfer||a.type==="split";
    check(troops.length===selection.size&&troops.every(u=>u.player===s.turn&&u.remaining>0&&!u.omitted&&!u.reserve&&
      (attached?u.fleet===f.id:u.world===w.id)),fantasy?"Select regiments present at the departure point.":"Select your living units at the departure point.");
    if(a.type==="split")return split(s,a,f,w,troops);
    const move=a.type==="embark-move"?journey(s,a,w):null;
    return ()=>{
      for(const u of troops){
        u.world=landing?w.id:null;
        u.fleet=landing?null:target.id;
      }
      const names=troops.slice(0,3).map(u=>u.name).join(", ")+(troops.length>3?" and "+(troops.length-3)+" more":"");
      if(transfer){
        log(s,names+" transferred from "+f.name+" to "+target.name+" at "+w.name+".");
        return;
      }
      let text;
      if(fantasy)text=names+(landing?" left "+f.name+" to enter the settlement of ":" joined "+f.name+" at ")+w.name+".";
      else text=names+(landing?" landed from ":" embarked on ")+f.name+" at "+w.name+".";
      if(onGround(s,w.id).length)text+=settle(s,w);
      if(move)move(f,text+" ");
      else log(s,text);
    };
  }
  function error(s,a){
    try{order(s,a,true);return "";}
    catch(e){return e.message;}
  }
  function apply(s,a){
    check(s.viewer===undefined&&s.sight===undefined&&s.intel===undefined,"Orders require the full campaign.");
    const next=structuredClone(s);
    const perform=order(next,a,false);
    next.ap-=orderCost(next,a);
    perform();
    if(next.operations)H.prune(next);
    if(next.game==="tow")for(const f of next.fleets)if(f.ambush&&!T.canHide(next,f))delete f.ambush;
    return next;
  }
  return {create,validate,zoneProblem,neighbors,orbit,supplied,income,space,ground,board,captor,error,apply,orderCost,
    attrition,trains:L.trains};
})();
if(typeof module!=="undefined")module.exports=CampaignState;
