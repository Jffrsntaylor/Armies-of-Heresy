"use strict";

// Strategic effects stay in the campaign snapshot. A shrine is the origin
// of a single standard. Its current position follows the unit carrying it.
const CampaignSupport=(()=>{
  const L=typeof module==="undefined"?CampaignLogistics:require("./campaign-logistics.js");
  const sites={
    none:{name:"No installation",description:"No special campaign effect."},
    depot:{name:"Muster depot",description:"+1 reinforcement point at the start of each later turn. Depots stack."},
    forge:{name:"Forge works",description:"Save 1 RP on repairs, replacements and convoys across your forces. Minimum cost 1 RP. Forges do not stack."},
    bastion:{name:"Bastion",description:"+2 ground VP defending this world. Still operates during a hostile landing if the supply line and orbit remain clear."},
    relay:{name:"Defence relay",description:"+1 to every friendly fleet’s space battle roll. Multiple relays do not stack."},
    shrine:{name:"Holy shrine",description:"Houses a holy relic. Recover it with a unit to gain +1 Leadership on morale tests wherever that unit fights."}
  };
  const landmarks={
    none:{name:"No landmark",description:"No special campaign effect."},
    depot:{name:"Muster hall",description:"Each supplied hall grants 1 extra RP at the start of your turn after the first round."},
    forge:{name:"Smithy",description:"Save 1 RP when rallying a warband, replacing losses or sending a supply train. Minimum cost 1 RP. Extra smithies grant no further discount."},
    bastion:{name:"Keep",description:"+2 VP when defending this settlement. The keep holds during an assault while the supply road stays open and enemy warbands stay out of the field."},
    relay:{name:"Watchtower",description:"+1 to every friendly warband’s field battle roll. Extra watchtowers grant no further bonus."},
    shrine:{name:"Holy shrine",description:"A regiment that recovers the relic grants +1 Leadership on morale tests in battles where it fights."}
  };
  const sitesFor=s=>s.game==="tow"?landmarks:sites;
  const pattern=["depot","shrine","forge","depot","relay","bastion","forge","shrine","relay","depot","bastion","shrine"];
  const fleet=(s,id)=>s.fleets.find(f=>f.id===id);
  const world=(s,id)=>s.worlds.find(w=>w.id===id);
  const unit=(s,id)=>s.units.find(u=>u.id===id);
  const player=(s,id)=>s.players.find(p=>p.id===id);
  const location=(s,u)=>u?.world??fleet(s,u?.fleet)?.world;
  const named=n=>typeof n==="string"&&!!n.trim()&&n.length<=70;
  const check=(pass,msg)=>{if(!pass)throw Error(msg);};
  const log=(s,text)=>s.log.push({round:s.round,player:s.turn,text});
  const standard=w=>"Standard of "+w.name.slice(0,58);
  function defaults(s){
    s.operations??={start:6,income:2,delay:1};
    s.worlds.forEach((w,i)=>{w.site??=pattern[i]||"none";});
  }
  function initialize(s){
    if(!s.operations)return;
    s.strikes=[];s.relics=[];
    for(const w of s.worlds){
      w.site??="none";
      if(w.site==="shrine"){
        if(w.bearer)check(unit(s,w.bearer)?.remaining,"Choose a deployed bearer for "+w.name+".");
        s.relics.push({id:"r-"+w.id,name:w.relic||standard(w),unit:w.bearer||null,world:w.bearer?null:w.id});
      }
      delete w.bearer;delete w.relic;
    }
    for(const f of s.fleets)delete f.fired;
  }
  function relics(s){
    if(!s.operations)return [];
    return (s.relics||[]).map(r=>({...r,world:r.unit?location(s,unit(s,r.unit)):r.world}));
  }
  function morale(s,b){
    function carriers(list){
      return (s.relics||[]).flatMap(r=>{
        const u=r.unit&&list.find(u=>u.id===r.unit&&u.remaining);
        return u?[{name:r.name,source:u.source}]:[];
      });
    }
    const bearers=carriers(b.own);
    return {own:bearers[0]?.name||"",enemy:carriers(b.enemy)[0]?.name||"",bearers};
  }
  function controls(s,id,p){
    const ships=s.fleets.filter(f=>f.world===id&&f.hull);
    return !!ships.length&&ships.every(f=>f.player===p);
  }
  const force=(s,id,p)=>s.units.some(u=>u.player===p&&u.world===id&&u.remaining);
  function impact(s,id,enemy,kind,die){
    if(kind==="precision"){
      const w=world(s,id);
      return 2+(w.owner===enemy?w.defence:0);
    }
    return die===6?4:die>=4?2:die>=2?1:0;
  }
  function bonus(s,id,p,enemy){
    if(!s.operations||p!==s.turn)return 0;
    return s.strikes.find(x=>x.world===id&&x.enemy===enemy)?.bonus||0;
  }
  function validate(s,view=false){
    if(!s.operations){
      check(s.strikes===undefined&&s.relics===undefined&&s.fleets.every(f=>f.fired===undefined),"Unexpected campaign support data.");
      return;
    }
    const fantasy=s.game==="tow";
    check(s.worlds.every(w=>Object.hasOwn(sites,w.site)&&typeof w.site==="string"),fantasy?"Invalid provincial landmark.":"Invalid planetary installation.");
    const origins=new Set(s.worlds.filter(w=>w.site==="shrine").map(w=>"r-"+w.id)),carrying=new Set();
    check(Array.isArray(s.relics)&&(view?s.relics.length<=origins.size:s.relics.length===origins.size),"Check the number of shrine relics.");
    for(const r of s.relics){
      check(r&&origins.delete(r.id)&&named(r.name),"Invalid or duplicate relic.");
      if(r.unit===null)check(world(s,r.world),"A lost relic needs a location.");
      else{
        check(r.world===null&&unit(s,r.unit)?.remaining&&!carrying.has(r.unit),"Each holy relic needs a different living bearer.");
        carrying.add(r.unit);
      }
    }
    check(Array.isArray(s.strikes)&&s.strikes.length<=s.worlds.length,fantasy?"Invalid siege bombardments.":"Invalid orbital fire missions.");
    for(const f of s.fleets)check(f.fired===undefined||f.fired===true&&f.player===s.turn,fantasy?"Invalid warband bombardment record.":"Invalid fleet firing record.");
    const targets=new Set(),ships=new Set();
    for(const x of s.strikes){
      const f=fleet(s,x?.fleet);
      check(f&&f.fired&&f.world===x.world&&f.hull&&x.player===s.turn&&controls(s,x.world,x.player)&&
        x.enemy!==x.player&&force(s,x.world,x.enemy)&&!ships.has(f.id)&&!targets.has(x.world)&&
        (x.kind==="salvo"&&Number.isInteger(x.die)&&x.die>=2&&x.die<=6||x.kind==="precision"&&x.die===0)&&
        x.bonus===impact(s,x.world,x.enemy,x.kind,x.die),fantasy?"Invalid target, warband or siege bonus.":"Invalid target, ship or orbital strike bonus.");
      targets.add(x.world);ships.add(f.id);
    }
  }
  function strike(s,a){
    const f=fleet(s,a.fleet),w=world(s,f?.world),p=player(s,s.turn);
    const fantasy=s.game==="tow";
    check(f&&f.player===p.id&&f.hull,fantasy?"Choose a friendly warband with cohesion remaining.":"Choose an operational friendly fleet.");
    check(!f.fired,fantasy?"This warband has already bombarded a settlement this turn.":"This fleet has already fired this turn.");
    check(controls(s,w.id,s.turn),fantasy?"Drive enemy warbands from the field first.":"Drive off hostile ships to secure orbit first.");
    check(a.enemy!==s.turn&&force(s,w.id,a.enemy),fantasy?"Choose an enemy force in the settlement.":"Choose a hostile force on the surface.");
    check(!s.strikes.some(x=>x.world===w.id),fantasy?"A siege bombardment is already in progress here.":"A strike is already active here.");
    check(a.kind==="precision"||a.kind==="salvo",fantasy?"Choose Aimed shot or Barrage.":"Choose a fire mission.");
    const precise=a.kind==="precision",cost=precise?2:1;
    check(a.die==null||!precise&&Number.isInteger(a.die)&&a.die>=1&&a.die<=6,fantasy?"Roll a single D6 for a barrage.":"Use a single D6 for a salvo.");
    check(p.rp>=cost,"You need "+cost+(fantasy?" RP for this siege bombardment.":" RP to launch this strike."));
    check(s.ap>=(force(s,w.id,p.id)?2:3),fantasy?"Keep enough orders to enter the settlement if needed and fight this turn.":"Keep enough orders to land if needed and fight this turn.");
    check(force(s,w.id,p.id)||s.units.some(u=>u.player===p.id&&u.remaining&&u.fleet&&
      fleet(s,u.fleet).world===w.id&&fleet(s,u.fleet).hull),fantasy?"Bring a regiment into the field or the settlement before firing.":"Bring troops into orbit or onto the surface before firing.");
    return ()=>{
      const die=precise?0:a.die??1+Math.floor(Math.random()*6);
      const points=impact(s,w.id,a.enemy,a.kind,die);
      p.rp-=cost;f.fired=true;
      if(points)s.strikes.push({world:w.id,player:p.id,fleet:f.id,enemy:a.enemy,bonus:points,kind:a.kind,die});
      if(fantasy)log(s,f.name+" bombarded "+player(s,a.enemy).name+" at "+w.name+" for "+cost+" RP. "+
        (precise?"Aimed shot. ":"Barrage rolled "+die+" on a D6. ")+
        (points?"+"+points+" VP in the next battle against them in this settlement this turn.":"The barrage fell short. No effect."));
      else log(s,f.name+" fired "+(precise?"a precision strike":"a salvo (D6 rolled "+die+")")+" at "+player(s,a.enemy).name+
        " on "+w.name+" for "+cost+" RP. "+(points?"+"+points+" VP in the next ground battle against them this turn.":"The salvo scattered. No effect."));
    };
  }
  function order(s,a){
    const fantasy=s.game==="tow";
    check(s.operations,"Enable campaign operations first.");
    if(a.type==="strike")return strike(s,a);
    const r=s.relics.find(x=>x.id===a.relic),u=unit(s,a.unit);
    check(r,"Choose a holy relic.");
    check(u?.remaining&&u.player===s.turn,fantasy?"Choose a friendly regiment still in the fight.":"Choose a living friendly unit.");
    check(!s.relics.some(x=>x.unit===u.id),fantasy?"That regiment already carries a relic.":"That unit already carries a relic.");
    const id=location(s,u);
    check(!u.fleet||fleet(s,u.fleet).hull,fantasy?"Rally this warband before recovering relics.":"Repair this fleet before recovering relics.");
    if(a.type==="recover"){
      check(!r.unit&&r.world===id,fantasy?"Bring your regiment to the relic.":"Bring your unit to the relic.");
      const atShrine=r.id==="r-"+id;
      check(L.secure(s,id,s.turn)||!atShrine&&u.fleet&&controls(s,id,s.turn),
        fantasy?"Secure the province and its supply road before recovering this relic.":"Secure the world and its supply route before recovering this relic.");
    }else{
      const other=unit(s,r.unit);
      check(a.type==="pass-relic"&&other?.player===s.turn&&other.remaining,"Only your force may transfer this relic.");
      check(other.world===u.world&&other.fleet===u.fleet,fantasy?"Bring both regiments to the same settlement or warband.":"Bring both units to the same surface or aboard the same ship.");
    }
    return ()=>{
      r.unit=u.id;r.world=null;
      log(s,u.name+(a.type==="recover"?" recovered ":" received ")+r.name+" at "+world(s,id).name+". +1 Leadership for morale while fighting alongside the bearer.");
    };
  }
  function afterBattle(s,a,b,id){
    if(!s.operations)return "";
    let text="";
    if(a.type==="ground"){
      const points=bonus(s,id,s.turn,a.enemy);
      if(points)text+=(s.game==="tow"?" Siege bombardment":" Orbital strike spent")+" (+"+points+" VP).";
      s.strikes=s.strikes.filter(x=>x.world!==id||x.enemy!==a.enemy);
    }
    for(const r of s.relics){
      const bearer=r.unit&&[...b.own,...b.enemy].find(u=>u.id===r.unit);
      if(!bearer)continue;
      // A tabletop wipe still drops the relic in campaigns that restore casualties.
      if(!bearer.remaining||a.losses?.some(l=>l.id===bearer.id&&l.remaining===0)){
        r.unit=null;r.world=id;text+=" "+r.name+" fell at "+world(s,id).name+".";
      }
    }
    return text;
  }
  function prune(s){
    if(!s.operations)return;
    s.strikes=s.strikes.filter(x=>{
      const f=fleet(s,x.fleet);
      const holds=f?.world===x.world&&f.hull&&controls(s,x.world,x.player)&&force(s,x.world,x.enemy);
      if(!holds)log(s,(s.game==="tow"?"Siege support lost at ":"Orbital support lost at ")+world(s,x.world).name+".");
      return holds;
    });
  }
  function end(s){
    if(!s.operations)return;
    for(const x of s.strikes)log(s,(s.game==="tow"?"Siege bombardment ended without an assault at ":"Unused orbital strike expired at ")+world(s,x.world).name+".");
    s.strikes=[];
    for(const f of s.fleets)delete f.fired;
  }
  return {sites,sitesFor,defaults,initialize,relics,morale,standard,impact,bonus,validate,order,afterBattle,prune,end};
})();
if(typeof module!=="undefined")module.exports=CampaignSupport;
