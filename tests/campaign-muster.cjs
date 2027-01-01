"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const D=require("../campaign-data.js");
const S=require("../campaign-state.js");
const H=require("../campaign-support.js");
const M=require("../campaign-muster.js");
const B=require("../battle-units.js");
const example=require("./codex-examples.cjs");
global.window={catalogues:{}};
for(const game of ["fifth","hh","tow"])
  require((process.env.PUBLIC_BUILD?"../dist/site/data/":"../data/")+game+".js");
const {fifth}=window.catalogues;
const save=s=>JSON.parse(JSON.stringify(s));
const units=(s,id)=>s.units.filter(u=>u.player===id);
const picked=roster=>({roster});
const guard=()=>example(fifth,"fifth");
function single(){
  const r=D.starter(fifth,"fifth",0);
  r.units=[r.units[2]];
  return r;
}
function vesper(){
  const c=D.preset(fifth,"fifth");
  H.defaults(c);
  c.name="The Vesper Run";c.actions=6;
  c.fleets[1].world="w3";c.links.push(["w1","w3"]);
  c.worlds[1].site="forge";c.worlds[2].site="shrine";
  const ours=units(c,"p0"),theirs=units(c,"p1");
  ours.at(-1).reserve=true;theirs.at(-1).reserve=true;
  c.worlds[2].relic="Banner of the Ninth";
  c.worlds[2].bearer=ours.find(u=>u.name==="Conscripts").id;
  D.place(theirs[1],null,c.fleets[1].id);
  return c;
}
function checkArmy(db,s,p){
  const army=units(s,p.id);
  const cards=B.build(db,p.roster).filter(c=>c.max>0);
  assert.deepEqual(army.map(u=>[u.source,u.name,u.max,u.points]),
    cards.map(c=>[c.id,c.label,c.max,c.report.cost]));
  assert.ok(army.every(u=>!u.damage&&u.remaining===(u.reserve?0:u.max)));
  return army.length;
}

test("Guest submissions keep tactical details without passing personal codex or book data to the room",()=>{
  const r={format:"armies/v1",...guard(),books:["PRIVATE"],ocr:{pages:["PRIVATE"]},library:"PRIVATE"};
  r.codex.notes="PRIVATE";
  r.units[2].inscriptions[""].alias="PRIVATE";
  r.units[2].profiles=["PRIVATE"];
  r.units[2].extras.push({name:"Local adjustment",cost:-5,qty:2,notes:"PRIVATE"});
  const original=save(r);
  const clean=M.file(fifth,"fifth",r);
  assert.deepEqual(M.prepare(fifth,"fifth",clean),clean);
  assert.equal(clean.units[2].loadoutVersion,3);
  assert.deepEqual(clean.units[2].extras,[{name:"Local adjustment",qty:2,cost:-5}]);
  assert.deepEqual(clean.units[1].squadNames,r.units[1].squadNames);
  assert.deepEqual(clean.units[1].choices,r.units[1].choices);
  const preview=M.describe(fifth,"fifth",clean,true);
  assert.deepEqual(M.describe(fifth,"fifth",r),{points:1240,units:9,factions:"Imperial Guard"});
  assert.equal(preview.cards.length,9);
  assert.deepEqual(preview.cards.find(c=>c.name==="Winter Levy"),{name:"Winter Levy",points:155,max:20});
  assert.ok(preview.cards.some(c=>/Pask/.test(c.name)));
  const s=M.apply(fifth,S.create(D.preset(fifth,"fifth")),[null,picked(r)]);
  assert.deepEqual(s.players[1].roster,clean);
  assert.doesNotMatch(JSON.stringify({clean,preview,s}),/PRIVATE|codex|inscriptions|profiles|books|ocr|notes/i);
  assert.deepEqual(r,original);
});

