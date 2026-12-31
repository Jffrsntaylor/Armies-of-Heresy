"use strict";

// Fifth edition Imperial Guard, pp. 29–30, 36, 39, 57, 59, 61, 64–65.
// Look at the selected models and rule names. Neither the roster's custom
// labels nor the availability of downloaded rule text changes an officer.
const BattleOrders = (() => {
  const bring="Bring it Down!", fire="Fire on my Target!", back="Get Back in the Fight!";
  const volley="First Rank, FIRE! Second Rank, FIRE!", incoming="Incoming!", move="Move! Move! Move!";
  const platoon=[volley,incoming,move], company=[bring,fire,back,...platoon];
  const leaders=new Map([
    ["Company Commander",{rule:"Senior Officer",rank:1,range:12,limit:2,orders:company}],
    ["Colonel 'Iron Hand' Straken",{rule:"Senior Officer",rank:1,range:12,limit:2,orders:company}],
    ["Lord Castellan Creed",{rule:"Supreme Commander",rank:1,range:24,limit:4,orders:[...company,"For the Honour of Cadia!"]}],
    ["Platoon Commander",{rule:"Junior Officer",rank:2,range:6,limit:1,orders:platoon}],
    ["Commander Chenkov",{rule:"Taskmaster",rank:2,range:12,limit:2,orders:[back,move]}],
    ["Captain Al'rahem",{rule:"Desert Raider",rank:2,range:12,limit:2,orders:[bring,volley,"Like the Wind!"]}],
    ["Sergeant Lukas Bastonne",{rule:"It's Up to Us, Lads",rank:3,range:0,limit:1,orders:[bring,fire,...platoon]}]
  ]);

  const hasRule=(unit,name)=>unit.report?.rules?.some(r=>r.name===name&&r.source==="Imperial Guard");
  function authority(unit){
    if(!unit?.report||unit.vehicle||unit.report.squads)return null;
    for(const {name,type} of unit.report.profiles||[]){
      if(type!=="Unit"||!leaders.has(name))continue;
      const entry=leaders.get(name);
      if(hasRule(unit,entry.rule))return {name,...entry};
    }
    return null;
  }
  function officer(unit){
    const leader=authority(unit);
    if(!leader)return null;
    const {name,range,limit,orders}=leader;
    return {name,range,limit,orders:[...orders]};
  }
  const rank=unit=>authority(unit)?.rank||0;

  const record=(unit,state)=>state.units[unit.id]||{};
  const status=(unit,state)=>record(unit,state).status||[];
  const acted=(unit,state)=>record(unit,state).done?.includes("Shooting");
  const stopped=state=>state.orders.some(o=>o.result==="double6");
  // Starting a later rank voluntarily ends earlier ranks' opportunities.
  // A failed attempt counts. Previewing a target never advances the sequence.
  const superseded=(leader,state)=>state.orders.some(o=>o.rank>leader.rank);
  const down=["Gone to ground","Pinned","Falling back"];

  function lost(unit,state,leader){
    // Damage follows individual models in track order, including every
    // member of a repeated rank-and-file track before the officer.
    const damage=record(unit,state).damage;
    let index=0;
    for(const track of unit.tracks||[]){
      if(track.label===leader)return (damage?.[index]||0)>=track.wounds;
      index+=track.count;
    }
    return false;
  }

  // A double 1 grants an *immediate* free order to this officer only.
  // The test-free pass is still logged so that target cannot be used twice.
  function free(unit,state){
    const last=state.orders.at(-1);
    return last?.from===unit.id&&last.result==="double1";
  }
  function remaining(unit,state){
    const leader=authority(unit);
    if(!leader||state.game!=="fifth"||stopped(state)||superseded(leader,state)||status(unit,state).includes("Destroyed")||
       lost(unit,state,leader.name))return 0;
    let count=leader.limit;
    for(const [i,entry] of state.orders.entries()){
      if(entry.from!==unit.id)continue;
      const prior=state.orders[i-1];
      if(prior?.from!==unit.id||prior.result!=="double1")count--;
    }
    return Math.max(0,count)+(free(unit,state)?1:0);
  }

  function canCommandAboard(unit,state){
    if(!unit.commandVehicle)return hasRule(unit,"Mobile Command Vehicle");
    const transport=state.units[unit.commandVehicle];
    return !!transport&&!transport.status.some(s=>s==="Destroyed"||s==="In reserve");
  }

  // Range, sight lines and choice of enemy are checked at the table.
  function reason(unit,target,order,state){
    if(state.game!=="fifth")return "Orders require fifth edition.";
    if(state.side!=="own"||state.phase!=="Shooting")return "Issue orders in your Shooting phase.";
    if(stopped(state))return "Double 6 ended all orders for this phase.";
    const leader=authority(unit);
    if(!leader||!Object.hasOwn(state.units,unit.id))return "Choose an Imperial Guard officer.";
    if(!leader.orders.includes(order))return "This officer cannot issue that order.";
    if(superseded(leader,state))return state.orders.some(o=>o.rank===3)
      ?"Bastonne gives the final order. Other officers must go before him."
      :"Company orders must be given before platoon orders.";
    const from=status(unit,state);
    if(from.includes("Destroyed"))return "The command unit has been destroyed.";
    if(lost(unit,state,leader.name))return leader.name+" is a casualty.";
    if(from.includes("In reserve"))return "The officer is in reserve.";
    if(from.includes("In combat"))return "The officer is locked in combat.";
    if(from.some(s=>down.includes(s)))return "The officer is falling back or has gone to ground.";
    if(from.includes("Embarked")&&!canCommandAboard(unit,state))return "An embarked officer needs a mobile command vehicle.";
    if(acted(unit,state))return "Issue orders before the officer’s squad shoots or runs.";
    if(!remaining(unit,state))return "This officer has used all available orders.";
    if(!target||!Object.hasOwn(state.units,target.id))return "Choose a friendly unit.";
    if(!leader.range&&unit.id!==target.id)return "Bastonne can only order his own squad.";
    if(target.vehicle)return "Vehicles cannot receive orders.";
    const to=status(target,state);
    if(to.includes("Destroyed"))return "The target unit has been destroyed.";
    if(to.includes("In reserve"))return "The target unit is in reserve.";
    if(to.includes("Embarked"))return "Embarked units cannot receive orders.";
    if(hasRule(target,"Loner"))return "Marbo’s Loner rule automatically fails any order.";
    if(state.orders.some(o=>o.to===target.id))return "This unit already received an order this turn, even if it failed.";
    if(acted(target,state))return "This unit has already shot or run.";
    if(to.includes("In combat")&&order!=="For the Honour of Cadia!")return "A unit in combat cannot carry out this order.";
    const regroup=to.some(s=>down.includes(s));
    if(regroup&&order!==back)return "This unit needs Get Back in the Fight!";
    if(!regroup&&order===back)return "Choose a unit falling back, pinned or gone to ground.";
    return "";
  }

  function issue(unit,target,order,result,state){
    const blocked=reason(unit,target,order,state);
    if(blocked)return blocked;
    if(!["pass","fail","double1","double6"].includes(result))return "Choose the order test result.";
    if(free(unit,state)&&result!=="pass")return "The free order after double 1 passes without a test.";
    state.orders.push({from:unit.id,to:target.id,order,result,rank:rank(unit)});
    if(result==="pass"||result==="double1"){
      const entry=state.units[target.id];
      if(order===back){
        entry.status=entry.status.filter(s=>!down.includes(s));
      }else{
        entry.done.push("Shooting");
        if(order===incoming)entry.status.push("Gone to ground");
      }
    }
    return "";
  }
  return {officer,rank,reason,issue,remaining,free};
})();
if(typeof module!=="undefined")module.exports=BattleOrders;
