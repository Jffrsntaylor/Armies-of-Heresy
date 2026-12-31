"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const A=require("../engine.js");
const B=require("../battle-units.js");
const S=require("../battle-state.js");
const O=require("../battle-orders.js");
const R=require("../references.js");
global.window={catalogues:{}};
require(process.env.PUBLIC_BUILD?"../dist/site/data/fifth.js":"../data/fifth.js");
const db=window.catalogues.fifth,guard=db.factions.find(f=>f.name==="Imperial Guard");
const command="Company Command Squad",platoon="Infantry Platoon",vets="Veteran Squad";
const back="Get Back in the Fight!", rank="First Rank, FIRE! Second Rank, FIRE!", move="Move! Move! Move!";
const fire="Fire on my Target!", incoming="Incoming!", bring="Bring it Down!";

function choice(root,option){
  const id=guard.units.find(i=>db.nodes[i].name===root);
  const u={id,faction:guard.id,choices:{},loadoutVersion:2};
  if(option){
    for(const c of A.evaluate(db,u).chosen){
      const pick=A.options(db,c.n,c.path,u.choices).find(o=>o.n.name===option);
      if(pick){
        A.setQty(db,u,pick.path,1);
        return u;
      }
    }
    assert.fail(option);
  }
  return u;
}
function battle(...purchases){
  const units=B.build(db,{units:purchases.map((u,i)=>({...u,key:"u"+i}))});
  const state=S.create("fifth",units);
  S.advance(state);
  return {units,state};
}
function blocked(state,officer,target,order,pattern){
  const copy=structuredClone(state);
  const message=O.reason(officer,target,order,state);
  assert.match(message,pattern);
  assert.equal(O.issue(officer,target,order,"pass",state),message);
  assert.deepEqual(state,copy);
}

