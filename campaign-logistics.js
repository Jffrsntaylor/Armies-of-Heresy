"use strict";

// Operations logistics. Work from the live board every time, including the
// first and last worlds on a route. Losing a site never alters roster data.
const CampaignLogistics=(()=>{
  const sites=["none","depot","forge","bastion","relay","shrine"];
  const player=(s,id)=>s.players.find(p=>p.id===id);
  const world=(s,id)=>s.worlds.find(w=>w.id===id);
  const ship=(s,id)=>s.fleets.find(f=>f.id===id);
  const squad=(s,id)=>s.units.find(u=>u.id===id);
  const between=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
  function check(ok,message){if(!ok)throw Error(message);}
  function log(s,text){s.log.push({round:s.round,player:s.turn,text});}

  function initialize(s,legacy=false){
    s.convoys=[];
    for(const w of s.worlds)if(w.site===undefined)w.site="none";
    for(const p of s.players){
      p.rp=s.operations.start;
      const troops=s.units.filter(u=>u.player===p.id);
      for(const u of troops){
        if(legacy)delete u.reserve;
        if(u.reserve===true){
          u.remaining=0;
          u.damage=null;
        }
        if(u.remaining===0){
          u.world=p.home;
          u.fleet=null;
        }
      }
      if(!legacy)check(troops.some(u=>u.remaining>0),(s.game==="tow"?"Deploy at least one regiment for ":"Deploy at least one unit for ")+p.name+".");
    }
  }
  // A bastion can defend its own walls while troops attack on the surface.
  // That exception never supplies another world or admits a relief convoy.
  function connected(s,p,bastionId=null){
    if(s.intel)return new Set(s.viewer===p?s.intel.supply:[]);
    const available=new Set(s.worlds.filter(w=>w.owner===p).map(w=>w.id));
    for(const f of s.fleets)if(f.player!==p&&f.hull>0)available.delete(f.world);
    for(const u of s.units)if(u.player!==p&&u.world!==bastionId&&u.remaining>0&&!u.reserve&&!u.omitted)
      available.delete(u.world);
    const home=player(s,p)?.home,open=new Set();
    if(available.has(home))open.add(home);
    for(const id of open){
      for(const [a,b] of s.links){
        if(id===a&&available.has(b))open.add(b);
        if(id===b&&available.has(a))open.add(a);
      }
    }
    return open;
  }
  function secure(s,id,p){
    return !!s.operations&&connected(s,p).has(id);
  }
  // Supply trains commit to the shortest clear road on dispatch. A new
  // shortcut later on cannot move the wagons past a roadblock.
  function route(s,id,p){
    const open=connected(s,p),home=player(s,p)?.home;
    if(!open.has(home)||!open.has(id))return [];
    const paths=new Map([[home,[home]]]);
    for(const [here,path] of paths){
      if(here===id)return path;
      for(const [a,b] of s.links){
        const next=here===a?b:here===b?a:null;
        if(open.has(next)&&!paths.has(next))paths.set(next,[...path,next]);
      }
    }
    return [];
  }
  const passes=(c,id)=>c.route?c.route.includes(id):c.world===id;
  function trains(s,id,p=s.turn){
    if(s.game!=="tow"||!s.operations||!p)return 0;
    if(s.intel)return s.viewer===p?s.intel.trains?.find(r=>r.world===id)?.count||0:0;
    const own=new Set(s.units.filter(u=>u.player===p).map(u=>u.id));
    return s.convoys.filter(c=>passes(c,id)&&!own.has(c.unit)).length;
  }
  const raidThreshold=(s,f)=>s.fleets.some(x=>x.world===f.world&&x.player!==f.player&&x.hull)?5:4;
  function raid(s,f){
    check(s.game==="tow"&&s.operations,"Supply train raids require Old World campaign operations.");
    check(!f.raided,"This warband has already tried to raid a supply train this turn.");
    check(s.units.some(u=>u.fleet===f.id&&u.remaining&&!u.reserve&&!u.omitted),"Attach a regiment to raid a supply train.");
    check(trains(s,f.world,f.player),"No enemy supply train passes through this province.");
    // Only resolution on the complete board identifies the cargo. Neither
    // the requested train nor a die supplied by a client selects the result.
    return ()=>{
      const units=new Map(s.units.map(u=>[u.id,u]));
      let train;
      for(const c of s.convoys)if(passes(c,f.world)&&units.get(c.unit).player!==f.player&&
        (!train||c.arrival<train.arrival))train=c;
      const u=units.get(train.unit),place=world(s,f.world).name;
      const roll=1+Math.floor(Math.random()*6),target=raidThreshold(s,f),success=roll>=target;
      f.raided=true;
      if(success)s.convoys.splice(s.convoys.indexOf(train),1);
      const result="Supply train raid at "+place+". Rolled "+roll+" (needed "+target+"+). ";
      if(s.fog)s.log.push({round:s.round,player:u.player,private:true,text:result+
        (success?"Raiders destroyed the wagons. "+u.name+" awaits a new dispatch. Lost "+train.cost+" RP.":
          "The train carrying "+u.name+" escaped.")});
      log(s,result+(success?"Raid successful. The wagons were destroyed and the regiment returned to reserve.":
        "Raid failed. The supply train escaped.")+(!s.fog&&success?" "+u.name+" must be dispatched again. Lost "+train.cost+" RP.":""));
    };
  }
  function active(s,id){
    if(s.intel)return s.intel.active.includes(id);
    const w=world(s,id);
    return !!(s.operations&&w?.owner&&w.site&&w.site!=="none"&&
      connected(s,w.owner,w.site==="bastion"?id:null).has(id));
  }
  function count(s,p,kind){
    const owned=s.worlds.filter(w=>w.owner===p&&w.site===kind);
    if(!owned.length)return 0;
    const open=connected(s,p);
    return owned.filter(w=>open.has(w.id)).length;
  }
  const income=(s,p)=>s.operations?s.operations.income+count(s,p,"depot"):0;
  const relay=(s,p)=>s.intel?Number(s.intel.relay.includes(p)):s.operations&&count(s,p,"relay")?1:0;
  function bastion(s,id,p){
    const w=world(s,id);
    return w?.owner===p&&w?.site==="bastion"&&active(s,id)?2:0;
  }
  const discount=(s,p)=>count(s,p,"forge")?1:0;
  // Wounded single models and weapon damage still need a repair order.
  function missing(u){
    const lost=u.reserve?u.max:u.max-u.remaining;
    return Math.max(1,Math.ceil(Math.max(0,u.points)*lost/(50*u.max)));
  }
  const cost=(s,u)=>s.operations?Math.max(1,missing(u)-discount(s,u.player)):0;
  const refit=(s,f)=>s.operations?Math.max(1,f.max-f.hull-discount(s,f.player)):0;
  function validate(s,view=false){
    const o=s.operations,fantasy=s.game==="tow";
    check(between(o.start,0,30)&&between(o.income,0,10)&&between(o.delay,1,3)&&
      (o.since===undefined||between(o.since,1,s.round)),fantasy?"Check starting RP, income and supply train delay.":"Check starting RP, income and convoy delay.");
    for(const w of s.worlds)check(sites.includes(w.site),(fantasy?"Unknown landmark at ":"Unknown site at ")+w.name+".");
    // Funds in transit are refundable. Include them in the upper bound a
    // player could have earned even if they held every depot from the start.
    const maximum=o.start+(s.round-(o.since??1))*(o.income+s.worlds.filter(w=>w.site==="depot").length);
    const balance=new Map(s.players.map(p=>[p.id,p.rp]));
    for(const p of s.players)check(view&&p.id!==s.viewer?p.rp===undefined:between(p.rp,0,maximum),"Invalid RP balance for "+p.name+".");
    const units=new Map();
    for(const u of s.units){
      check(u.reserve===undefined||typeof u.reserve==="boolean","Invalid reserve status for "+u.name+".");
      check(!u.reserve||u.remaining===0&&!u.damage,"Reserve troops must be off the board.");
      if(!u.remaining)check(u.world===player(s,u.player).home&&u.fleet===null,
        fantasy?"A depleted regiment must await reinforcements in its home province.":"A depleted unit must await dispatch at home.");
      units.set(u.id,u);
    }
    check(Array.isArray(s.convoys)&&s.convoys.length<=s.units.length,fantasy?"Invalid supply train list.":"Invalid convoy list.");
    const assigned=new Set();
    for(const c of s.convoys){
      const u=units.get(c?.unit);
      check(u&&!u.remaining&&!assigned.has(u.id),fantasy?"Send each reserve or destroyed regiment only once.":"Dispatch each reserve or destroyed unit only once.");
      assigned.add(u.id);
      // Delayed convoys keep their original date and paid price even if a
      // destination falls, the recipient moves or a forge changes hands.
      check(world(s,c.world)&&(c.fleet===null||ship(s,c.fleet)?.player===u.player),
        "Invalid destination for "+u.name+".");
      if(c.route!==undefined){
        const road=c.route;
        check(fantasy&&Array.isArray(road)&&road.length>0&&road.length<=s.worlds.length&&
          road[0]===player(s,u.player).home&&road.at(-1)===c.world&&new Set(road).size===road.length&&
          road.every((id,i)=>world(s,id)&&(!i||s.links.some(pair=>pair.includes(road[i-1])&&pair.includes(id)))),
          "Invalid supply train route.");
      }
      check(between(c.arrival,(o.since??1)+o.delay,Math.min(s.round+o.delay,s.roundLimit)),
        fantasy?"Invalid supply train arrival date.":"Invalid convoy arrival date.");
      check(between(c.cost,Math.max(1,missing(u)-1),missing(u)),fantasy?"Invalid supply train cost.":"Invalid convoy cost.");
      const total=balance.get(u.player)+c.cost;
      check(total<=maximum,fantasy?"Invalid supply train balance.":"Invalid convoy balance.");
      balance.set(u.player,total);
    }
    return true;
  }

  function blocker(s,c,p){
    if(!secure(s,c.world,p))return s.game==="tow"?"Open a road from home and clear enemy troops from the field and settlement.":"Secure a route from home and clear hostile troops and fleets.";
    if(c.route){
      const open=connected(s,p);
      if(c.route.some(id=>!open.has(id)))return "Reopen the original supply road or recall the train and dispatch it again.";
    }
    if(c.fleet!==null){
      const f=ship(s,c.fleet);
      if(!f||f.player!==p||!f.hull||f.world!==c.world)return s.game==="tow"?"The receiving warband must be in this province with cohesion remaining.":"The receiving fleet must be operational and in orbit here.";
    }
    return "";
  }
  function affordable(p,price){
    check(p.rp>=price,"This order needs "+price+" RP. You have "+p.rp+".");
  }
  function order(s,a){
    const p=player(s,s.turn),u=squad(s,a.unit),fantasy=s.game==="tow";
    check(u?.player===s.turn,fantasy?"Choose one of your own regiments.":"Choose one of your own units.");
    const pending=s.convoys.find(c=>c.unit===a.unit);
    if(a.type==="recall"){
      check(pending,fantasy?"This regiment is not travelling with a supply train.":"This unit is not in transit.");
      return ()=>{
        s.convoys=s.convoys.filter(c=>c!==pending);
        p.rp+=pending.cost;
        log(s,u.name+" recalled. Refunded "+pending.cost+" RP.");
      };
    }
    check(!pending,fantasy?"This regiment is already on the road.":"This unit is already in transit.");
    check(!u.remaining,fantasy?"Only reserves and destroyed regiments can join a supply train.":"Only reserves and destroyed units can be dispatched.");
    const arrival=s.round+s.operations.delay;
    check(arrival<=s.roundLimit,fantasy?"The supply train would arrive after the campaign ends.":"The convoy would arrive after the campaign ends.");
    const c={unit:u.id,world:a.world,fleet:a.fleet??null,arrival,cost:cost(s,u)};
    const reason=blocker(s,c,p.id);
    check(!reason,reason);
    if(fantasy)c.route=route(s,c.world,p.id);
    affordable(p,c.cost);
    return ()=>{
      p.rp-=c.cost;
      s.convoys.push(c);
      const to=(c.fleet?ship(s,c.fleet).name+" at ":"")+world(s,c.world).name;
      log(s,u.name+(fantasy?" joined a supply train bound for ":" dispatched to ")+to+" for "+c.cost+" RP. Due in round "+arrival+".");
    };
  }
  function begin(s){
    const p=player(s,s.turn);
    if(s.round>(s.operations.since??1)){
      const amount=income(s,p.id);
      p.rp+=amount;
      log(s,p.name+" received "+amount+" RP. Balance "+p.rp+" RP.");
    }
    s.convoys=s.convoys.filter(c=>{
      const u=squad(s,c.unit);
      if(u.player!==p.id||c.arrival>s.round)return true;
      const reason=blocker(s,c,p.id);
      if(reason){
        log(s,u.name+" held outside "+world(s,c.world).name+". "+reason);
        return true;
      }
      delete u.reserve;
      u.remaining=u.max;
      u.damage=null;
      u.world=c.fleet?null:c.world;
      u.fleet=c.fleet;
      const destination=world(s,c.world).name;
      if(s.game==="tow"){
        const target=c.fleet?ship(s,c.fleet).name+" at "+destination:"the garrison at "+destination;
        log(s,u.name+" arrived at full strength and joined "+target+".");
      }else log(s,u.name+" arrived"+(c.fleet?" aboard "+ship(s,c.fleet).name:"")+" at "+destination+" at full strength.");
      return false;
    });
  }
  return {initialize,validate,secure,active,income,relay,bastion,cost,refit,affordable,blocker,order,begin,
    connected,route,passes,trains,raidThreshold,raid};
})();
if(typeof module!=="undefined")module.exports=CampaignLogistics;