test("Incompatible or malformed submissions fail without echoing private file content",()=>{
  for(const file of [null,[],"PRIVATE",guard(),{format:"campaign/v1",...guard()}])
    assert.throws(()=>M.file(fifth,"fifth",file),/army\.json/);
  for(const change of [
    r=>r.game="hh",r=>r.side="Loyalist",r=>r.key="__proto__",r=>r.name=" ",r=>r.limit=0,
    r=>r.forces=[],r=>r.forces.push(r.forces[0]),r=>r.forces.push("PRIVATE"),
    r=>r.units=[],r=>r.units=Array(1001).fill(r.units[0]),r=>r.units[0]=null,
    (_,u)=>u.key="constructor",(_,u)=>u.id="PRIVATE",(_,u)=>u.faction="PRIVATE",
    (r,u)=>u.key=r.units[1].key,(_,u)=>u.choices=null,(_,u)=>u.choices["/PRIVATE"]=1,
    (_,u)=>u.choices[Object.keys(u.choices)[0]]=999999,(_,u)=>u.choices[Object.keys(u.choices)[0]]=-1,
    (_,u)=>u.squadNames={"/PRIVATE":"Unknown squad"},(_,u)=>u.loadoutVersion=99,
    (_,u)=>u.extras=[{name:"PRIVATE",qty:1,cost:1.5}],(_,u)=>u.extras=[{name:"PRIVATE",qty:0,cost:5}]
  ]){
    const r=guard();
    change(r,r.units[0]);
    assert.throws(()=>M.file(fifth,"fifth",{format:"armies/v1",...r}),e=>!e.message.includes("PRIVATE"),String(change));
  }
});

test("Legacy Guard exports migrate once while corrupt equipment counts fail before migration",()=>{
  const r=D.starter(fifth,"fifth",0);
  for(const u of r.units)delete u.loadoutVersion;
  const upgraded=M.prepare(fifth,"fifth",r);
  assert.ok(upgraded.units.every(u=>u.loadoutVersion===3));
  assert.deepEqual(M.prepare(fifth,"fifth",upgraded),upgraded);
  const choices=r.units[0].choices,key=Object.keys(choices)[0];
  for(const qty of [-1,999999]){
    choices[key]=qty;
    assert.throws(()=>M.prepare(fifth,"fifth",r),/quantities/);
  }
});

test("Accepting the host's deployment preserves omitted units, names and other seats",()=>{
  const c=D.preset(fifth,"fifth");
  const removed=c.units.splice(1,1)[0];
  c.players[0].omitted=[removed.source];
  c.players[1].name="Admiral Ilex";
  const s=S.create(c),before=save(s);
  const accepted=M.apply(fifth,s,[{keep:true},null]);
  assert.deepEqual(accepted,s);
  accepted.units[0].name="Changed elsewhere";
  const choice=picked(guard()),proposal=M.apply(fifth,s,[{keep:true},choice]);
  assert.deepEqual(proposal.players[0],s.players[0]);
  assert.deepEqual(units(proposal,"p0"),units(s,"p0"));
  assert.equal(proposal.players[1].name,"Admiral Ilex");
  choice.roster.units[1].squadNames={};
  assert.deepEqual(proposal.players[1].roster.units[1].squadNames,guard().units[1].squadNames);
  const swapped=M.apply(fifth,s,[picked(guard()),null]);
  assert.deepEqual(swapped.players[0].omitted,[]);
  assert.equal(swapped.players[0].name,guard().name);
  assert.equal(checkArmy(fifth,swapped,swapped.players[0]),9);
  assert.deepEqual(s,before);
});

test("Invalid seat requests and changes after the first order are blocked",()=>{
  const s=S.create(D.preset(fifth,"fifth"));
  for(const list of [{},[null,null,null],[false],[{}],[{keep:false}],[{keep:true,roster:guard()}],
    [{keep:true,note:"PRIVATE"}],[picked(null)],[picked(guard()),picked({})]])
    assert.throws(()=>M.apply(fifth,s,list));
  const fought=S.apply(s,{type:"space",fleet:"p0f0",enemy:"p1f0",tactic:"broadside",counter:"screen",die:6,other:1});
  for(const played of [fought,S.apply(s,{type:"end"}),{...s,encounter:{}}]){
    assert.equal(M.fresh(played),false);
    assert.throws(()=>M.apply(fifth,played,[null,picked(guard())]),/play begins/);
  }
  assert.equal(M.fresh(s),true);
});

