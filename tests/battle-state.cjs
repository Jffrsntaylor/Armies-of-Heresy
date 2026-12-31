"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const B = require("../battle-state.js");

const squad = {
  id:"platoon/command",key:"platoon",label:"First Company",max:4,
  report:{rules:["private reference"]},
  tracks:[
    {label:"Guardsman",count:2,wounds:1},
    {label:"Heavy Weapons Team",count:1,wounds:2},
    {label:"Commander",count:1,wounds:3}
  ]
};
const tank = {id:"russ",vehicle:true,max:1,tracks:[{label:"Leman Russ",count:1,wounds:1}]};
const health = (state,unit=squad) => Array.from({length:unit.max},(_,i) => B.health(unit,state,i));

test("new battles save only independent, JSON-safe state keyed by unit ID",()=>{
  const state = B.create("fifth",[squad,tank]);
  const empty = {status:[],done:[],damage:{}};
  assert.deepEqual(state,{
    game:"fifth",round:1,phase:"Movement",first:"own",side:"own",
    units:{[squad.id]:empty,[tank.id]:empty},orders:[]
  });
  const before = structuredClone(squad);
  B.toggle(squad,state,"Pinned");
  B.mark(squad,state);
  B.wound(squad,state,3,-1);
  assert.deepEqual(squad,before);
  assert.deepEqual(state.units[tank.id],empty);
  const saved = JSON.parse(JSON.stringify(state));
  assert.deepEqual(saved,state);
  assert.deepEqual(health(saved),[1,1,2,2]);
  assert.deepEqual(B.create("fifth",[squad]).units[squad.id],empty);
});

test("each edition completes both player turns before the next round, whoever goes first",()=>{
  for (const [game,sequence] of [
    ["fifth",["Movement","Shooting","Assault"]],
    ["hh",["Movement","Shooting","Assault"]],
    ["tow",["Strategy","Movement","Shooting","Combat"]]
  ]) for (const first of ["own","enemy"]) {
    const state = B.create(game,[],first);
    assert.deepEqual(B.phases(game),sequence);
    for (let round=1;round<=3;round++) {
      for (const side of [first,first === "own" ? "enemy" : "own"]) {
        for (const phase of sequence) {
          assert.deepEqual([state.round,state.side,state.phase],[round,side,phase]);
          B.advance(state);
        }
      }
    }
    assert.deepEqual([state.round,state.side,state.phase],[4,first,sequence[0]]);
  }
});

test("orders and phase markers last one player turn while manual statuses and wounds persist",()=>{
  const state = B.create("fifth",[squad,tank]);
  const row = state.units[squad.id];
  B.mark(squad,state);
  B.mark(squad,state);
  assert.deepEqual(row.done,[]);
  B.mark(squad,state);
  B.advance(state);
  B.toggle(squad,state,"Gone to ground");
  B.toggle(squad,state,"Falling back");
  B.toggle(squad,state,"Falling back");
  B.wound(squad,state,2,-1);
  B.mark(squad,state);
  B.mark(tank,state);
  state.orders.push({unit:squad.id,order:"Move! Move! Move!"});
  B.advance(state);
  assert.equal(state.orders.length,1);
  assert.deepEqual(row.done,["Movement","Shooting"]);
  B.advance(state);
  assert.deepEqual(state.orders,[]);
  assert.deepEqual(row.done,[]);
  assert.deepEqual(state.units[tank.id].done,[]);
  assert.deepEqual(row.status,["Gone to ground"]);
  assert.deepEqual(health(state),[1,1,1,3]);
});

test("individual wounds never spill onto another model or displace a casualty",()=>{
  const state = B.create("fifth",[squad]);
  B.wound(squad,state,2,-1);
  B.wound(squad,state,3,-2);
  assert.equal(B.remaining(squad,state),4);
  B.wound(squad,state,2,-8);
  assert.deepEqual(health(state),[1,1,0,1]);
  assert.deepEqual(state.units[squad.id].damage,{2:2,3:2});
  assert.equal(B.remaining(squad,state),3);
  B.wound(squad,state,2,1);
  B.wound(squad,state,3,9);
  assert.deepEqual(health(state),[1,1,1,3]);
  assert.deepEqual(state.units[squad.id].damage,{2:1});
  assert.equal(B.remaining(squad,state),4);
  for (const i of [-1,0.5,4,NaN]) {
    B.wound(squad,state,i,-1);
    assert.equal(B.health(squad,state,i),0);
  }
  assert.deepEqual(health(state),[1,1,1,3]);
});

