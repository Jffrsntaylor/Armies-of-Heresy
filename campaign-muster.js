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
        (u.loadoutVersion===undefined||[1,2,3].includes(u.loadoutVersion)),"Check unit identities and equipment choices.");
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
    check(integer(cards.length,1,3000),"Choose an army with 1 to 3,000 deployable units.");
    check(new Set(cards.map(e=>e.id)).size===cards.length&&cards.every(e=>text(e.id,2048)&&text(e.label,256)&&
      integer(e.max,1,100000)&&Number.isFinite(e.report.cost)),"The selected units cannot be deployed.");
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

  const place=u=>u.reserve?"reserve":u.fleet?"fleet/"+u.fleet:"world/"+u.world;
  const signature=entry=>JSON.stringify([entry.fid,entry.report.root.name]);
  // Retain original slots when possible. For smaller forces, prioritise the
  // mission, relic bearers and a reserve before repeated garrison positions.
  function positions(s,p,old,n,carriers){
    const active=old.filter(u=>u.remaining>0);
    const ship=u=>u.fleet&&s.fleets.some(f=>f.id===u.fleet&&f.hull);
    const priority=s.mode==="boarding"?active.filter(ship):
      s.mode!=="defence"?active:p.id===s.defender?active.filter(u=>u.world===s.capital):active.filter(ship);
    check(priority.length,"The original deployment has no suitable starting position for this army.");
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
      s.fleets.every(f=>!f.boardedRound&&!f.fired&&f.hull===f.max)&&
      s.units.every(u=>!u.battles&&!u.wins&&!u.damage&&(u.reserve||u.remaining===u.max));
  }
  function apply(db,base,selections){
    return safe(()=>{
      S.validate(base);
      check(Array.isArray(selections)&&selections.length<=base.players.length,"Check the submitted player seats.");
      const s=structuredClone(base);
      for(const [index,submission] of selections.entries()){
        if(submission===null)continue;
        check(object(submission)&&Object.keys(submission).length===1&&
          (submission.keep===true||Object.hasOwn(submission,"roster")),"Confirm the offered army or choose another list.");
        if(submission.keep)continue;
        check(fresh(s),"Army changes close once play begins.");
        substitute(db,s,s.players[index],submission.roster);
      }
      S.validate(s);
      return s;
    });
  }
  return {prepare,file,describe,fresh,apply};
})();
if(typeof module!=="undefined")module.exports=CampaignMuster;