for(const [game,db] of Object.entries(window.catalogues)){
  for(const mode of ["conquest","boarding","defence"])test(game+" launches "+mode+" with two custom armies",()=>{
    const c=D.preset(db,game);
    D.setMode(c,mode);H.defaults(c);
    const s=S.create(c);
    const r=example(db,game);
    const preview=M.describe(db,game,r);
    if(game==="hh")assert.equal(preview.factions,"Blood Angels + Solar Auxilia");
    const launched=save(M.apply(db,s,[picked(r),picked(r)]));
    assert.equal(S.validate(launched),true);
    assert.equal(M.fresh(launched),true);
    for(const p of launched.players){
      assert.equal(checkArmy(db,launched,p),preview.units);
      assert.equal(units(launched,p.id).reduce((n,u)=>n+u.points,0),preview.points);
    }
    if(mode==="defence"){
      assert.ok(units(launched,"p0").some(u=>u.world===s.capital));
      assert.ok(units(launched,"p1").some(u=>u.fleet==="p1f0"));
    }else{
      const order=mode==="boarding"?{type:"board",deck:"bridge",own:2,other:1}:
        {type:"space",tactic:"broadside",counter:"screen",die:6,other:1};
      assert.equal(S.validate(S.apply(launched,{...order,fleet:"p0f0",enemy:"p1f0"})),true);
    }
  });
}

test("Vesper's named Conscripts retain their banner, Pask remains in reserve and the guest keeps a ship detachment",()=>{
  const s=S.create(vesper());
  s.log.push({round:1,player:s.turn,text:"Mission briefing."});
  const before=save(s);
  const r=guard();r.units.reverse();
  const next=M.apply(fifth,s,[picked(r),picked(r)]);
  assert.equal(S.validate(save(next)),true);
  const ours=units(next,"p0"),theirs=units(next,"p1");
  assert.equal(next.relics[0].unit,ours.find(u=>u.name==="Winter Levy").id);
  const reserve=ours.find(u=>u.reserve);
  assert.match(reserve.name,/Pask/);
  assert.deepEqual([reserve.remaining,reserve.world,reserve.fleet],[0,"w0",null]);
  assert.equal(theirs.filter(u=>u.reserve).length,1);
  assert.equal(theirs.filter(u=>u.fleet==="p1f0").length,1);
  assert.equal(theirs.filter(u=>u.world==="w1").length,theirs.length-2);
  assert.deepEqual(s,before);
});

test("A one-unit force stays deployed, unused relics return to their shrines",()=>{
  const c=vesper();
  c.worlds[4].site="shrine";c.worlds[4].bearer=c.units[0].id;
  const next=M.apply(fifth,S.create(c),[picked(single()),picked(single())]);
  assert.equal(next.units.length,2);
  assert.equal(next.units[0].fleet,"p0f0");
  assert.equal(next.units[1].world,"w1");
  assert.ok(next.units.every(u=>u.remaining));
  assert.equal(next.relics.filter(r=>r.unit===next.units[0].id).length,1);
  const returned=next.relics.find(r=>!r.unit);
  assert.equal(returned.id,"r-"+returned.world);
});

test("Four seats retain multiple fleets and a non-host defender can bring one capital garrison",()=>{
  const c=D.preset(fifth,"fifth");
  for(let i=0;i<2;i++)D.addPlayer(fifth,c,D.starter(fifth,"fifth",i));
  c.fleets.push(D.fleet(c.players[0],1));
  D.setMode(c,"defence","p2","w5");
  const s=S.create(c);
  const next=M.apply(fifth,s,[picked(guard()),null,picked(single()),picked(single())]);
  assert.deepEqual(next.players[1],s.players[1]);
  assert.deepEqual(next.fleets,s.fleets);
  assert.deepEqual(new Set(units(next,"p0").map(u=>u.fleet)),new Set(["p0f0","p0f1"]));
  assert.equal(units(next,"p2")[0].world,"w5");
  assert.equal(units(next,"p3")[0].fleet,"p3f0");
});

