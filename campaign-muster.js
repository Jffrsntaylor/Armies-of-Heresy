"use strict";

// Only the army picked for this seat crosses the lobby boundary. Use the
// same catalogue migration and battlefield cards as the local campaign.
const CampaignMuster=(()=>{
  const D=typeof module==="undefined"?CampaignData:require("./campaign-data.js");
  const S=typeof module==="undefined"?CampaignState:require("./campaign-state.js");
  const A=typeof module==="undefined"?Army:require("./engine.js");
  const B=typeof module==="undefined"?BattleUnits:require("./battle-units.js");
  const sides={fifth:["Imperium","Chaos","Xenos"],hh:["Loyalist","Traitor"],tow:["Order","Destruction","Neutral"]};
  const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
  const text=(v,n)=>typeof v==="string"&&!!v.trim()&&v.length<=n;
  const key=v=>text(v,128)&&/^[a-zA-Z0-9_-]+$/.test(v)&&!["__proto__","constructor","prototype"].includes(v);
  const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
  class MusterError extends Error{}
  function check(ok,message){
    if(!ok)throw new MusterError(message);
  }
  // A malformed file must never echo its contents into the room or a dialog.
  function safe(fn){
    try{return fn();}
    catch(error){
      if(error instanceof MusterError)throw error;
      throw new MusterError("The army does not match this catalogue. Open it in the builder and check its choices.");
    }
  }
  function read(db,game,raw){
    check(object(raw)&&typeof game==="string"&&Object.hasOwn(sides,game)&&raw.game===game,
      "Choose an army from the same game as the campaign.");
    check(sides[game].includes(raw.side),"Choose a recognised allegiance for this game.");
    check(key(raw.key)&&text(raw.name,200)&&integer(raw.limit,1,999999),"Check the roster identity, name and points limit.");
    check(Array.isArray(raw.forces)&&integer(raw.forces.length,1,2)&&new Set(raw.forces).size===raw.forces.length,
      "Choose an army and, optionally, one different allied army.");
    check(Array.isArray(raw.units)&&integer(raw.units.length,1,1000),"Choose an army containing 1 to 1,000 purchases.");
    for(const u of raw.units){
      check(object(u)&&key(u.key)&&object(u.choices)&&(u.squadNames===undefined||object(u.squadNames))&&
        (u.loadoutVersion===undefined||[1,2,3].includes(u.loadoutVersion)),game==="tow"?"Check regiment identities and equipment choices.":"Check unit identities and equipment choices.");
      check(u.extras===undefined||Array.isArray(u.extras)&&u.extras.every(e=>object(e)&&text(e.name,100)&&
        integer(e.qty,1,999)&&integer(e.cost,-99999,99999)),"Check custom item names, quantities and points.");
      // Check the actual submitted numbers before migrating legacy choices.
      // The builder normally clamps out-of-range quantities during migration.
      for(const [path,n] of Object.entries(u.choices)){
        check(A.validPath(db,u,path),"Check the selected equipment against this catalogue.");
        const prefix=path.slice(0,path.lastIndexOf("/"));
        const parent=db.nodes[A.nodeId(prefix)||u.id];
        const choice=A.options(db,parent,prefix,u.choices).find(c=>c.path===path);
        check(choice&&integer(n,0,A.high(choice.n)),"Check the quantities of the selected equipment.");
      }
    }
    // This projects onto known fields, validates paths, strips inscriptions,
    // book data and codex notes, and upgrades earlier equipment layouts.
    const roster=D.cleanRoster(db,game,raw);
    const cards=B.build(db,roster).filter(e=>e.max>0);
    check(integer(cards.length,1,3000),game==="tow"?"Choose an army with 1 to 3,000 deployable regiments.":"Choose an army with 1 to 3,000 deployable units.");
    check(new Set(cards.map(e=>e.id)).size===cards.length&&cards.every(e=>text(e.id,2048)&&text(e.label,256)&&
      integer(e.max,1,100000)&&Number.isFinite(e.report.cost)),game==="tow"?"The selected regiments cannot be deployed.":"The selected units cannot be deployed.");
    return {roster,cards};
  }
  const prepare=(db,game,raw)=>safe(()=>read(db,game,raw).roster);
  function file(db,game,json){
    check(object(json)&&json.format==="armies/v1","Choose an .army.json file saved from the builder’s Export menu.");
    return prepare(db,game,json);
  }
  function describe(db,game,raw,includeCards=false){
    return safe(()=>{
      const {roster,cards}=read(db,game,raw);
      const info={points:cards.reduce((n,c)=>n+c.report.cost,0),units:cards.length,
        factions:roster.forces.map(id=>db.factions.find(f=>f.id===id).name).join(" + ")};
      if(includeCards)info.cards=cards.map(c=>({name:c.label,points:c.report.cost,max:c.max}));
      return info;
    });
  }

  // The lobby's deployment has the same units as the game, including any
  // reserves. An omitted purchase only appears on the host's draft.
  const troops=(s,p)=>s.units.filter(u=>u.player===p.id&&!u.omitted);
  const fleets=(s,p)=>s.fleets.filter(f=>f.player===p.id);
  function allowed(s,i){
    const p=s.players[i];
    if(!p)return [];
    if(p.deployWorlds===undefined)return s.worlds.slice();
    return Array.isArray(p.deployWorlds)?s.worlds.filter(w=>p.deployWorlds.includes(w.id)):[];
  }
  function preferred(s,i){
    const p=s.players[i],zone=allowed(s,i);
    const capital=s.mode==="defence"&&s.defender===p.id?s.capital:null;
    return (zone.find(w=>w.id===capital)||zone.find(w=>w.id===p.home)||zone[0]).id;
  }
  // Normalise after editing the host's draft, including when resizing the
  // system removes worlds or a new defender has inherited a restricted zone.
  function restrict(s,i){
    const p=s.players[i];
    if(p.deployWorlds!==undefined){
      const ids=new Set(allowed(s,i).map(w=>w.id));
      if(!ids.size)ids.add(p.home);
      if(s.mode==="defence"&&s.defender===p.id)ids.add(s.capital);
      p.deployWorlds=s.worlds.filter(w=>ids.has(w.id)).map(w=>w.id);
    }
    const zone=new Set(allowed(s,i).map(w=>w.id)),fallback=preferred(s,i);
    for(const f of fleets(s,p))if(!zone.has(f.world))f.world=fallback;
    for(const u of s.units)if(u.player===p.id&&!u.reserve&&!u.fleet&&!zone.has(u.world))D.place(u,fallback);
  }
  const points=(s,i)=>troops(s,s.players[i]).reduce((sum,u)=>sum+u.points,0);
  const limitProblem=s=>s.pointsLimit===undefined||integer(s.pointsLimit,0,999999)?"":"Set the points limit from 0 to 999,999.";
  function budget(s,i){
    if(!s.pointsLimit)return "";
    const over=points(s,i)-s.pointsLimit;
    return over>0?"Over the "+s.pointsLimit+" point limit by "+over+". Choose a smaller army.":"";
  }
  function problem(s,i){
    if(!integer(i,0,s.players.length-1))return "Choose an army first.";
    const p=s.players[i];
    const reason=limitProblem(s)||budget(s,i)||S.zoneProblem(s,p);
    if(reason)return reason;
    const active=troops(s,p).filter(u=>!u.reserve&&u.remaining>0);
    if(!active.length)return s.game==="tow"?"Deploy at least one regiment on the map.":"Deploy at least one unit on the map.";
    if(s.mode==="defence"&&s.defender===p.id){
      if(!s.worlds.some(w=>w.id===s.capital&&w.owner===p.id))return "Give the defender control of the capital.";
      if(!active.some(u=>u.world===s.capital))return s.game==="tow"?"Garrison the capital with a defending regiment.":"Deploy a defending unit on the surface of the capital.";
    }else if(s.mode==="defence"||s.mode==="boarding"){
      const ships=fleets(s,p).filter(f=>f.hull>0);
      if(!active.some(u=>ships.some(f=>f.id===u.fleet))){
        if(s.game==="tow")return s.mode==="boarding"?"Assign a raiding regiment to a warband.":"Assign an invasion regiment to a warband.";
        return s.mode==="boarding"?"Embark a boarding party aboard a fleet.":"Embark an invasion force aboard a fleet.";
      }
    }
    return "";
  }
  const place=u=>u.reserve?"reserve":u.fleet?"fleet/"+u.fleet:"world/"+u.world;
  function deployment(s,i){
    const p=s.players[i];
    check(integer(i,0,s.players.length-1),"Choose an army first.");
    return {fleets:Object.fromEntries(fleets(s,p).map(f=>[f.id,f.world])),
      units:Object.fromEntries(troops(s,p).map(u=>[u.id,place(u)]))};
  }
  function complete(map,rows){
    return object(map)&&Object.keys(map).length===rows.length&&rows.every(r=>Object.hasOwn(map,r.id));
  }
  function deploy(s,p,plan){
    const ships=fleets(s,p),army=troops(s,p),fantasy=s.game==="tow";
    check(object(plan)&&Object.keys(plan).length===2&&Object.hasOwn(plan,"fleets")&&Object.hasOwn(plan,"units")&&
      complete(plan.fleets,ships)&&complete(plan.units,army),fantasy?"Choose locations for all your warbands and regiments.":"Choose locations for all your fleets and units.");
    const worlds=new Set(s.worlds.map(w=>w.id));
    for(const f of ships){
      const world=plan.fleets[f.id];
      check(worlds.has(world),fantasy?"Choose a province for each warband.":"Choose a planet for each fleet.");
      f.world=world;
    }
    const bearers=new Set((s.relics||[]).map(r=>r.unit));
    for(const u of army){
      const to=plan.units[u.id];
      if(to==="reserve"){
        check(s.operations,"Enable campaign operations to use reserves.");
        check(!bearers.has(u.id),"Keep the bearer of a relic deployed on the map.");
        u.reserve=true;u.remaining=0;D.place(u,p.home);
      }else{
        check(typeof to==="string",fantasy?"Choose a location for each regiment.":"Choose a location for each unit.");
        if(to.startsWith("world/")&&worlds.has(to.slice(6)))D.place(u,to.slice(6));
        else if(ships.some(f=>to==="fleet/"+f.id))D.place(u,null,to.slice(6));
        else throw new MusterError(fantasy?"Assign each regiment to a settlement or one of your warbands.":"Choose a planet or one of your own fleets for each unit.");
        if(u.reserve){delete u.reserve;u.remaining=u.max;}
      }
    }
  }
  const signature=entry=>JSON.stringify([entry.fid,entry.report.root.name]);
  // Retain original slots when possible. For smaller forces, prioritise the
  // mission, relic bearers and a reserve before repeated garrison positions.
  function positions(s,p,old,n,carriers){
    const active=old.filter(u=>u.remaining>0);
    const ship=u=>u.fleet&&s.fleets.some(f=>f.id===u.fleet&&f.hull);
    const required=s.mode==="boarding"?active.filter(ship):
      s.mode!=="defence"?active:p.id===s.defender?active.filter(u=>u.world===s.capital):active.filter(ship);
    // While deploying, a player can temporarily have no crew or garrison.
    const priority=required.length?required:active.length?active:old;
    const counts=new Map();
    for(const u of priority)counts.set(place(u),(counts.get(place(u))||0)+1);
    const primary=priority.reduce((best,u)=>counts.get(place(u))>counts.get(place(best))?u:best);
    if(n>=old.length)return {slots:old,primary};
    const chosen=new Set();
    const bearer=u=>carriers.has(u.id);
    const first=priority.find(u=>place(u)===place(primary)&&bearer(u))||primary;
    chosen.add(first);
    const locations=new Set([place(first)]);
    function add(u){
      if(chosen.size<n){chosen.add(u);locations.add(place(u));}
    }
    for(const u of active)if(bearer(u))add(u);
    for(const u of old)if(u.reserve&&!locations.has(place(u)))add(u);
    for(const u of active)if(!locations.has(place(u)))add(u);
    for(const u of old)add(u);
    return {slots:old.filter(u=>chosen.has(u)),primary};
  }
  function substitute(db,s,p,submission){
    const {roster,cards}=read(db,s.game,submission);
    const old=s.units.filter(u=>u.player===p.id);
    const oldIds=new Set(old.map(u=>u.id));
    const relics=(s.relics||[]).filter(r=>oldIds.has(r.unit));
    const {slots,primary}=positions(s,p,old,cards.length,new Set(relics.map(r=>r.unit)));
    const patterns=new Map(B.build(db,p.roster).map(e=>[e.id,signature(e)]));
    const buckets=new Map();
    for(const slot of slots){
      const type=patterns.get(slot.source);
      if(!buckets.has(type))buckets.set(type,[]);
      buckets.get(type).push(slot);
    }
    // Match equivalent units before filling vacancies. This keeps e.g. a
    // Conscript squad's relic with Conscripts when the roster is reordered.
    const assignments=cards.map(c=>buckets.get(signature(c))?.shift());
    const matched=new Set(assignments);
    const free=slots.filter(u=>!matched.has(u));
    const occupied=new Set(s.units.filter(u=>u.player!==p.id).map(u=>u.id));
    const replacements=new Map();
    const units=cards.map((card,i)=>{
      const slot=assignments[i]||free.shift();
      const location=slot||primary;
      let id=slot?.id||p.id+"u"+i;
      if(!slot)while(oldIds.has(id)||occupied.has(id))id+="_";
      occupied.add(id);
      const reserve=!!location.reserve;
      const copy={id,player:p.id,source:card.id,name:card.label,points:card.report.cost,
        max:card.max,remaining:reserve?0:card.max,damage:null,world:location.world,fleet:location.fleet};
      if(reserve)copy.reserve=true;
      if(slot)replacements.set(slot.id,copy);
      return copy;
    });
    const held=new Set();
    for(const relic of relics){
      const bearer=replacements.get(relic.unit);
      if(bearer?.remaining){relic.unit=bearer.id;held.add(bearer.id);}
      else relic.unit=null;
    }
    for(const relic of relics.filter(r=>!r.unit)){
      const next=units.find(u=>u.remaining&&!held.has(u.id));
      if(next){relic.unit=next.id;held.add(next.id);}
      else relic.world=s.worlds.find(w=>"r-"+w.id===relic.id).id;
    }
    if(p.name===p.roster.name.trim().slice(0,160))p.name=roster.name.trim().slice(0,160);
    p.roster=roster;
    p.omitted=[];
    const start=s.units.findIndex(u=>u.player===p.id);
    s.units=s.units.filter(u=>u.player!==p.id);
    s.units.splice(start,0,...units);
  }
  // Briefings and renamed units can add entries to the journal before play.
  // Check actual turn state instead of treating journal length as progress.
  function fresh(s){
    return !!s&&!s.winner&&!s.encounter&&s.round===1&&!!s.players?.[0]&&s.turn===s.players[0].id&&s.ap===s.actions&&
      !s.convoys?.length&&!s.strikes?.length&&s.players.every(p=>!p.score)&&
      s.fleets.every(f=>!f.boardedRound&&!f.fired&&!f.ambush&&!f.raided&&f.hull===f.max)&&
      s.units.every(u=>!u.battles&&!u.wins&&!u.damage&&(u.reserve||u.remaining===u.max));
  }
  function validateDeployment(s){
    S.validate(s);
    for(const p of s.players){
      const error=S.zoneProblem(s,p);
      check(!error,error);
    }
    return s;
  }
  // The shared lobby base must be identical for any starting positions of
  // the same armies. Even the Vesper briefing names a reserve in the log.
  function mask(state){
    S.validate(state);
    check(fresh(state),"Only a new campaign can enter deployment.");
    const s=structuredClone(state);
    s.log=[];
    for(const [i,p] of s.players.entries()){
      const ships=fleets(s,p),world=preferred(s,i);
      for(const f of ships)f.world=world;
      for(const u of s.units)if(u.player===p.id){
        delete u.reserve;
        u.remaining=u.max;u.damage=null;
        D.place(u,null,ships[0].id);
      }
    }
    return validateDeployment(s);
  }
  function restore(masked,plans){
    S.validate(masked);
    check(fresh(masked),"Deployment closes when play begins.");
    check(Array.isArray(plans)&&plans.length===masked.players.length,"Check the starting deployments.");
    const s=structuredClone(masked);
    for(const [i,plan] of plans.entries())if(plan!==null)deploy(s,s.players[i],plan);
    return validateDeployment(s);
  }
  function apply(db,base,selections){
    return safe(()=>{
      const invalid=limitProblem(base);
      check(!invalid,invalid);
      S.validate(base);
      check(Array.isArray(selections)&&selections.length<=base.players.length,"Check the submitted player seats.");
      const s=structuredClone(base);
      for(const [index,submission] of selections.entries()){
        if(submission===null)continue;
        check(fresh(base),"Army changes close once play begins.");
        check(object(submission)&&Object.keys(submission).every(k=>["keep","roster","deployment","ready"].includes(k))&&
          Object.hasOwn(submission,"keep")!==Object.hasOwn(submission,"roster")&&
          (!Object.hasOwn(submission,"keep")||submission.keep===true)&&
          (!Object.hasOwn(submission,"ready")||typeof submission.ready==="boolean"),
          "Confirm the offered army or choose another list.");
        const p=s.players[index];
        if(Object.hasOwn(submission,"roster")){
          substitute(db,s,p,submission.roster);
          const cost=budget(s,index);
          check(!cost,cost);
        }
        if(Object.hasOwn(submission,"deployment"))deploy(s,p,submission.deployment);
        if(submission.ready){
          const reason=problem(s,index);
          check(!reason,reason);
        }
      }
      return validateDeployment(s);
    });
  }
  return {prepare,file,describe,fresh,allowed,restrict,points,problem,deployment,mask,restore,apply};
})();
if(typeof module!=="undefined")module.exports=CampaignMuster;
