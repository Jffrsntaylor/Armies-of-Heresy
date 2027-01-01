"use strict";

// The referee owns the whole board. A projected board may be used to
// preview an order, but only the referee can resolve one.
const CampaignFog=(()=>{
  const S=typeof module==="undefined"?CampaignState:require("./campaign-state.js");
  const L=typeof module==="undefined"?CampaignLogistics:require("./campaign-logistics.js");
  const T=typeof module==="undefined"?CampaignTerrain:require("./campaign-terrain.js");
  const object=x=>x&&typeof x==="object"&&!Array.isArray(x);
  const text=(x,n)=>typeof x==="string"&&x.trim()&&x.length<=n;
  const fields=(item,names)=>Object.fromEntries(names.split(" ").filter(k=>Object.hasOwn(item,k)).map(k=>[k,item[k]]));
  const owner=(s,id)=>s.players.find(p=>p.id===id);
  const ship=(s,id)=>s.fleets.find(f=>f.id===id);
  const where=(s,id)=>s.worlds.find(w=>w.id===id);
  const troops=(s,id)=>s.units.filter(u=>u.player===id);
  const ships=(s,id)=>s.fleets.filter(f=>f.player===id);
  const living=u=>u.remaining>0&&!u.reserve&&!u.omitted;
  const unique=list=>Array.isArray(list)&&new Set(list).size===list.length;
  function check(ok,message="Invalid campaign view."){
    if(!ok)throw Error(message);
  }
  function full(s){
    check(s?.fog===true&&s.viewer===undefined&&s.sight===undefined&&s.intel===undefined&&s.lastSeen===undefined,"Use the referee’s full campaign.");
    S.validate(s);
  }
  // The referee has no rulebooks or model profiles. The client also checks
  // damage against the exact wound and equipment tracks of each purchase.
  function validDamage(row,max){
    if(row===null)return true;
    return object(row)&&Object.keys(row).every(k=>k==="damage"||k==="status")&&
      object(row.damage)&&Object.entries(row.damage).every(([k,n])=>String(+k)===k&&Number.isInteger(+k)&&
        +k>=0&&+k<max&&Number.isSafeInteger(n)&&n>0)&&Array.isArray(row.status)&&
      row.status.every(x=>x==="Immobilised"||x==="Weapon destroyed"||text(x,1024)&&x.startsWith("Disabled · "));
  }
  function visible(s,id){
    if(!owner(s,id))return [];
    const seen=new Set(ships(s,id).filter(f=>f.hull).map(f=>f.world));
    for(const u of s.units)if(u.player===id&&u.world&&living(u))seen.add(u.world);
    return s.worlds.filter(w=>seen.has(w.id)).map(w=>w.id);
  }
  // Both the order picker and the referee derive range without consulting
  // the target's occupants. A disabled ship or a garrison cannot launch.
  function probeTargets(s,fleet){
    if(!s?.fog||s.winner||s.viewer!==undefined&&s.viewer!==s.turn)return [];
    const f=ship(s,fleet);
    if(!f?.hull||f.player!==s.turn)return [];
    const sight=visible(s,s.turn);
    return S.neighbors(s,f.world).filter(id=>!sight.includes(id));
  }

  // Use the same contact boundary for both the live map and the moment a
  // piece disappears. A sighting never contains a purchase or battle card.
  function forces(s,viewer,seen){
    const fleets=s.fleets.filter(f=>f.player===viewer||f.hull&&seen.has(f.world));
    const afloat=new Set(fleets.filter(f=>f.hull).map(f=>f.id));
    const units=s.units.filter(u=>u.player===viewer||living(u)&&(seen.has(u.world)||afloat.has(u.fleet)));
    return {fleets,units};
  }
  const contactKey=r=>r.kind+":"+r.id;
  const forceKeys=({fleets,units})=>new Set([...fleets.map(f=>"fleet:"+f.id),...units.map(u=>"unit:"+u.id)]);
  const reportFields="kind id player name world fleet round turn cleared";
  const reportKeys=new Set(reportFields.split(" "));
  function remember(before,after,probe=null){
    // Keep one report per enemy and seat, even if that commander is
    // disconnected. A previously lost contact never follows a hidden move.
    // Only a loss witnessed on this order can retire the marker. Never
    // consult the current condition of an already missing force.
    const disabled=new Set(after.fleets.filter(f=>!f.hull).map(f=>f.id));
    const inactive=forceKeys({fleets:after.fleets.filter(f=>!f.hull),
      units:after.units.filter(u=>!living(u)||disabled.has(u.fleet))});
    after.sightings=before.players.map(({id},i)=>{
      // A probe samples one planet for the launching seat only. Feed that
      // one sample into contact history, never into live sight or combat.
      const target=id===before.turn?probe:null;
      const previous=new Set(visible(before,id));
      if(target)previous.add(target);
      const old=forces(before,id,previous);
      const sight=new Set(visible(after,id)),current=forceKeys(forces(after,id,sight));
      const reports=new Map();
      for(const r of before.sightings?.[i]||[]){
        const key=contactKey(r);
        if(!current.has(key))reports.set(key,{...r,cleared:r.cleared||sight.has(r.world)||r.world===target});
      }
      const orbits=new Map(old.fleets.map(f=>[f.id,f.world]));
      function lost(piece,kind,world){
        const key=kind+":"+piece.id;
        if(piece.player===id||current.has(key))return;
        // Use the PRE-order site, name, carrier and timestamp. Retreats,
        // evacuations and simultaneous losses must not reveal destinations.
        const r={kind,id:piece.id,player:piece.player,name:piece.name,world,
          round:before.round,turn:before.turn,cleared:sight.has(world)||inactive.has(key)};
        if(kind==="unit")r.fleet=piece.fleet;
        reports.set(key,r);
      }
      for(const f of old.fleets)lost(f,"fleet",f.world);
      for(const u of old.units)lost(u,"unit",u.world||orbits.get(u.fleet));
      return [...reports.values()];
    });
    if(after.probes){
      const sightByPlayer=new Map(after.players.map(p=>[p.id,new Set(visible(after,p.id))]));
      after.probes=after.probes.filter(r=>!sightByPlayer.get(r.turn)?.has(r.world)&&
        !(r.turn===before.turn&&r.world===probe));
    }
  }
  const scanFields="world round turn fleets ground embarked";
  const interceptOn=5;
  function launchProbe(s,a){
    const fantasy=s.game==="tow";
    check(s.ap>0,fantasy?"You need 1 AP to send scouts.":"You need 1 AP to launch a reconnaissance probe.");
    check(probeTargets(s,a.fleet).includes(a.to),fantasy?"Choose an unseen province one road away from an active warband you command.":
      "Choose an unseen planet one route from an operational fleet you command.");
    const next=structuredClone(s);
    next.ap--;
    const entry={round:s.round,player:s.turn,private:true};
    const destination=where(s,a.to).name;
    const launch=(fantasy?"Scouts rode from ":"Reconnaissance probe from ")+ship(s,a.fleet).name+" to "+destination+". ";
    // One check per defended orbit. Only the referee rolls, never the
    // order payload. Interception must precede any sampling of contacts.
    const defenders=new Set(s.fleets.filter(f=>f.world===a.to&&f.hull>0&&f.player!==s.turn).map(f=>f.player));
    if(defenders.size)entry.probeRoll=1+Math.floor(Math.random()*6);
    if(entry.probeRoll>=interceptOn){
      for(const player of defenders){
        next.log.push({round:s.round,player,private:true,
          text:fantasy?"Our patrols intercepted enemy scouts in "+destination+". Their origin is unknown.":
            "Orbital patrols detected and shot down an enemy probe over "+destination+". Origin unknown."});
      }
      entry.text=launch+(fantasy?"Enemy patrols intercepted the riders before they could report.":"Shot down before transmission.")+
        " Interception roll "+entry.probeRoll+" (needed "+interceptOn+"+).";
    }else{
      remember(s,next,a.to);
      entry.text=launch+recordProbe(next,a)+(entry.probeRoll?
        (fantasy?" The riders evaded enemy patrols on a roll of ":" Evaded interception on a roll of ")+entry.probeRoll+".":"");
      const trap=fantasy&&T.waiting(next,a.to);
      if(trap){
        delete trap.ambush;
        entry.text+=" Your scouts foiled a woodland ambush.";
        entry.ambushResult="foiled";
        next.log.push({round:s.round,player:trap.player,private:true,
          text:"Enemy scouts foiled our ambush at "+destination+"."});
      }
    }
    next.log.push(entry);
    S.validate(next);
    return next;
  }
  function recordProbe(s,a){
    const i=s.players.findIndex(p=>p.id===s.turn);
    const scan={world:a.to,round:s.round,turn:s.turn,fleets:0,ground:0,embarked:0};
    for(const r of s.sightings[i]){
      if(r.cleared||r.world!==a.to)continue;
      if(r.kind==="fleet")scan.fleets++;
      else if(r.fleet)scan.embarked++;
      else scan.ground++;
    }
    // Keep a dated return even for a completely empty planet. The journal
    // preserves earlier counts when a rescan or a visit supersedes it.
    (s.probes??=[]).push(scan);
    const count=(n,label)=>n+" "+label+(n===1?"":"s");
    if(s.game==="tow"){
      if(!scan.fleets&&!scan.ground&&!scan.embarked)return "The riders saw no enemy forces.";
      return "The riders reported "+count(scan.fleets,"warband")+", "+count(scan.ground,"regiment")+
        " in the settlement and "+count(scan.embarked,"regiment")+" in the field.";
    }
    const summary=scan.fleets||scan.ground||scan.embarked?
      [count(scan.fleets,"fleet"),count(scan.ground,"ground unit"),count(scan.embarked,"embarked unit")].join(" · "):
      "No enemy forces detected";
    return summary+".";
  }
  function validateReports(v){
    // Pre-upgrade fog saves have no history. Never infer past deployments.
    const reports=v.lastSeen??[];
    check(v.sightings===undefined&&Array.isArray(reports)&&(v.viewer||!reports.length));
    const used=forceKeys(v),index=id=>v.players.findIndex(p=>p.id===id);
    const scans=v.scans??[];
    check(v.probes===undefined&&Array.isArray(scans)&&unique(scans.map(r=>r?.world)));
    for(const r of scans){
      check(object(r)&&Object.keys(r).every(k=>scanFields.split(" ").includes(k)));
      check(v.viewer&&r.turn===v.viewer&&where(v,r.world)&&!v.sight.includes(r.world)&&Number.isInteger(r.round)&&r.round>0&&r.round<=v.round&&
        (r.round<v.round||index(r.turn)<=index(v.turn)));
      check([r.fleets,r.ground,r.embarked].every(n=>Number.isInteger(n)&&n>=0&&n<=12000)&&r.fleets<=32);
    }
    for(const r of reports){
      check(object(r)&&Object.keys(r).every(k=>reportKeys.has(k)));
      check(["unit","fleet"].includes(r.kind)&&text(r.id,2048)&&!used.has(contactKey(r)));
      check(r.player!==v.viewer&&owner(v,r.player)&&where(v,r.world)&&text(r.name,256));
      check(r.kind==="unit"?r.fleet===null||text(r.fleet,2048):r.fleet===undefined);
      check(Number.isInteger(r.round)&&r.round>0&&r.round<=v.round&&index(r.turn)>=0&&
        (r.round<v.round||index(r.turn)<=index(v.turn)));
      check(typeof r.cleared==="boolean"&&(r.cleared||!v.sight.includes(r.world)));
      used.add(contactKey(r));
    }
  }

  // Use explicit fields so old briefings, order payloads and deployment
  // preferences cannot accidentally accompany a contact report.
  function roster(r,army,own){
    if(!own&&!army.length)return {name:"Unidentified",units:[]};
    const purchases=new Set(army.map(u=>u.purchase));
    const copy=fields(r,"key game name side limit forces");
    copy.units=r.units.filter(u=>own||purchases.has(u.key)).map(u=>Object.hasOwn(u,"box")?
      fields(u,"key box"):fields(u,"key id faction loadoutVersion choices squadNames extras"));
    return copy;
  }
  // A single purchase can produce several deployed cards. Keep custom
  // platoon labels only for the cards actually in sight. The same filter
  // runs on local rosters and after sealed purchases open on the device.
  function contacts(view){
    const v=structuredClone(view);
    if(!v.fog||!Array.isArray(v.sight))return v;
    for(const p of v.players)if(p.id!==v.viewer){
      const visibleCards=new Set(troops(v,p.id).map(u=>u.source));
      for(const item of p.roster.units)if(item.squadNames){
        for(const path of Object.keys(item.squadNames)){
          const id="b"+(item.key+path).replace(/[^a-zA-Z0-9-]/g,c=>"_"+c.charCodeAt(0)+"_");
          if(!visibleCards.has(id))delete item.squadNames[path];
        }
      }
    }
    return v;
  }
  function project(s,id){
    if(!s.fog)return structuredClone(s);
    full(s);
    const viewer=owner(s,id)?.id??null,sight=visible(s,viewer),seen=new Set(sight);
    const v=fields(s,"name game seed star seasonLength mode defender capital roundLimit target pointsLimit actions bonus attrition links round turn ap winner fog");
    Object.assign(v,{viewer,sight});
    v.worlds=s.worlds.map(w=>fields(w,"id name type x y z owner value defence site"));
    const live=forces(s,viewer,seen);
    v.lastSeen=viewer?(s.sightings?.[s.players.findIndex(p=>p.id===viewer)]||[]).map(r=>fields(r,reportFields)):[];
    v.scans=viewer?(s.probes||[]).filter(r=>r.turn===viewer).map(r=>fields(r,scanFields)):[];
    v.fleets=live.fleets
      .map(f=>fields(f,"id player name world hull max attack armor boardedRound fired"+(f.player===viewer?" ambush raided":"")));
    v.units=live.units
      .map(u=>fields(u,"id source purchase name player world fleet max remaining points damage battles wins reserve stragglers"));
    v.players=s.players.map(p=>{
      const own=p.id===viewer;
      const row=fields(p,"id name color home score"+(own?" deployWorlds omitted rp":""));
      row.roster=roster(p.roster,troops(v,p.id),own);
      return row;
    });
    if(s.operations){
      v.operations=fields(s.operations,"start income delay since");
      const pieces=new Set(v.units.map(u=>u.id)),own=new Set(troops(v,viewer).map(u=>u.id));
      v.convoys=s.convoys.filter(c=>own.has(c.unit)).map(c=>fields(c,"unit fleet world cost arrival route"));
      v.relics=s.relics.filter(r=>r.unit?pieces.has(r.unit):seen.has(r.world)).map(r=>fields(r,"id name world unit"));
      v.strikes=s.strikes.filter(x=>seen.has(x.world)).map(x=>fields(x,"player enemy world fleet kind bonus die"));
    }
    // A hidden blockade can interrupt one's own supply route. Return only
    // the benefits needed to price orders and resolve visible engagements.
    v.intel={
      supply:viewer?s.worlds.filter(w=>S.supplied(s,w.id,viewer)).map(w=>w.id):[],
      active:s.worlds.filter(w=>(seen.has(w.id)||viewer&&viewer===w.owner)&&L.active(s,w.id)).map(w=>w.id),
      relay:s.players.filter(p=>(p.id===viewer||v.fleets.some(f=>f.player===p.id))&&L.relay(s,p.id)).map(p=>p.id),
      income:viewer?S.income(s,viewer):0
    };
    if(s.game==="tow"&&s.operations)v.intel.trains=sight.map(world=>({world,count:S.trains(s,world,viewer)})).filter(t=>t.count);
    v.log=s.log.filter(e=>e.player===viewer&&e.private===true).map(e=>fields(e,"round player text probeRoll ambushResult"));
    validateReports(v);
    return contacts(v);
  }
  function validateView(v){
    S.validate(v,true);
    const id=v.viewer;
    check(id===null||owner(v,id));
    const seen=visible(v,id),intel=v.intel;
    check(unique(v.sight)&&v.sight.length===seen.length&&seen.every(w=>v.sight.includes(w)));
    validateReports(v);
    check(object(intel)&&unique(intel.supply)&&unique(intel.active)&&unique(intel.relay)&&
      Number.isInteger(intel.income)&&intel.income>=0&&intel.income<=240);
    check(intel.supply.every(w=>id&&where(v,w)?.owner===id)&&intel.active.every(w=>
      seen.includes(w)||id&&where(v,w)?.owner===id));
    if(intel.trains!==undefined)check(v.game==="tow"&&v.operations&&Array.isArray(intel.trains)&&
      unique(intel.trains.map(t=>t?.world))&&intel.trains.every(t=>object(t)&&
        Object.keys(t).every(k=>k==="world"||k==="count")&&seen.includes(t.world)&&
        Number.isInteger(t.count)&&t.count>0&&t.count<=9000),"Invalid supply train contact.");
    check(intel.relay.every(p=>p===id&&id||v.fleets.some(f=>f.player===p)));
    check(v.log.every(e=>e.player===id&&(e.probeRoll===undefined||
      Number.isInteger(e.probeRoll)&&e.probeRoll>=1&&e.probeRoll<=6)));
    for(const f of v.fleets)check(f.player===id||f.hull&&seen.includes(f.world));
    for(const u of v.units){
      check(u.player===id||living(u)&&seen.includes(u.world??ship(v,u.fleet)?.world));
      check(validDamage(u.damage,u.max));
    }
    for(const p of v.players){
      const keys=p.roster.units.map(u=>u.key),used=new Set(troops(v,p.id).map(u=>u.purchase));
      check(unique(keys)&&Array.from(used).every(k=>text(k,128)&&keys.includes(k)));
      if(p.id!==id)check(p.omitted===undefined&&p.deployWorlds===undefined&&keys.every(k=>used.has(k)));
    }
    if(v.operations){
      const own=new Set(troops(v,id).map(u=>u.id));
      check(v.convoys.every(c=>own.has(c.unit))&&v.relics.every(r=>r.unit||seen.includes(r.world))&&
        v.strikes.every(x=>seen.includes(x.world)));
    }
    return true;
  }

  function seat(s,i){
    full(s);
    const p=s.players[i];
    check(Number.isInteger(i)&&p,"Choose a commander.");
    const units=troops(s,p.id),ids=new Set(units.map(u=>u.id));
    return structuredClone({player:p,units,fleets:ships(s,p.id),relics:(s.relics||[]).filter(r=>ids.has(r.unit))});
  }
  function place(s,p,pick,owners){
    const q=pick?.player;
    check(object(q)&&["id","color","home","rp","score"].every(k=>q[k]===p[k])&&
      JSON.stringify(q.deployWorlds)===JSON.stringify(p.deployWorlds),"Keep the host’s commander settings.");
    const original=ships(s,p.id),old=new Set(troops(s,p.id).map(u=>u.id));
    const fantasy=s.game==="tow";
    check(Array.isArray(pick.fleets)&&pick.fleets.length===original.length,fantasy?"Keep the original warbands.":"Keep the original fleets.");
    for(const f of original){
      const next=pick.fleets.find(x=>x.id===f.id);
      check(next&&["player","name","max","hull","attack","armor"].every(k=>next[k]===f[k])&&
        !next.boardedRound&&!next.fired&&next.ambush===undefined&&next.raided===undefined,fantasy?"Keep the original warband ratings.":"Keep the original fleet ratings.");
      f.world=next.world;
    }
    check(Array.isArray(pick.units)&&pick.units.length&&pick.units.every(u=>u.player===p.id&&
      (!owners.has(u.id)||owners.get(u.id)===p.id)&&
      !u.omitted&&!u.battles&&!u.wins&&!u.damage&&u.stragglers===undefined&&u.remaining===(u.reserve?0:u.max)),fantasy?"Deploy only your own regiments at full strength.":"Deploy only your own units at full strength.");
    const units=pick.units.map(u=>fields(u,"id source purchase name player world fleet max remaining points damage reserve"));
    s.units=s.units.filter(u=>u.player!==p.id).concat(units);
    p.name=q.name;p.roster=q.roster;p.omitted=q.omitted||[];
    const relics=(s.relics||[]).filter(r=>old.has(r.unit));
    check(Array.isArray(pick.relics)&&pick.relics.length===Math.min(relics.length,units.length),
      "Keep your assigned relics.");
    const assigned=new Set();
    for(const r of relics){
      const carrier=pick.relics.find(t=>t.id===r.id);
      if(carrier){
        check(carrier.name===r.name&&carrier.world===null&&units.some(u=>u.id===carrier.unit&&living(u)),
          fantasy?"Keep each relic with a deployed regiment.":"Keep each relic with a deployed unit.");
        r.unit=carrier.unit;assigned.add(r.id);
      }else{
        r.world=s.worlds.find(w=>"r-"+w.id===r.id).id;r.unit=null;
      }
    }
    check(assigned.size===pick.relics.length,"Invalid relic assignment.");
  }
  function ready(s,p){
    const army=troops(s,p.id),active=army.filter(living),keys=p.roster.units.map(u=>u.key);
    check(unique(keys)&&army.every(u=>text(u.purchase,128)&&keys.includes(u.purchase)),"Check the selected roster.");
    check(!s.pointsLimit||army.reduce((n,u)=>n+u.points,0)<=s.pointsLimit,"Choose an army within the points limit.");
    const zone=S.zoneProblem(s,p);
    check(!zone,zone);
    check(active.length,s.game==="tow"?"Deploy at least one regiment.":"Deploy at least one unit.");
    if(s.mode==="defence"&&p.id===s.defender)
      check(where(s,s.capital).owner===p.id&&active.some(u=>u.world===s.capital),"Garrison the capital.");
    else if(s.mode==="defence"||s.mode==="boarding")
      check(active.some(u=>u.fleet&&ship(s,u.fleet).hull),s.game==="tow"?"Assign a regiment to an active warband.":"Embark a unit on an active fleet.");
  }
  function assemble(initial,picks,partial=false){
    full(initial);
    check(initial.round===1&&!initial.winner&&initial.turn===initial.players[0].id&&initial.ap===initial.actions&&
      !initial.convoys?.length&&!initial.strikes?.length&&initial.players.every(p=>!p.score)&&
      initial.fleets.every(f=>!f.boardedRound&&!f.fired&&!f.ambush&&!f.raided&&f.hull===f.max)&&
      initial.units.every(u=>!u.battles&&!u.wins&&!u.damage&&(u.reserve||u.remaining===u.max)),"Deploy before play begins.");
    check(Array.isArray(picks)&&picks.length===initial.players.length,"Check the submitted commanders.");
    const s=structuredClone(initial);
    delete s.sightings;
    delete s.probes;
    s.log=[];
    const owners=new Map(s.units.map(u=>[u.id,u.player]));
    for(const [i,p] of s.players.entries())if(picks[i]!==null)place(s,p,structuredClone(picks[i]),owners);
    S.validate(s);
    for(const [i,p] of s.players.entries())if(!partial||picks[i]!==null)ready(s,p);
    return s;
  }

  // Battle reports name the engagement site but never a retreat destination
  // or the unseen ship that rescued an opposing force.
  function battleReport(s,next,a){
    const boarding=a.type==="board",b=boarding?S.board(s,a):S.ground(s,a.world,a.enemy);
    const alive=group=>group.some(u=>(a.losses?.find(l=>l.id===u.id)?.remaining??u.remaining)>0);
    const x=a.own+b.ownBonus,y=a.other+b.enemyBonus,left=alive(b.own),right=alive(b.enemy);
    const win=left&&(!right||x>y),loss=right&&(!left||y>x);
    const own=new Set(b.own.map(u=>u.id)),enemy=new Set(b.enemy.map(u=>u.id));
    for(const u of next.units)if(own.has(u.id)||enemy.has(u.id)){
      u.battles=(u.battles||0)+1;
      if(own.has(u.id)?win:loss)u.wins=(u.wins||0)+1;
    }
    const w=where(s,boarding?ship(s,a.fleet).world:a.world);
    const ownLost=b.own.reduce((n,u)=>n+u.remaining-(a.losses?.find(l=>l.id===u.id)?.remaining??u.remaining),0);
    const result=win?"Victory.":loss?"Defeat.":left?"Draw.":"Both forces wiped out.";
    const hull=boarding&&win?ship(s,a.enemy).hull-ship(next,a.enemy).hull:0;
    if(s.game==="tow"){
      const camps={bridge:"command tent",engines:"supply wagons",hangar:"horse lines"};
      const lost=boarding?ship(s,a.fleet).hull-ship(next,a.fleet).hull:0;
      return (boarding?"Raid on the "+camps[a.deck]+" at ":"Battle for the settlement of ")+w.name+". "+x+" vs "+y+" VP. "+result+
        (hull?" Enemy lost "+hull+" cohesion.":"")+(lost?" Your warband lost "+lost+" cohesion.":"")+
        (ownLost?" Friendly casualties "+ownLost+".":"");
    }
    return (boarding?"Raid on the "+a.deck+" at ":"Battle for ")+w.name+". "+x+" vs "+y+" VP. "+result+
      (hull?" Enemy lost "+hull+" hull.":"")+(ownLost?" Friendly casualties "+ownLost+".":"");
  }
  function order(s,a){
    full(s);
    check(object(a)&&!s.winner,"Choose an order in an active campaign.");
    if(a.type==="probe")return launchProbe(s,a);
    const actor=s.turn;
    let next,report,ambushResult;
    if(a.type==="note"||a.type==="rename"){
      next=structuredClone(s);
      if(a.type==="note"){
        check(text(a.text,420),"Enter a note up to 420 characters.");report=a.text.trim();
      }else{
        const u=next.units.find(u=>u.id===a.unit&&u.player===actor);
        check(u&&text(a.name,70),s.game==="tow"?"Choose a friendly regiment and a name up to 70 characters.":"Choose a friendly unit and a name up to 70 characters.");
        report=u.name+" renamed "+a.name.trim()+".";u.name=a.name.trim();
      }
    }else{
      const view=project(s,actor);
      const error=S.error(view,a);
      check(!error,error);
      if(a.type==="ground"||a.type==="board"){
        const limits=new Map(view.units.map(u=>[u.id,u.max]));
        for(const l of a.losses||[])check(l.damage===undefined||validDamage(l.damage,limits.get(l.id)),
          "Check the reported damage.");
      }
      if(a.type==="space")a={...a,die:a.die??1+Math.floor(Math.random()*6),other:a.other??1+Math.floor(Math.random()*6)};
      next=S.apply(s,a);
      const events=next.log.splice(s.log.length);
      if(a.type==="end"){
        report=next.winner?next.winner==="draw"?"Campaign drawn.":owner(next,next.winner).name+" wins the campaign.":
          owner(next,next.turn).name+" takes command."+(next.star!==s.star?" "+T.seasons[next.star]+" begins. "+T.weather[next.star]:"");
        for(const e of events)if(e.player!==actor||e.attrition)next.log.push({...e,private:true});
      }else if(a.type==="raid-train"){
        for(const e of events)if(e.player!==actor)next.log.push({...e,private:true});
        report=events.find(e=>e.player===actor).text;
      }else if(a.type==="ground"||a.type==="board")report=battleReport(s,next,a);
      else if(a.type==="space"){
        const world=where(s,ship(s,a.fleet).world),mods=S.space(s,a);
        const x=a.die+mods.own,y=a.other+mods.enemy;
        if(s.game==="tow"){
          const tactics={broadside:"Charge",screen:"Shield wall",intercept:"Flank"};
          const loser=x>y?a.enemy:a.fleet;
          const lost=ship(s,loser).hull-ship(next,loser).hull;
          report="Field battle at "+world.name+". "+tactics[a.tactic]+" "+a.die+" + "+mods.own+" = "+x+
            " vs "+tactics[a.counter]+" "+a.other+" + "+mods.enemy+" = "+y+". "+
            (x===y?"Draw. Both lose 1 cohesion.":(x>y?"Victory. The enemy":"Defeat. Your warband")+" lost "+lost+" cohesion and withdrew.");
        }else report="Orbit of "+world.name+". "+a.die+" + "+mods.own+" = "+x+" vs "+a.other+" + "+mods.enemy+
          " = "+y+". "+(x===y?"Draw. Both lose 1 hull.":x>y?"Victory. Enemy driven off.":"Defeat. Your fleet withdrew.");
      }else report=events[0]?.text||"Order complete.";
      // Direct marches, newly split parties and garrison pickups all use a
      // single march report. A client-supplied destination alone is not an
      // ambush trigger, even if it happens to point at a hidden warband.
      if(events.some(e=>e.ambushResult==="hit")&&s.game==="tow"){
        const trap=T.waiting(s,a.to);
        if(trap&&trap.player!==actor){
          ambushResult="hit";
          next.log.push({round:s.round,player:trap.player,private:true,
            text:"Our ambush at "+where(s,a.to).name+" cost an enemy warband 1 cohesion."});
        }
      }
    }
    remember(s,next);
    next.log.push({round:s.round,player:actor,text:report,private:true,...(ambushResult?{ambushResult}:{})});
    S.validate(next);
    return next;
  }
  return {visible,probeTargets,interceptOn,project,contacts,validateView,seat,assemble,order};
})();
if(typeof module!=="undefined")module.exports=CampaignFog;