test("All supported army catalogues field every purchase in a live seat",()=>{
  let lists=0,cards=0;
  for(const [game,db] of Object.entries(window.catalogues)){
    const s=S.create(D.preset(db,game));
    for(const f of db.factions){
      const entries=f.units.map((id,i)=>({id,key:"u"+i,faction:f.id,choices:{},extras:[],loadoutVersion:3}));
      const r={game,units:entries,key:"sample",name:f.name,forces:[f.id],side:f.side||"Loyalist",limit:999999};
      const next=M.apply(db,s,[null,picked(r)]);
      assert.equal(next.players[1].roster.units.length,entries.length);
      cards+=checkArmy(db,next,next.players[1]);
      lists++;
    }
  }
  assert.equal(lists,98);
  assert.equal(cards,4997);
});

test("The draft counts each deployed card and reserve, excludes omitted units and never charges for fleets",()=>{
  const c=vesper(),army=units(c,"p0");
  c.fleets.push(D.fleet(c.players[0],1));
  const reserve=army.find(u=>u.reserve);
  assert.equal(M.points(c,0),755);
  assert.equal(M.problem(c,0),"");
  c.pointsLimit=755-reserve.points;
  assert.match(M.problem(c,0),/limit/);
  reserve.omitted=true;
  assert.equal(M.problem(c,0),"");
  assert.equal(M.points(c,0),c.pointsLimit);
  assert.equal(Object.hasOwn(M.deployment(c,0).units,reserve.id),false);
  c.units=c.units.filter(u=>!u.omitted);
  c.players[0].omitted=[reserve.source];
  const s=S.create(c),ready={keep:true,ready:true,deployment:M.deployment(s,0)};
  assert.deepEqual(M.apply(fifth,s,[ready]),s);
  assert.equal(M.points(s,0),c.pointsLimit);
});

test("Budget validation covers placeholders, custom points and the exact limit without trusting submitted totals",()=>{
  const s=S.create(vesper());
  const r=guard();
  r.limit=1;r.points=0;r.units[2].extras.push({name:"Fuel",qty:2,cost:5});
  const offer=picked(r);
  for(const limit of [undefined,0,1260,999999]){
    s.pointsLimit=limit;
    const next=M.apply(fifth,s,[null,{...offer,ready:true}]);
    assert.equal(M.points(next,1),1260);
    assert.equal(M.problem(next,1),"");
  }
  s.pointsLimit=1259;
  for(const choice of [offer,{...offer,ready:false},{...offer,ready:true}])
    assert.throws(()=>M.apply(fifth,s,[null,choice]),/limit by 1/);
  s.pointsLimit=70;
  assert.match(M.problem(s,0),/limit/);
  assert.deepEqual(M.apply(fifth,s,[null,{keep:true,ready:false}]),s);
  assert.throws(()=>M.apply(fifth,s,[{keep:true,ready:true}]),/limit/);
  const accepted=M.apply(fifth,s,[{...picked(single()),ready:true},null]);
  assert.equal(M.points(accepted,0),70);
  assert.equal(M.problem(accepted,0),"");
  assert.match(M.problem(accepted,1),/limit/);
  for(const invalid of [-1,"1250",null,0.5,1000000,NaN,Infinity,false,[]]){
    s.pointsLimit=invalid;
    assert.match(M.problem(s,0),/limit/);
    assert.throws(()=>M.apply(fifth,s,[null,null]),/limit/);
  }
});

