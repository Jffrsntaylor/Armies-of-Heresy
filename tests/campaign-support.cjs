"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const S=require("../campaign-state.js"),D=require("../campaign-data.js"),H=require("../campaign-support.js");
global.window={catalogues:{}};
require((process.env.PUBLIC_BUILD?"../dist/site/data/":"../data/")+"fifth.js");
const {fifth}=window.catalogues;
const end={type:"end"};
const attack={type:"ground",world:"w1",enemy:"p1",own:0,other:5};
const fire={type:"strike",kind:"salvo",fleet:"p0f0",enemy:"p1"};
function draft(){
  const c=D.preset(fifth,"fifth");H.defaults(c);
  c.fleets[1].world="w3";
  c.worlds[1].relic="The Ninth Bell";
  c.worlds[1].bearer="p0u4";
  for(const u of c.units.filter(u=>u.player==="p0"))D.place(u,"w1");
  return c;
}
function play(s,...orders){
  for(const a of orders){
    const before=JSON.stringify(s);
    assert.equal(S.error(s,a),"");
    s=S.apply(s,a);
    assert.equal(S.validate(JSON.parse(JSON.stringify(s))),true);
    assert.notEqual(JSON.stringify(s),before);
  }
  return s;
}
test("Fire missions consume RP and AP once. Every D6 face affects the next eligible battle.",()=>{
  for(const [i,points] of [0,1,1,2,2,4].entries()){
    const s=S.create(draft()),fired=play(s,{...fire,die:i+1});
    assert.equal(fired.players[0].rp,5);assert.equal(fired.ap,4);
    assert.equal(S.ground(fired,"w1","p1").ownBonus,points+2);
    assert.throws(()=>S.apply(fired,fire),/already fired/);
    assert.equal(fired.strikes.length,points?1:0);
    const done=play(fired,attack);
    assert.equal(done.worlds[1].owner,i===5?"p0":"p1");
    assert.equal(done.strikes.length,0);
    assert.equal(play(done,end).fleets[0].fired,undefined);
    assert.equal(s.players[0].rp,6);
  }
});
test("Firing requires orbit, a reachable ground fight, valid dice and funds",()=>{
  for(const [change,reason] of [
    [s=>s.fleets[1].world="w1",/hostile ships/],
    [s=>s.players[0].rp=0,/RP/],
    [s=>s.ap=1,/orders/],
    [s=>s.fleets[0].hull=0,/operational/]
  ]){
    const s=S.create(draft());change(s);
    assert.throws(()=>S.apply(s,fire),reason);
  }
  const s=S.create(draft());
  for(const die of [0,-1,1.5,"4",7])assert.throws(()=>S.apply(s,{...fire,die}),/D6/);
  assert.throws(()=>S.apply(s,{...fire,kind:"precision",die:3}),/D6/);
  const c=draft();for(const u of c.units.filter(u=>u.player==="p0"))D.place(u,"w0");
  assert.throws(()=>S.apply(S.create(c),fire),/troops/);
});
test("A standard can change hands after a wipe and moves with the recovered crew",()=>{
  for(const attrition of [true,false]){
    const c=draft();c.attrition=attrition;
    const start=S.create(c),relic=start.relics[0].id;
    assert.equal(H.morale(start,S.ground(start,"w1","p1")).own,"The Ninth Bell");
    const won=play(start,{...attack,own:8,losses:[{id:"p0u4",remaining:0}]});
    assert.deepEqual(H.relics(won)[0],{unit:null,world:"w1",id:relic,name:"The Ninth Bell"});
    const recovered=play(won,{type:"recover",unit:"p0u5",relic});
    const passed=play(recovered,{type:"pass-relic",unit:"p0u2",relic});
    const sailed=play(passed,{type:"embark",fleet:"p0f0",units:["p0u2"]},{type:"move",fleet:"p0f0",to:"w0"});
    assert.equal(H.relics(sailed)[0].world,"w0");
    assert.throws(()=>S.apply({...sailed,ap:1},{type:"pass-relic",unit:"p0u3",relic}),/same surface/);
    assert.equal(H.morale(sailed,S.ground(sailed,"w1","p1")).own,"");
  }
});
test("The enemy may capture a dropped relic only after opening the route to its shrine",()=>{
  const c=draft();c.links.push(["w1","w3"]);
  const lost=play(S.create(c),{...attack,losses:[{id:"p0u4",remaining:0}]});
  const recover={type:"recover",unit:"p1u0",relic:"r-w1"};
  assert.throws(()=>S.apply(play(lost,end),recover),/Secure/);
  const captured=play(lost,{type:"move",fleet:"p0f0",to:"w0"},end,recover);
  assert.equal(captured.relics[0].unit,"p1u0");
  assert.throws(()=>S.apply(captured,recover),/already carries/);
});
test("Reject forged strike, site, duplicate carrier and invalid relic records",()=>{
  const c=draft();c.worlds[2].site="shrine";
  const s=play(S.create(c),{...fire,die:5});
  for(const change of [
    v=>v.strikes[0].bonus=20,v=>v.strikes[0].fleet="p1f0",v=>v.strikes[0].die=0,
    v=>v.strikes.push(v.strikes[0]),v=>v.worlds[0].site="other",v=>v.relics[0].name=" ",
    v=>Object.assign(v.relics[1],{unit:"p0u4",world:null}),v=>v.relics[0].world="w3",
    v=>v.relics[1].id="r-w1",v=>v.relics[0].unit="missing"
  ]){
    const corrupted=structuredClone(s);change(corrupted);assert.throws(()=>S.validate(corrupted));
  }
});