test("quick losses follow troop order and restoration never heals a wounded survivor",()=>{
  const state = B.create("fifth",[squad]);
  B.wound(squad,state,3,-1);
  B.wound(squad,state,0,-1);
  B.adjust(squad,state,-1);
  assert.deepEqual(health(state),[0,0,2,2]);
  B.adjust(squad,state,-1);
  assert.deepEqual(health(state),[0,0,0,2]);
  B.adjust(squad,state,1);
  assert.deepEqual(health(state),[0,0,2,2]);
  B.adjust(squad,state,100);
  assert.deepEqual(health(state),[1,1,2,2]);
  assert.equal(B.remaining(squad,state),4);
});

test("zero survivors and Destroyed agree after manual toggling, casualties and healing",()=>{
  const state = B.create("fifth",[squad]);
  const row = state.units[squad.id];
  B.toggle(squad,state,"In reserve");
  B.adjust(squad,state,-20);
  B.adjust(squad,state,-1);
  assert.deepEqual(row.status,["In reserve","Destroyed"]);
  assert.equal(B.remaining(squad,state),0);
  B.wound(squad,state,3,1);
  assert.deepEqual(health(state),[0,0,0,1]);
  assert.deepEqual(row.status,["In reserve"]);
  B.wound(squad,state,3,-1);
  assert.deepEqual(row.status,["In reserve","Destroyed"]);
  B.adjust(squad,state,1);
  assert.deepEqual(health(state),[0,0,0,3]);
  assert.deepEqual(row.status,["In reserve"]);
  B.toggle(squad,state,"Destroyed");
  assert.equal(B.remaining(squad,state),0);
  B.toggle(squad,state,"Destroyed");
  assert.deepEqual(row.status,["In reserve"]);
  assert.deepEqual(row.damage,{});
  assert.equal(B.remaining(squad,state),4);
});

test("vehicle damage persists across turns and can be removed independently",()=>{
  const state = B.create("fifth",[tank]);
  const damage = ["Shaken","Stunned","Weapon destroyed","Immobilised"];
  for (const label of damage) B.toggle(tank,state,label);
  B.wound(tank,state,0,-1);
  for (let i=0;i<6;i++) B.advance(state);
  assert.deepEqual(state.units[tank.id].status,[...damage,"Destroyed"]);
  B.toggle(tank,state,"Destroyed");
  B.toggle(tank,state,"Shaken");
  assert.deepEqual(state.units[tank.id].status,damage.slice(1));
  assert.equal(B.remaining(tank,state),1);
});

// Build a real two-platoon list. Chenkov need not be in the Conscripts'
// own platoon and the player may have renamed the squad.
function waveBattle({first="own",officer=true,upgrade=true}={}) {
  const A = require("../engine.js");
  const U = require("../battle-units.js");
  global.window ??= {catalogues:{}};
  require(process.env.PUBLIC_BUILD ? "../dist/site/data/fifth.js" : "../data/fifth.js");
  const db = window.catalogues.fifth;
  const guard = db.factions.find(f=>f.name === "Imperial Guard");
  const id = guard.units.find(i=>db.nodes[i].name === "Infantry Platoon");
  const platoon = key => ({id,key,faction:guard.id,choices:{},loadoutVersion:2});
  const firstPlatoon = platoon("a"), secondPlatoon = platoon("b");
  function select(unit,name,count=1) {
    for (const c of A.evaluate(db,unit).chosen) {
      const option = A.options(db,c.n,c.path,unit.choices).find(o=>o.n.name === name);
      if (!option) continue;
      A.setQty(db,unit,option.path,count);
      return option.path;
    }
    assert.fail("Missing " + name);
  }
  if (officer) select(firstPlatoon,"Commander Chenkov");
  const path = select(secondPlatoon,"Conscripts");
  secondPlatoon.squadNames = {[path]:"The Replacements"};
  select(secondPlatoon,"Conscript",35);
  if (upgrade) select(secondPlatoon,"Send in the Next Wave");
  const units = U.build(db,{units:[firstPlatoon,secondPlatoon]});
  const state = B.create("fifth",units,first);
  const recruits = units.find(u=>u.label === "The Replacements");
  return {units,state,recruits,command:units[0]};
}