test("A deployment is a complete map of the player's own pieces, with no powers to change strength or ownership",()=>{
  const s=S.create(vesper()),before=save(s);
  const original=M.deployment(s,0);
  assert.deepEqual(original.fleets,{p0f0:"w1"});
  assert.equal(original.units.p0u6,"reserve");
  assert.equal(original.units.p0u4,"fleet/p0f0");
  const post=deployment=>M.apply(fifth,s,[{keep:true,deployment,ready:false}]);
  for(const malformed of [null,[],{},[original],{...original,player:"p1"},
    {...original,units:[]},{...original,units:null},{...original,fleets:null}])
    assert.throws(()=>post(malformed));
  for(const edit of [
    d=>delete d.units.p0u1,d=>delete d.fleets.p0f0,d=>d.units.p1u0="world/w2",d=>d.fleets.p1f0="w4",
    d=>{delete d.units.p0u1;d.units.p1u0="world/w3";},
    d=>{delete d.fleets.p0f0;d.fleets.p1f0="w3";},
    d=>d.units.p0u1="fleet/p1f0",d=>d.units.p0u1="fleet/p0f0/extra",d=>d.units.p0u1="world/w99",
    d=>d.units.p0u1="world/w3/fleet/p0f0",d=>d.units.p0u1="omit",d=>d.units.p0u1="w3",
    d=>d.units.p0u1=null,d=>d.units.p0u1=["reserve"],d=>d.units.p0u1={world:"w2",remaining:999},
    d=>d.fleets.p0f0="world/w2",d=>d.fleets.p0f0=["w2"],d=>d.fleets.p0f0="w99",
    d=>d.units.p0u4="reserve",d=>d.units=Object.fromEntries([...Object.entries(d.units),["__proto__","w1"]])
  ]){
    const d=save(original);edit(d);
    assert.throws(()=>post(d),String(edit));
  }
  for(const submission of [{keep:true,ready:1},{keep:true,ready:null},{keep:true,ready:"true"},
    {ready:true},{keep:false,roster:guard()},{deployment:original},{keep:true,owner:"p1"}])
    assert.throws(()=>M.apply(fifth,s,[submission]));
  assert.deepEqual(s,before);
  assert.throws(()=>M.apply(fifth,S.apply(s,{type:"end"}),[{keep:true,deployment:original}]),/play begins/);
  assert.throws(()=>M.apply(fifth,S.create(D.preset(fifth,"fifth")),[{keep:true,deployment:original}]),/operations/);
});

test("Vesper deployment preserves the relic, other commander, map and strength when reseating the reserve",()=>{
  const s=S.create(vesper()),before=save(s);
  const d=M.deployment(s,0);
  d.fleets.p0f0="w2";
  d.units.p0u1="reserve";d.units.p0u4="world/w3";d.units.p0u6="fleet/p0f0";
  const next=M.apply(fifth,s,[{keep:true,deployment:d,ready:true}]);
  assert.deepEqual(s,before);
  assert.deepEqual(M.deployment(next,0),d);
  assert.deepEqual(M.deployment(next,1),M.deployment(s,1));
  assert.deepEqual(units(next,"p1"),units(s,"p1"));
  for(const field of ["players","worlds","relics","log","links","ap","turn"])
    assert.deepEqual(next[field],s[field]);
  assert.equal(next.units[1].remaining,0);
  assert.equal(next.units[1].world,"w0");
  assert.equal(next.units[6].remaining,next.units[6].max);
  assert.equal(next.units[6].reserve,undefined);
  assert.equal(next.units[6].world,null);
  assert.equal(next.relics[0].unit,next.units[4].id);
  assert.equal(M.points(next,0),M.points(s,0));
  assert.equal(M.fresh(next),true);
  assert.equal(S.validate(save(next)),true);
});