test("all seven Guard leaders match the linked codex menus before and after reference hydration",()=>{
  const junior=[rank,incoming,move],senior=[bring,fire,back,...junior];
  const cases=[
    [command,"Company Commander",12,2,senior],
    [command,"Colonel 'Iron Hand' Straken",12,2,senior],
    [command,"Lord Castellan Creed",24,4,[...senior,"For the Honour of Cadia!"]],
    [platoon,"Platoon Commander",6,1,junior],
    [platoon,"Commander Chenkov",12,2,[back,move]],
    [platoon,"Captain Al'rahem",12,2,[bring,rank,"Like the Wind!"]],
    [vets,"Sergeant Lukas Bastonne",0,1,[bring,fire,...junior]]
  ];
  const purchases=cases.map(([unit,name])=>choice(unit,name));
  const army={units:purchases.map((u,i)=>({...u,key:"officer"+i}))};
  const hydrated={...db,...structuredClone({rules:db.rules,profiles:db.profiles})};
  const refs=R.create(hydrated,"fifth");
  for(const source of [db,hydrated]){
    const entries=B.build(source,army);
    assert.equal(entries.filter(O.officer).length,7);
    for(const [i,[,name,range,limit,orders]] of cases.entries()){
      const unit=entries.find(u=>u.key==="officer"+i);
      assert.deepEqual(O.officer(unit),{name,range,limit,orders});
      assert.equal(O.rank(unit),[1,1,1,2,2,2,3][i]);
      const rule=unit.report.rules.find(r=>/^(Senior Officer|Junior Officer|Supreme Commander|Taskmaster|Desert Raider|It's Up to Us, Lads)$/.test(r.name));
      const owner=refs.resolve(rule.name,{force:guard.name}).item;
      assert.deepEqual(refs.links(owner.text,{owner,force:guard.name}).map(m=>m.entry.item)
        .filter(x=>x.order&&x.name!=="Orders").map(x=>x.name),orders);
    }
  }
});

test("officer eligibility uses active Guard rules and the leader’s own wound track",()=>{
  const {units:[leader,target,harker],state}=battle(choice(command),choice(vets),choice(vets,"Gunnery Sergeant 'Stonetooth' Harker"));
  assert.equal(O.officer(harker),null);
  assert.equal(O.rank(harker),0);
  assert.equal(O.officer({...leader,report:{...leader.report,rules:[{name:"Senior Officer",source:"Other army"}]}}),null);
  blocked(state,harker,target,rank,/officer/);
  state.game="hh";
  blocked(state,leader,target,rank,/fifth/);
  state.game="fifth";
  state.side="enemy";
  blocked(state,leader,target,rank,/your Shooting/);
  state.side="own";
  state.phase="Movement";
  blocked(state,leader,target,rank,/Shooting/);
  state.phase="Shooting";
  blocked(state,leader,target,"Like the Wind!",/cannot issue/);
  S.wound(leader,state,0,-1);
  S.wound(leader,state,4,-2);
  assert.equal(O.reason(leader,target,rank,state),"");
  S.wound(leader,state,4,-1);
  assert.equal(S.remaining(leader,state),3);
  assert.equal(O.remaining(leader,state),0);
  blocked(state,leader,target,rank,/Company Commander.*casualty/);
  S.wound(leader,state,4,1);
  assert.equal(O.remaining(leader,state),2);
});

test("orders reject spent, absent, embarked, ineligible and destroyed units without side effects",()=>{
  const {units:[leader,target,marbo,tank],state}=battle(choice(command),choice(vets),choice("Guardsman Marbo"),choice("Leman Russ Squadron"));
  for(const flag of ["In reserve","In combat","Gone to ground","Falling back","Pinned","Embarked","Destroyed"]){
    for(const u of [leader,target]){
      S.toggle(u,state,flag);
      blocked(state,leader,target,move,/./);
      S.toggle(u,state,flag);
    }
  }
  blocked(state,leader,tank,rank,/Vehicles/);
  blocked(state,leader,marbo,rank,/Loner/);
  blocked(state,leader,null,rank,/friendly/);
  for(const u of [leader,target]){
    S.mark(u,state);
    blocked(state,leader,target,rank,/shoot|shot/);
    S.mark(u,state);
  }
  assert.equal(O.reason(leader,target,move,state),"");
});

test("a surviving command Chimera lets its officer issue orders, never receive them aboard",()=>{
  const {units:[leader,chimera,target],state}=battle(choice(command,"Chimera (dedicated transport)"),choice(vets));
  assert.equal(leader.commandVehicle,chimera.id);
  S.toggle(leader,state,"Embarked");
  assert.equal(O.reason(leader,target,fire,state),"");
  blocked(state,leader,leader,fire,/Embarked/);
  S.toggle(chimera,state,"Destroyed");
  blocked(state,leader,target,fire,/mobile command/);
});

test("Bastonne can only order his veterans, including Incoming!",()=>{
  const {units:[leader,other],state}=battle(choice(vets,"Sergeant Lukas Bastonne"),choice(vets));
  blocked(state,leader,other,fire,/own squad/);
  assert.equal(O.issue(leader,leader,incoming,"pass",state),"");
  assert.deepEqual(state.units[leader.id].status,["Gone to ground"]);
  assert.deepEqual(state.units[leader.id].done,["Shooting"]);
  assert.equal(O.remaining(leader,state),0);
});

test("Get Back in the Fight! restores normal actions only on success",()=>{
  for(const flag of ["Falling back","Gone to ground","Pinned"]){
    const {units:[leader,a,b],state}=battle(choice(command),choice(vets),choice(vets));
    blocked(state,leader,a,back,/falling back/);
    for(const u of [a,b]){
      S.toggle(u,state,flag);
      blocked(state,leader,u,rank,/Get Back/);
    }
    assert.equal(O.issue(leader,a,back,"fail",state),"");
    assert.deepEqual(state.units[a.id].status,[flag]);
    assert.equal(O.issue(leader,b,back,"pass",state),"");
    assert.deepEqual(state.units[b.id].status,[]);
    assert.deepEqual(state.units[b.id].done,[]);
  }
});

test("an attempt consumes the officer’s allowance and excludes repeats even on failure",()=>{
  const {units:[leader,junior,a,b],state}=battle(choice(command),choice(platoon));
  assert(O.issue(leader,a,rank,"invalid",state));
  assert.equal(state.orders.length,0);
  assert.equal(O.issue(leader,a,rank,"fail",state),"");
  assert.deepEqual(state.orders,[{from:leader.id,to:a.id,order:rank,result:"fail",rank:1}]);
  assert.deepEqual(state.units[a.id].done,[]);
  assert.equal(O.remaining(leader,state),1);
  blocked(state,junior,a,move,/already received/);
  assert.equal(O.issue(leader,b,rank,"pass",state),"");
  assert.deepEqual(state.units[b.id].done,["Shooting"]);
  assert.deepEqual(state.units[leader.id].done,[]);
  blocked(state,leader,leader,move,/used all/);
  assert.equal(O.issue(junior,junior,move,"pass",state),"");
});

test("double 1 grants one immediate test-free pass, even on the last normal attempt",()=>{
  const {units:[leader,a,b],state}=battle(choice(platoon));
  assert.equal(O.issue(leader,a,rank,"double1",state),"");
  assert.equal(O.remaining(leader,state),1);
  assert(O.free(leader,state));
  assert.match(O.issue(leader,b,rank,"double6",state),/without a test/);
  assert.equal(state.orders.length,1);
  assert.equal(O.issue(leader,b,move,"pass",state),"");
  assert(!O.free(leader,state));
  assert.equal(O.remaining(leader,state),0);
  assert.deepEqual(state.units[a.id].done,["Shooting"]);
  assert.deepEqual(state.units[b.id].done,["Shooting"]);
});

test("command can pass voluntarily to platoons and then Bastonne, even on failed attempts",()=>{
  const {units:[leader,junior,a,b,second,c,,bastonne],state}=battle(
    choice(command),choice(platoon,"Commander Chenkov"),choice(platoon),choice(vets,"Sergeant Lukas Bastonne"));
  assert.equal(O.reason(bastonne,bastonne,rank,state),"");
  assert.equal(O.remaining(leader,state),2);
  assert.equal(O.issue(junior,a,move,"fail",state),"");
  assert.equal(O.remaining(leader,state),0);
  blocked(state,leader,b,rank,/before platoon/);
  assert.equal(O.issue(second,b,rank,"pass",state),"");
  assert.equal(O.remaining(junior,state),1);
  assert.equal(O.issue(bastonne,bastonne,rank,"fail",state),"");
  assert.deepEqual(state.orders.map(o=>o.rank),[2,2,3]);
  const resumed=JSON.parse(JSON.stringify(state));
  for(const u of [leader,junior]){
    blocked(resumed,u,c,move,/Bastonne/);
    assert.equal(O.remaining(u,resumed),0);
  }
  for(let i=0;i<6;i++)S.advance(resumed);
  assert.equal(O.remaining(leader,resumed),2);
  assert.equal(O.remaining(junior,resumed),2);
});

test("switching officer expires an unclaimed free order, double 6 stops all until turn rollover",()=>{
  const {units:[leader,other,junior,a,b],state}=battle(choice(command),choice(command),choice(platoon));
  assert.equal(O.issue(leader,a,rank,"double1",state),"");
  assert.equal(O.remaining(leader,state),2);
  assert(!O.free(other,state));
  assert.equal(O.issue(other,b,move,"pass",state),"");
  assert.equal(O.remaining(leader,state),1);
  assert.equal(O.issue(leader,leader,rank,"double6",state),"");
  assert.deepEqual(state.units[leader.id].done,[]);
  assert.equal(O.remaining(leader,state),0);
  blocked(state,junior,junior,rank,/Double 6/);
  for(let i=0;i<6;i++)S.advance(state);
  assert.equal(O.remaining(leader,state),2);
  assert.equal(O.reason(leader,a,rank,state),"");
});
