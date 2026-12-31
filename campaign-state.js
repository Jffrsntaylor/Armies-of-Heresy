"use strict";

// Original campaign rules. No DOM, catalogue lookups or edits to the builder.
// A unit's fleet and surface location are mutually exclusive. Its Battle Mode
// source is unique inside its own player's roster, not across opponents.
const CampaignState=(()=>{
  const types=["hive","forge","ocean","ice","desert","garden","volcanic","gas"];
  const beats={broadside:"screen",screen:"intercept",intercept:"broadside"};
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
    const start=player(s,p)?.home;
    return !!start&&reachable(s,start,w=>world(s,w).owner===p&&!blocked(s,w,p)).has(id);
  }
  function income(s,p){
    // Trade requires control, but remote holdings can score without a supply
    // line. They still need that line to replenish troops or repair ships.
    return s.worlds.reduce((n,w)=>w.owner===p&&!blocked(s,w.id,p)&&
      !s.units.some(u=>u.world===w.id&&u.player!==p&&u.remaining>0)?n+w.value:n,0);
  }
  function log(s,text){
    s.log.push({round:s.round,player:s.turn,text});
  }
  function create(config){
    const s=structuredClone(config);
    check(Array.isArray(s.players)&&s.players.length,"Choose your players.");
    for(const p of s.players)p.score=0;
    Object.assign(s,{round:1,turn:s.players[0].id,ap:s.actions,log:[],winner:null});
    validate(s);
    log(s,s.name+" begins. "+s.players[0].name+" has the initiative.");
    return s;
  }

  // Roster choices, wound limits and catalogue IDs are checked by the caller
  // against the local catalogue. Check the strategic board and its references
  // here before accepting an imported archive.
  function validate(s){
    check(record(s)&&string(s.name)&&["fifth","hh","tow"].includes(s.game),"Unknown campaign or game.");
    check(between(s.seed,-2147483648,4294967295)&&["red","gold","blue","white"].includes(s.star),
      "Choose a star and a valid system seed.");
    check(between(s.actions,1,20)&&between(s.bonus,0,10)&&between(s.roundLimit,1,100)&&
      between(s.target,0,99999)&&typeof s.attrition==="boolean","Check campaign limits and attrition.");
    function ids(rows,min,max,kind){
      check(Array.isArray(rows)&&between(rows.length,min,max),"Choose "+min+" to "+max+" "+kind+".");
      const used=new Set();
      for(const r of rows){
        check(record(r)&&string(r.id,2048)&&/^[a-zA-Z0-9_-]+$/.test(r.id)&&
          !["draw","contested","__proto__","prototype","constructor"].includes(r.id)&&
          !used.has(r.id),"Invalid or repeated ID in "+kind+".");
        check(string(r.name,kind==="units"?256:160),"Please name all "+kind+".");
        used.add(r.id);
      }
      return used;
    }
    const players=ids(s.players,2,4,"players"),worlds=ids(s.worlds,3,12,"worlds");
    ids(s.fleets,players.size,8*players.size,"fleets");
    ids(s.units,players.size,3000*players.size,"units");
    check(between(s.round,1,s.roundLimit)&&players.has(s.turn)&&between(s.ap,0,s.actions)&&
      (s.winner===null||s.winner==="draw"||players.has(s.winner)),"Invalid campaign turn.");
    for(const p of s.players){
      check(typeof p.color==="string"&&/^#[\da-f]{6}$/i.test(p.color)&&worlds.has(p.home)&&between(p.score,0,24000),
        "Check the colour, home and score for "+p.name+".");
      check(between(s.fleets.filter(f=>f.player===p.id).length,1,8),"Choose 1 to 8 fleets for "+p.name+".");
      const troops=s.units.filter(u=>u.player===p.id);
      check(between(troops.length,1,3000),"Assign at least one unit and at most 3,000 to "+p.name+".");
      check(new Set(troops.map(u=>u.source)).size===troops.length,"Repeated unit in "+p.name+".");
    }
    for(const w of s.worlds){
      check(types.includes(w.type)&&between(w.value,0,20)&&between(w.defence,0,10)&&
        (w.owner===null||players.has(w.owner)),"Check the type, owner, value and defence of "+w.name+".");
      check([w.x,w.y,w.z].every(n=>Number.isFinite(n)&&Math.abs(n)<=2),"Invalid position for "+w.name+".");
    }
    const pairs=new Set();
    check(Array.isArray(s.links)&&s.links.length<=66,"Invalid route list.");
    for(const pair of s.links){
      check(Array.isArray(pair)&&pair.length===2&&pair.every(id=>worlds.has(id))&&pair[0]!==pair[1],
        "Routes must link two different worlds.");
      const key=pair.slice().sort().join(":");
      check(!pairs.has(key),"Remove duplicate routes.");
      pairs.add(key);
    }
    check(reachable(s,s.worlds[0].id).size===worlds.size,"Connect every world to the route network.");
    for(const f of s.fleets){
      check(players.has(f.player)&&worlds.has(f.world)&&between(f.max,1,30)&&between(f.hull,0,f.max)&&
        between(f.attack,0,10)&&between(f.armor,0,10),"Check the owner, location and ratings of "+f.name+".");
      check(f.hull||f.world===player(s,f.player).home,"Disabled fleets must be in home reserve.");
    }
    for(const u of s.units){
      check(players.has(u.player)&&string(u.source,2048)&&Number.isFinite(u.points)&&
        between(u.max,1,100000)&&between(u.remaining,0,u.max)&&
        (u.damage===null||record(u.damage)),"Check unit strength for "+u.name+".");
      check(u.world===null?fleet(s,u.fleet)?.player===u.player:u.fleet===null&&worlds.has(u.world),
        u.name+" must be on one world or aboard a friendly fleet.");
      check(between(u.battles??0,0,s.round*s.players.length*s.actions)&&between(u.wins??0,0,u.battles??0),
        "Invalid service record for "+u.name+".");
    }
    check(Array.isArray(s.log)&&s.log.every(e=>record(e)&&players.has(e.player)&&
      between(e.round,1,s.round)&&string(e.text,4096)),"Invalid campaign history.");
    return true;
  }

  function space(s,a){
    const f=fleet(s,a.fleet),op=fleet(s,a.enemy);
    check(f&&op&&f.player!==op.player,"Choose two opposing fleets.");
    check([a.tactic,a.counter].every(t=>typeof t==="string"&&Object.hasOwn(beats,t)),"Select a tactic for each fleet.");
    const rating=(ship,stance)=>stance==="broadside"?2*ship.attack:
      stance==="screen"?2*ship.armor:ship.attack+ship.armor;
    return {own:rating(f,a.tactic)+(beats[a.tactic]===a.counter?2:0),
      enemy:rating(op,a.counter)+(beats[a.counter]===a.tactic?2:0)};
  }
  function ground(s,id,enemy){
    const troops=onGround(s,id),control=orbit(s,id),owner=world(s,id)?.owner;
    const bonus=p=>(control===p?s.bonus:0)+(owner===p?world(s,id).defence:0);
    return {own:troops.filter(u=>u.player===s.turn),enemy:troops.filter(u=>u.player===enemy),
      ownBonus:bonus(s.turn),enemyBonus:bonus(enemy)};
  }
  function endTurn(s){
    const index=s.players.findIndex(p=>p.id===s.turn);
    const first=index===s.players.length-1;
    if(first){
      const ledger=s.players.map(p=>{
        const vp=income(s,p.id);
        p.score+=vp;
        return p.name+" +"+vp+" ("+p.score+" VP)";
      });
      log(s,"Round "+s.round+" scored. "+ledger.join(" · ")+".");
      const high=Math.max(...s.players.map(p=>p.score));
      if(s.round===s.roundLimit||s.target>0&&high>=s.target){
        const leaders=s.players.filter(p=>p.score===high);
        s.winner=leaders.length>1?"draw":leaders[0].id;
        s.ap=0;
        log(s,leaders.length>1?"Campaign drawn at "+high+" VP.":leaders[0].name+" wins with "+high+" VP.");
        return;
      }
      s.round++;
    }
    const next=s.players[first?0:index+1];
    s.turn=next.id;
    s.ap=s.actions;
    log(s,next.name+" takes command.");
  }
  function retreat(s,f){
    if(f.hull===0){
      f.world=player(s,f.player).home;
      return f.name+" disabled, in reserve at "+world(s,f.world).name;
    }
    // Withdraw one lane. Prefer open friendly territory, even if the only
    // escape from a home-system siege is an unclaimed neighbour.
    const rank=id=>(blocked(s,id,f.player)?0:4)+(world(s,id).owner===f.player?2:0)+
      (world(s,id).owner===null?1:0);
    f.world=neighbors(s,f.world).sort((a,b)=>rank(b)-rank(a))[0];
    return f.name+" retreats to "+world(s,f.world).name+" with "+f.hull+"/"+f.max+" hull";
  }
  function duel(s,a,f,op,mods){
    const die=()=>1+Math.floor(Math.random()*6);
    const roll=a.die??die(),reply=a.other??die();
    const x=mods.own+roll,y=mods.enemy+reply;
    const text="Orbit of "+world(s,f.world).name+". "+f.name+" ("+a.tactic+") "+roll+" + "+mods.own+
      " = "+x+" vs "+op.name+" ("+a.counter+") "+reply+" + "+mods.enemy+" = "+y+". ";
    if(x===y){
      f.hull--;op.hull--;
      const consequences=[f,op].filter(h=>!h.hull).map(h=>retreat(s,h));
      log(s,text+"Draw. Both lose 1 hull."+consequences.map(c=>" "+c+".").join(""));
    }else{
      const winner=x>y?f:op,loser=x>y?op:f;
      const damage=Math.min(loser.hull,Math.abs(x-y)>=3?2:1);
      loser.hull-=damage;
      log(s,text+winner.name+" wins. "+loser.name+" loses "+damage+" hull. "+retreat(s,loser)+".");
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
  function engagement(s,a,w,b,losses){
    const x=a.own+b.ownBonus,y=a.other+b.enemyBonus;
    const strength=u=>losses.get(u.id)?.remaining??u.remaining;
    const alive=list=>list.some(u=>strength(u)>0);
    const left=alive(b.own),right=alive(b.enemy);
    const victor=!left&&!right?null:!left?a.enemy:!right?s.turn:x===y?null:x>y?s.turn:a.enemy;
    const text=["Battle for "+w.name+". "+player(s,s.turn).name+" "+a.own+" + "+b.ownBonus+
      " = "+x+" vs "+player(s,a.enemy).name+" "+a.other+" + "+b.enemyBonus+" = "+y+".",
      victor?player(s,victor).name+" wins.":left?"Draw. Both forces hold.":"Both forces were wiped out."];
    for(const group of [b.own,b.enemy]){
      const p=group[0].player;
      const ship=(!left&&!right||victor&&victor!==p)?rescue(s,w.id,p):null;
      let casualties=0,evacuated=0;
      for(const u of group){
        const loss=losses.get(u.id);
        if(loss){
          casualties+=u.remaining-loss.remaining;
          if(s.attrition){
            if(loss.damage!==undefined)u.damage=structuredClone(loss.damage);
            else if(loss.remaining!==u.remaining)u.damage=null;
            u.remaining=loss.remaining;
          }
        }
        if(!u.remaining){
          u.world=player(s,p).home;
        }else if(ship){
          u.fleet=ship.id;u.world=null;evacuated++;
        }
      }
      if(casualties)text.push(player(s,p).name+" lost "+casualties+" model"+(casualties===1?"":"s")+
        (s.attrition?".":" (restored)."));
      if(evacuated)text.push(evacuated+" unit"+(evacuated===1?"":"s")+" evacuated to "+ship.name+".");
    }
    log(s,text.join(" ")+settle(s,w));
  }

  // Run all legality checks before touching the board or rolling dice.
  // Button availability and order resolution use exactly the same checks.
  function order(s,a,preview){
    check(!s.winner,"This campaign has ended.");
    check(record(a),"Choose an order.");
    if(a.type==="end")return ()=>endTurn(s);
    check(s.ap>0,"No actions left. End your turn.");
    const p=player(s,s.turn);
    if(a.type==="ground"){
      const w=world(s,a.world);
      check(w&&a.enemy!==s.turn&&player(s,a.enemy),"Choose a world and an opposing commander.");
      const b=ground(s,a.world,a.enemy);
      check(b.own.length&&b.enemy.length,"Both forces need troops on the surface.");
      if(!preview||a.own!==undefined||a.other!==undefined)
        check(between(a.own,0,9999999)&&between(a.other,0,9999999),"Enter both ground scores.");
      const force=new Map([...b.own,...b.enemy].map(u=>[u.id,u]));
      const losses=new Map();
      check(a.losses===undefined||Array.isArray(a.losses),"Invalid casualty list.");
      for(const loss of a.losses||[]){
        const u=force.get(loss?.id);
        check(u&&!losses.has(u.id),"Report each engaged unit at most once.");
        check(between(loss.remaining,0,u.remaining),"Check survivors for "+u.name+".");
        check(loss.damage==null||record(loss.damage),"Invalid damage for "+u.name+".");
        losses.set(u.id,loss);
      }
      return ()=>engagement(s,a,w,b,losses);
    }
    if(a.type==="replace"){
      const u=s.units.find(x=>x.id===a.unit);
      check(u?.player===s.turn,"Choose one of your own units.");
      const id=u.world??fleet(s,u.fleet).world;
      check(u.remaining<u.max||u.damage,"This unit is already at full strength.");
      check(id===p.home||supplied(s,id,s.turn),"Open a supply route or return home to replace losses.");
      return ()=>{
        const reinforcement=u.world!==null&&!u.remaining;
        u.remaining=u.max;u.damage=null;
        const w=world(s,id);
        log(s,u.name+" restored to full strength at "+w.name+"."+(reinforcement?settle(s,w):""));
      };
    }
    const f=fleet(s,a.fleet);
    check(f?.player===s.turn,"Choose a fleet under your command.");
    const w=world(s,f.world);
    if(a.type==="repair"){
      check(f.hull<f.max,"This fleet is undamaged.");
      check(f.world===p.home||supplied(s,f.world,s.turn),"Open a supply route or return home to repair.");
      return ()=>{
        f.hull=f.max;
        log(s,f.name+" refitted at "+w.name+".");
      };
    }
    check(f.hull>0,"Repair this fleet before giving orders.");
    if(a.type==="move"){
      check(neighbors(s,w.id).includes(a.to),"Choose a destination one route away.");
      return ()=>{
        f.world=a.to;
        log(s,f.name+" moved from "+w.name+" to "+world(s,a.to).name+
          (blocked(s,a.to,s.turn)?". Hostile fleets bar landing.":"."));
      };
    }
    if(a.type==="space"){
      const op=fleet(s,a.enemy);
      check(op&&op.player!==s.turn&&op.world===w.id&&op.hull,"Choose a hostile fleet in the same orbit.");
      const mods=space(s,a);
      check([a.die,a.other].every(d=>d==null||between(d,1,6)),"Enter a roll from 1 to 6, or roll automatically.");
      return ()=>duel(s,a,f,op,mods);
    }
    check(a.type==="land"||a.type==="embark","Unknown campaign order.");
    check(!blocked(s,w.id,s.turn),"Win control of orbit before transferring troops.");
    const landing=a.type==="land";
    check(Array.isArray(a.units)&&a.units.length,"Choose at least one unit to transfer.");
    const selection=new Set(a.units);
    check(selection.size===a.units.length,"Select each unit at most once.");
    const troops=s.units.filter(u=>selection.has(u.id));
    check(troops.length===selection.size&&troops.every(u=>u.player===s.turn&&u.remaining>0&&
      (landing?u.fleet===f.id:u.world===w.id)),"Select your living units at the departure point.");
    return ()=>{
      for(const u of troops){
        u.world=landing?w.id:null;
        u.fleet=landing?null:f.id;
      }
      const names=troops.slice(0,3).map(u=>u.name).join(", ")+(troops.length>3?" and "+(troops.length-3)+" more":"");
      let text=names+(landing?" landed from ":" embarked on ")+f.name+" at "+w.name+".";
      if(onGround(s,w.id).length)text+=settle(s,w);
      log(s,text);
    };
  }
  function error(s,a){
    try{order(s,a,true);return "";}
    catch(e){return e.message;}
  }
  function apply(s,a){
    const next=structuredClone(s);
    const perform=order(next,a,false);
    if(a.type!=="end")next.ap--;
    perform();
    return next;
  }
  return {create,validate,neighbors,orbit,supplied,income,space,ground,error,apply};
})();
if(typeof module!=="undefined")module.exports=CampaignState;