function noWave(u,units,state,pattern) {
  const before = structuredClone(state);
  const reason = B.waveReason(u,units,state);
  assert.match(reason,pattern);
  assert.equal(B.wave(u,units,state),reason);
  assert.deepEqual(state,before);
}

test("only upgraded fifth edition Conscripts with Chenkov in the original army qualify",()=>{
  const {units,state,recruits,command} = waveBattle();
  assert.equal(B.canWave(recruits,units,state),true);
  assert.equal(B.canWave(command,units,state),false);
  noWave(recruits,units,state,/destroyed/);
  B.toggle(command,state,"Destroyed");
  assert.equal(B.canWave(recruits,units,state),true);
  state.game = "hh";
  assert.equal(B.canWave(recruits,units,state),false);
  for (const options of [{officer:false},{upgrade:false}]) {
    const b = waveBattle(options);
    assert.equal(B.canWave(b.recruits,b.units,b.state),false);
    noWave(b.recruits,b.units,b.state,/Chenkov/);
  }
});

test("the next own Movement is the only arrival window, for either turn order and any loss phase",()=>{
  for (const first of ["own","enemy"]) for (const side of ["own","enemy"]) {
    const {units,recruits,command,state:initial} = waveBattle({first});
    for (const phase of B.phases("fifth")) {
      const state = structuredClone(initial);
      while (state.phase !== phase || state.side !== side) B.advance(state);
      B.toggle(command,state,"Destroyed");
      B.toggle(recruits,state,"Pinned");
      B.adjust(recruits,state,-34);
      B.wound(recruits,state,34,-1);
      assert.deepEqual(state.units[recruits.id].destroyedAt,{round:1,side});
      const due = first === "enemy" && side === "enemy" ? 1 : 2;
      do {
        noWave(recruits,units,state,new RegExp("round " + due));
        B.advance(state);
      } while (state.side !== "own" || state.phase !== "Movement");
      assert.equal(state.round,due);
      const resumed = JSON.parse(JSON.stringify(state));
      B.adjust(recruits,resumed,-1); // redundant casualty must not postpone the return
      B.mark(recruits,resumed);
      assert.equal(B.waveReason(recruits,units,resumed),"");
      assert.equal(B.wave(recruits,units,resumed),"");
      assert.deepEqual(resumed.units[recruits.id],{status:[],done:[],damage:{}});
      assert.equal(B.remaining(recruits,resumed),35);
      assert.equal(B.remaining(command,resumed),0);
      noWave(recruits,units,resumed,/destroyed/);
      B.advance(state);
      noWave(recruits,units,state,/missed/);
      for (let i=0;i<5;i++) B.advance(state);
      noWave(recruits,units,state,/missed/);
    }
  }
});

test("voluntary removal, repeated waves, and correcting a casualty reset the return timing",()=>{
  const {units,recruits,state} = waveBattle();
  for (let wave=0;wave<2;wave++) {
    B.toggle(recruits,state,"Destroyed");
    noWave(recruits,units,state,/next Movement/);
    for (let i=0;i<6;i++) B.advance(state);
    assert.equal(B.wave(recruits,units,state),"");
  }
  B.toggle(recruits,state,"Destroyed");
  B.adjust(recruits,state,1);
  assert.equal(state.units[recruits.id].destroyedAt,undefined);
  for (let i=0;i<6;i++) B.advance(state);
  B.adjust(recruits,state,-1);
  noWave(recruits,units,state,/next Movement/);
  delete state.units[recruits.id].destroyedAt;
  noWave(recruits,units,state,/manually/);
  B.toggle(recruits,state,"Destroyed");
  assert.equal(B.remaining(recruits,state),35);
});