test("Four seats may edit independently while the defender keeps its capital and embarked units follow their own fleet",()=>{
  const c=D.preset(fifth,"fifth");
  for(let i=0;i<2;i++)D.addPlayer(fifth,c,D.starter(fifth,"fifth",i));
  c.fleets.push(D.fleet(c.players[3],1));
  D.setMode(c,"defence","p2","w5");
  c.worlds[5].owner="p0";
  assert.match(M.problem(c,2),/control/);
  c.worlds[5].owner="p2";
  const base=S.create(c),deploy=M.deployment(base,3);
  deploy.fleets.p3f0="w2";deploy.fleets.p3f1="w4";
  deploy.units.p3u0="fleet/p3f1";deploy.units.p3u1="world/w3";
  const guest={keep:true,deployment:deploy,ready:true};
  const initial=M.apply(fifth,base,[null,null,null,guest]);
  const resubmitted=M.apply(fifth,base,[picked(guard()),picked(single()),{keep:true,ready:true},guest]);
  assert.deepEqual(M.deployment(resubmitted,3),deploy);
  assert.deepEqual(units(initial,"p3"),units(resubmitted,"p3"));
  assert.deepEqual(M.deployment(resubmitted,2),M.deployment(base,2));
  assert.equal(resubmitted.worlds[5].owner,"p2");
});

test("Deployment zones reject unknown, duplicate and empty lists, while old saves allow every planet",()=>{
  const c=D.preset(fifth,"fifth"),s=S.create(c);
  assert.deepEqual(M.allowed(s,0),s.worlds);
  assert.deepEqual(M.allowed(s,-1),[]);
  for(const zone of [null,false,{},[],Array(1),"w1",["w1","w1"],["w3","missing"],[1],[["w2"]]]){
    const bad=save(s);
    bad.players[0].deployWorlds=zone;
    assert.throws(()=>S.validate(bad),/deployment zone/);
    assert.match(M.problem(bad,0),/deployment zone/);
  }
  c.players[0].deployWorlds=["w2"];
  assert.match(M.problem(c,0),/fleets.*zone/);
  assert.throws(()=>S.create(c),/fleets.*zone/);
  M.restrict(c,0);
  D.place(c.units[0],"w1");
  assert.match(M.problem(c,0),/ground units.*zone/);
  assert.throws(()=>S.create(c),/ground units.*zone/);
  D.setMode(c,"defence","p0","w4");
  assert.throws(()=>S.create(c),/capital.*zone/);
  M.restrict(c,0);
  assert.deepEqual(M.allowed(c,0).map(w=>w.id),["w2","w4"]);
  assert.equal(S.validate(S.create(c)),true);
});

test("Changing a zone or shrinking the system moves only illegal positions, preferring capital then home",()=>{
  const c=vesper(),p=c.players[0],extra=D.fleet(p,1);
  extra.world="w5";c.fleets.push(extra);
  D.place(c.units[0],"w4");D.place(c.units[1],"w5");D.place(c.units[2],null,extra.id);
  const owners=c.worlds.map(w=>w.owner),guest=M.deployment(c,1),reserve=save(c.units[6]);
  p.deployWorlds=["w5","w0","w5","missing"];
  M.restrict(c,0);
  assert.deepEqual(p.deployWorlds,["w0","w5"]);
  assert.equal(c.fleets[0].world,p.home);
  assert.equal(extra.world,"w5");
  assert.equal(c.units[0].world,p.home);
  assert.equal(c.units[1].world,"w5");
  assert.equal(c.units[2].fleet,extra.id);
  assert.deepEqual(c.units[6],reserve);
  assert.deepEqual(c.worlds.map(w=>w.owner),owners);
  assert.deepEqual(M.deployment(c,1),guest);
  D.setMode(c,"defence",p.id,"w4");extra.world="w2";D.place(c.units[0],"w2");
  M.restrict(c,0);
  assert.equal(extra.world,"w4");
  assert.equal(c.units[0].world,"w4");
  p.deployWorlds=["w5"];
  D.resize(c,3,"ring","ring");
  M.restrict(c,0);
  assert.deepEqual(p.deployWorlds,[p.home]);
  assert.equal(c.capital,p.home);
  assert.equal(S.validate(S.create(c)),true);
});

test("Outside-zone orders fail during setup for both armies, then ships move and troops land normally after launch",()=>{
  const c=D.preset(fifth,"fifth",null,false);
  for(const p of c.players)p.deployWorlds=[p.home];
  const s=S.create(c),masked=M.mask(s);
  const forbidden=[
    d=>d.fleets.p0f0="w1",d=>d.units.p0u1="world/w1",
    d=>{for(const id in d.units)d.units[id]="world/w4";}
  ];
  for(const edit of forbidden){
    const d=M.deployment(s,0);edit(d);
    assert.throws(()=>M.restore(masked,[d,null]),/zone/);
    for(const ready of [true,false])for(const choice of [{keep:true},picked(D.starter(fifth,"fifth",0))])
      assert.throws(()=>M.apply(fifth,s,[{...choice,ready,deployment:d}]),/zone/);
  }
  const bad=save(s);
  bad.fleets[1].world="w2";
  assert.throws(()=>M.apply(fifth,bad,[null,{keep:true}]),/zone/);
  assert.throws(()=>M.apply(fifth,bad,[null,picked(guard())]),/zone/);
  const moved=S.apply(s,{type:"move",fleet:"p0f0",to:"w1"});
  const landed=S.apply(moved,{type:"land",fleet:"p0f0",units:["p0u0"]});
  assert.equal(landed.units[0].world,"w1");
  assert.equal(S.validate(save(landed)),true);
  assert.throws(()=>M.mask(landed),/new campaign/);
  assert.throws(()=>M.restore(moved,[null,null]),/closes/);
});

test("Vesper's shared base cannot distinguish fleet, garrison, reserve or briefing changes",()=>{
  const c=vesper();
  c.players[0].deployWorlds=["w1","w4"];
  c.fleets.push(D.fleet(c.players[0],1));
  M.restrict(c,0);
  const s=S.create(c);
  s.log.push({round:1,player:s.turn,text:"PRIVATE reserve and landing orders."});
  const before=save(s),plans=s.players.map((p,i)=>M.deployment(s,i));
  const moved=save(plans);
  moved[0].fleets.p0f0="w4";moved[0].fleets.p0f1="w4";
  moved[0].units.p0u4="fleet/p0f1";moved[0].units.p0u1="reserve";moved[0].units.p0u6="world/w4";
  moved[1].units.p1u2="world/w5";moved[1].fleets.p1f0="w2";
  const alternate=M.apply(fifth,s,moved.map(deployment=>({keep:true,deployment})));
  alternate.log=[];
  const masked=M.mask(s);
  assert.deepEqual(s,before);
  assert.deepEqual(masked,M.mask(alternate));
  assert.equal(S.validate(masked),true);
  assert.doesNotMatch(JSON.stringify(masked),/PRIVATE|"reserve":/);
  assert.ok(masked.units.every(u=>u.world===null&&u.fleet===u.player+"f0"&&u.remaining===u.max));
  assert.deepEqual(masked.fleets.map(f=>f.world),["w1","w3","w1"]);
  const own=M.restore(masked,[plans[0],null]);
  assert.deepEqual(M.deployment(own,0),plans[0]);
  assert.deepEqual(M.deployment(own,1),M.deployment(masked,1));
  assert.deepEqual(M.restore(masked,[null,null]),masked);
  for(const invalid of [null,[null],[null,null,null],[plans[1],null],[null,plans[0]]])
    assert.throws(()=>M.restore(masked,invalid));
  const hiddenBearer=save(plans);
  hiddenBearer[0].units.p0u4="reserve";
  assert.throws(()=>M.restore(masked,hiddenBearer),/relic/);
  const revealed=M.restore(masked,plans);
  assert.deepEqual(revealed,{...s,log:[]});
  const chosen=M.apply(fifth,own,[picked(guard()),null]);
  const orders=M.deployment(chosen,0);
  const launched=M.apply(fifth,revealed,[{roster:guard(),deployment:orders,ready:true},{keep:true,ready:true}]);
  assert.equal(launched.relics[0].unit,launched.units.find(u=>u.name==="Winter Levy").id);
  assert.match(launched.units.find(u=>u.reserve).name,/Pask/);
  assert.deepEqual(M.deployment(launched,0),orders);
  assert.deepEqual(M.deployment(launched,1),plans[1]);
});

for(const [game,db] of Object.entries(window.catalogues)){
  test(game+" restores four private plans, zones and scenario objectives from a neutral map in every mode",()=>{
    for(const mode of ["conquest","boarding","defence"]){
      const c=D.preset(db,game);
      while(c.players.length<4)D.addPlayer(db,c,D.starter(db,game,0));
      D.setMode(c,mode,"p2","w5");
      for(const [i,p] of c.players.entries()){
        p.deployWorlds=[p.home,"w4"];
        M.restrict(c,i);
      }
      const s=S.create(c),masked=M.mask(s);
      assert.equal(S.validate(save(masked)),true);
      assert.equal(M.fresh(masked),true);
      if(mode==="defence"){
        assert.match(M.problem(masked,2),/capital/);
        assert.equal(masked.fleets[2].world,s.capital);
      }
      const plans=s.players.map((p,i)=>M.deployment(s,i));
      for(let i=0;i<plans.length;i++){
        const own=M.restore(masked,plans.map((d,j)=>i===j?d:null));
        assert.equal(M.problem(own,i),"");
        assert.deepEqual(M.deployment(own,i),plans[i]);
      }
      const revealed=M.restore(masked,plans);
      assert.deepEqual(revealed,{...s,log:[]});
      const ready=plans.map(deployment=>({keep:true,ready:true,deployment}));
      assert.deepEqual(M.apply(db,revealed,ready),revealed);
    }
  });
  test(game+" deploys newly chosen armies in every mode and checks scenario requirements at Ready",()=>{
    for(const mode of ["conquest","defence","boarding"]){
      const c=D.preset(db,game);
      D.setMode(c,mode);H.defaults(c);c.pointsLimit=1500;
      const base=S.create(c);
      const choice=picked(example(db,game));
      const preview=M.apply(db,base,[choice,choice]);
      const submissions=preview.players.map((p,i)=>{
        const d=M.deployment(preview,i);
        const ids=Object.keys(d.units),fleet=Object.keys(d.fleets)[0];
        const place=value=>{for(const id of ids)d.units[id]=value;};
        const offer={...choice,deployment:d,ready:false};
        const submit=ready=>M.apply(db,base,[...Array(i).fill(null),{...offer,ready}]);
        place("reserve");
        const pending=submit(false);
        assert.equal(M.fresh(pending),true);
        assert.equal(M.points(pending,i),M.points(preview,i));
        assert.match(M.problem(pending,i),/Deploy/);
        assert.throws(()=>submit(true),/Deploy/);
        place("world/w5");
        if(mode!=="conquest"){
          const reason=mode==="boarding"?(game==="tow"?/raiding regiment/:/boarding/):p.id===base.defender?/capital/:/invasion/;
          assert.match(M.problem(submit(false),i),reason);
          assert.throws(()=>submit(true),reason);
        }
        d.fleets[fleet]="w4";
        d.units[ids[0]]="fleet/"+fleet;
        d.units[ids[1]]="reserve";
        if(p.id===base.defender)d.units[ids[2]]="world/"+base.capital;
        return {...offer,ready:true};
      });
      const launched=save(M.apply(db,base,submissions));
      for(const i of [0,1]){
        assert.equal(M.problem(launched,i),"");
        assert.deepEqual(M.deployment(launched,i),submissions[i].deployment);
        checkArmy(db,launched,launched.players[i]);
      }
      assert.equal(S.validate(launched),true);
      if(mode==="boarding")
        assert.equal(S.error(launched,{type:"board",fleet:"p0f0",enemy:"p1f0",deck:"bridge"}),"");
    }
  });
}
