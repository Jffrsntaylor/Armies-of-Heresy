"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const F=require("../campaign-fog.js");
const M=require("../campaign-muster.js");
const S=require("../campaign-state.js");
const D=require("../campaign-data.js");
const B=require("../battle-units.js");
const L=require("../campaign-logistics.js");
const H=require("../campaign-support.js");
const example=require("./codex-examples.cjs");
global.window={catalogues:{}};
for(const game of ["fifth","hh","tow"])
  require((process.env.PUBLIC_BUILD?"../dist/site/data/":"../data/")+game+".js");
const {fifth}=window.catalogues;
const save=s=>JSON.parse(JSON.stringify(s));
const squad=(s,id)=>s.units.find(u=>u.id===id);
const end={type:"end"};
const move=to=>({type:"move",fleet:"p0f0",to});
const probe=(to,fleet="p0f0")=>({type:"probe",fleet,to});
const space={type:"space",fleet:"p0f0",enemy:"p1f0",tactic:"intercept",counter:"broadside",die:6,other:1};
const navalTerms=/\b(?:ships?|fleets?|planets?|worlds?|orbit|orbital|probe[s]?|embark(?:ed)?|landing|landed|aboard|hull|shipboard|surface|boarding|deck|bridge|engines|hangar|salvo|convoys?|broadside|space battle|ground battle)\b/i;
const journal=s=>s.log.map(e=>e.text).join("\n");
function draft(game="fifth",n=2,mode="conquest"){
  const db=window.catalogues[game],s=D.preset(db,game,null,false);
  while(s.players.length<n)D.addPlayer(db,s,D.starter(db,game,0));
  if(mode!=="conquest")D.setMode(s,mode);
  H.defaults(s);s.fog=true;s.actions=8;
  return s;
}
function tag(s,boxes=true){
  for(const p of s.players){
    const keys=new Map(B.build(window.catalogues[s.game],p.roster).map(u=>[u.id,u.key]));
    for(const u of s.units)if(u.player===p.id)u.purchase=keys.get(u.source);
    if(boxes)p.roster.units=p.roster.units.map(u=>({key:u.key,box:"card-"+p.id+"-"+u.key}));
  }
  return s;
}
const start=(c,boxes)=>tag(S.create(c),boxes);
function view(s,id){
  const v=save(F.project(s,id));
  assert.equal(F.validateView(v),true);
  assert.equal(v.viewer,id);
  return v;
}
function play(s,...orders){
  for(const a of orders){
    const original=save(s),next=F.order(s,a);
    assert.deepEqual(s,original);
    s=save(next);
    assert.equal(S.validate(s),true);
    for(const id of [...s.players.map(p=>p.id),null])view(s,id);
  }
  return s;
}

test("Old World field tactics, settlement assaults and warband transfers use the same orders and costs",()=>{
  const c=draft("tow");
  c.fleets[1].world="w1";c.worlds[1].owner="p1";
  D.place(squad(c,"p1u1"),"w1");
  const s=start(c),orders=[move("w1"),space,{type:"strike",kind:"precision",fleet:"p0f0",enemy:"p1"},
    {type:"land",fleet:"p0f0",units:["p0u1"]},{type:"ground",world:"w1",enemy:"p1",own:3,other:2},
    {type:"embark",fleet:"p0f0",units:["p0u1"]}];
  const referee=play(s,...orders),local=orders.reduce(S.apply,s);
  for(const result of [referee,local]){
    assert.doesNotMatch(journal(result),navalTerms);
    assert.match(journal(result),/marched.*warbands block/);
    assert.match(journal(result),/Field battle.*Flank.*Charge.*cohesion/);
    assert.match(journal(result),/bombarded.*Aimed shot/);
    assert.match(journal(result),/enter the settlement/);
    assert.match(journal(result),/Battle for the settlement/);
    assert.match(journal(result),/joined/);
    assert.equal(result.worlds[1].owner,"p0");
    assert.equal(result.players[0].rp,s.players[0].rp-2);
    assert.equal(result.ap,s.actions-orders.length);
    assert.equal(squad(result,"p0u1").fleet,"p0f0");
  }
  assert.match(journal(local),/Siege bombardment \(\+2 VP\)/);
  const blocked=S.apply(s,orders[0]);
  assert.match(S.error(blocked,orders[3]),/control of the field/);
  assert.match(S.error(blocked,orders[2]),/enemy warbands/);
  const routed=S.apply({...blocked,fleets:[{...blocked.fleets[0],hull:1},blocked.fleets[1]]},
    {...space,tactic:"screen",counter:"screen",die:1,other:6});
  assert.match(journal(routed),/Shield wall.*was routed/);
  assert.match(S.error(routed,move("w1")),/Rally this warband/);
  assert.match(journal(S.apply(routed,{type:"repair",fleet:"p0f0"})),/rallied to full cohesion/);
});

test("Camp raids retain all three target effects and capital defence requires a garrison",()=>{
  const s=start(draft("tow",2,"boarding"));
  for(const [deck,target] of [["bridge","command tent"],["engines","supply wagons"],["hangar","horse lines"]]){
    const order={type:"board",fleet:"p0f0",enemy:"p1f0",deck,own:6,other:1};
    for(const result of [S.apply(s,order),play(s,order)]){
      assert.doesNotMatch(journal(result),navalTerms);
      assert.ok(journal(result).includes(target));
      assert.equal(result.players[0].score,2);
      assert.equal(result.fleets[1].hull,deck==="hangar"?4:deck==="engines"?2:3);
      if(deck==="hangar")assert.equal(squad(result,"p1u0").world,result.players[1].home);
      if(deck==="bridge")assert.notEqual(result.fleets[1].world,s.fleets[1].world);
    }
  }
  const c=draft("tow",2,"defence");
  assert.match(journal(start(c)),/hold the settlement.*field/);
  for(const u of c.units)if(u.player===c.defender)D.place(u,null,"p0f0");
  assert.throws(()=>S.create(c),/Garrison.*regiment/);
});

test("Riders return a dated report or are intercepted on 5+, without revealing the patrol or the sender",t=>{
  const c=draft("tow");c.fleets[1].world="w1";
  D.place(squad(c,"p1u1"),"w1");
  const s=start(c),roll=t.mock.method(Math,"random",()=>.55);
  const clear=play(s,probe("w1"));
  assert.match(journal(view(clear,"p0")),/Scouts rode.*1 warband.*1 regiment in the settlement.*evaded enemy patrols/);
  assert.equal(view(clear,"p0").log.at(-1).probeRoll,4);
  roll.mock.mockImplementation(()=>.75);
  const missed=play(clear,probe("w1"));
  const report=view(missed,"p0"),alert=view(missed,"p1");
  assert.match(journal(report),/intercepted the riders.*roll 5/);
  assert.match(journal(alert),/patrols intercepted enemy scouts/);
  assert.deepEqual(report.scans,view(clear,"p0").scans);
  assert.doesNotMatch(journal(missed),navalTerms);
  assert.ok(!journal(alert).includes(c.fleets[0].name)&&!journal(report).includes(c.fleets[1].name));
  assert.equal(view(missed,null).log.length,0);
});

test("Landmarks, supply trains and authored names stay distinct from other editions",()=>{
  const c=draft("tow");
  const sites=Object.values(H.sitesFor(c));
  assert.deepEqual(sites.map(x=>x.name),["No landmark","Muster hall","Smithy","Keep","Watchtower","Holy shrine"]);
  assert.doesNotMatch(JSON.stringify(sites),navalTerms);
  for(const game of ["fifth","hh"])assert.equal(H.sitesFor({game}),H.sites);
  squad(c,"p0u1").reserve=true;
  const s=start(c),train={type:"dispatch",unit:"p0u1",world:"w0",fleet:"p0f0"};
  const arrived=play(s,train,end,end);
  assert.match(journal(arrived),/joined a supply train/);
  assert.match(journal(arrived),/arrived at full strength and joined/);
  assert.doesNotMatch(journal(arrived),navalTerms);
  assert.match(S.error({...s,round:s.roundLimit},train),/supply train/);
  const name="The Fleet of the Orbital World",text="Leave the bridge and hangar as written.";
  const named=play(s,{type:"rename",unit:"p0u0",name},{type:"note",text});
  assert.equal(squad(named,"p0u0").name,name);
  assert.equal(view(named,"p0").log.at(-1).text,text);
  assert.equal(view(named,"p1").log.length,0);
  for(const game of ["fifth","hh"]){
    const other=draft(game);other.fleets[1].world="w0";
    assert.match(journal(S.apply(start(other),space)),/Orbit of .*intercept.*broadside.*hull/);
  }
});
function contacts(){
  const c=draft();
  c.fleets[0].world="w3";c.fleets[1].world="w4";
  c.fleets.push({...D.fleet(c.players[0],1),hull:0},
    {...D.fleet(c.players[1],1),name:"PRIVATE fleet",world:"w5"},
    {...D.fleet(c.players[1],2),name:"PRIVATE wreck",hull:0});
  D.place(squad(c,"p0u1"),"w4");
  D.place(squad(c,"p1u1"),null,"p1f2");
  D.place(squad(c,"p1u2"),"w3");
  D.place(squad(c,"p1u3"),null,"p1f1");
  D.place(squad(c,"p1u4"),null,"p1f1");
  D.place(squad(c,"p1u7"),"w5");
  for(const id of ["p0u4","p1u5"])squad(c,id).reserve=true;
  for(const id of ["p0u6","p1u6"])squad(c,id).remaining=0;
  c.worlds[1].bearer="p1u4";c.worlds[1].relic="PRIVATE standard";
  c.players[1].omitted=["PRIVATE omitted"];
  const s=start(c);
  s.players[1].rp--;
  s.convoys.push({unit:"p1u5",world:"w3",fleet:null,cost:1,arrival:2});
  s.log.push({round:1,player:"p0",text:"PRIVATE initial briefing"});
  for(const u of s.units)if(u.player==="p1"&&!["p1u0","p1u2"].includes(u.id)){
    u.name="PRIVATE unit";
    s.players[1].roster.units.find(e=>e.key===u.purchase).box="PRIVATE purchase";
  }
  return s;
}

test("Imperial Guard sees contacts from ships and ground troops, never from ownership, reserves or disabled fleets",()=>{
  const s=contacts(),v=view(s,"p0");
  assert.deepEqual(F.visible(s,"p0"),["w3","w4"]);
  assert.deepEqual(F.visible(s,null),[]);
  assert.deepEqual(v.fleets.map(f=>f.id),["p0f0","p1f0","p0f1"]);
  assert.deepEqual(v.units.filter(u=>u.player==="p1").map(u=>u.id),["p1u0","p1u2"]);
  assert.deepEqual(v.units.filter(u=>u.player==="p0"),s.units.filter(u=>u.player==="p0"));
  assert.deepEqual(v.players[1].roster.units.map(u=>u.key),["muster-0","muster-2"]);
  assert.equal(v.players[1].rp,undefined);
  assert.equal(v.convoys.length,0);assert.equal(v.relics.length,0);
  assert.doesNotMatch(JSON.stringify(v),/PRIVATE/);
  assert.equal(view(s,"p1").convoys.length,1);
  assert.equal(view(s,"p1").relics[0].unit,"p1u4");
  const watcher=view(s,null);
  for(const k of ["fleets","units","convoys","relics","strikes","sight","log"])assert.deepEqual(watcher[k],[]);
  assert.ok(watcher.players.every(p=>p.roster.name==="Unidentified"&&!p.roster.units.length));
  assert.deepEqual(watcher.worlds.map(w=>w.owner),s.worlds.map(w=>w.owner));
  assert.deepEqual(F.project(s,"missing"),watcher);
  const own=F.project(s,"p0");own.players[0].roster.units[0].box="changed";
  assert.notEqual(s.players[0].roster.units[0].box,"changed");
});

test("A Guard probe takes one AP for a private snapshot without moving, gaining sight or opening combat",t=>{
  const roll=t.mock.method(Math,"random",()=>.5);
  const c=draft("fifth",3);
  c.fleets[1].world="w2";c.fleets[2].world="w2";
  for(const u of c.units.filter(u=>u.player==="p2"))D.place(u,null,"p2f0");
  D.place(squad(c,"p1u1"),"w2");
  D.place(squad(c,"p1u2"),"w3");
  squad(c,"p1u3").reserve=true;
  c.fleets.push({...D.fleet(c.players[1],1),hull:0,name:"Wreck"});
  D.place(squad(c,"p1u4"),null,"p1f1");
  c.worlds[2].site="shrine";c.worlds[2].relic="Hidden shrine";c.worlds[2].bearer="p1u1";
  const initial=start(c),before=view(initial,"p0");
  assert.deepEqual(F.probeTargets(before,"p0f0"),["w1","w2","w5"]);
  assert.deepEqual(F.probeTargets(view(initial,null),"p0f0"),[]);
  const result=play(initial,probe("w2")),v=view(result,"p0");
  assert.equal(roll.mock.callCount(),1);
  assert.equal(v.log.at(-1).probeRoll,4);
  assert.equal(result.ap,initial.ap-1);
  for(const key of ["units","fleets","worlds","players","turn","round","strikes","relics","convoys"]){
    assert.deepEqual(result[key],initial[key],key);
    assert.deepEqual(v[key],before[key],key);
  }
  assert.deepEqual(v.sight,before.sight);
  assert.deepEqual(v.intel,before.intel);
  assert.deepEqual(v.scans,[{world:"w2",round:1,turn:"p0",fleets:2,ground:1,
    embarked:4+c.units.filter(u=>u.player==="p2").length}]);
  assert(v.lastSeen.every(r=>r.world==="w2"&&!r.cleared&&r.turn==="p0"));
  assert(v.lastSeen.some(r=>r.id==="p1u1"&&r.fleet===null));
  assert(v.lastSeen.some(r=>r.id==="p1u0"&&r.fleet==="p1f0"));
  assert(!v.lastSeen.some(r=>["p1u2","p1u3","p1u4","p1f1"].includes(r.id)));
  assert.doesNotMatch(JSON.stringify(v),/Wreck|Hidden shrine|card-p[12]/);
  assert.match(v.log.at(-1).text,/probe.*2 fleets/);
  for(const id of ["p1","p2",null]){
    const other=view(result,id);
    assert.deepEqual(other,{...view(initial,id),ap:result.ap});
    assert.deepEqual(F.probeTargets(other,"p0f0"),[]);
  }
  assert.throws(()=>F.order(result,{type:"ground",enemy:"p1",world:"w2",own:2,other:1}));
  assert.throws(()=>F.order(result,space));
  assert.throws(()=>F.order(result,{type:"strike",fleet:"p0f0",world:"w2",enemy:"p1",kind:"precise"}));
  assert.deepEqual(view(play(result,move("w2")),"p0").scans,[]);
});

test("One roll covers the whole enemy orbit. Only 5 and 6 stop a probe, regardless of submitted dice",t=>{
  const c=draft("fifth",4);
  c.fleets[1].world=c.fleets[2].world="w2";
  c.fleets[3].world="w3";
  c.fleets.push({...D.fleet(c.players[1],1),world:"w2"});
  D.place(squad(c,"p3u1"),"w2");
  c.fleets[0].name="Private launcher";
  c.fleets[1].name="Hidden patrol";
  squad(c,"p1u1").name="Hidden cargo";
  const s=start(c),before=view(s,"p0");
  let die;
  const roll=t.mock.method(Math,"random",()=> (die-.5)/6);
  for(die=1;die<=6;die++){
    const fake=die<5?6:1;
    const next=play(s,{...probe("w2"),die:fake,probeRoll:fake,intercepted:die<5});
    const v=view(next,"p0"),e=v.log.at(-1);
    assert.equal(roll.mock.callCount(),die);
    assert.equal(e.probeRoll,die);
    assert.equal(v.ap,before.ap-1);
    for(const id of ["p1","p2","p3",null]){
      const other=view(next,id),expected={...view(s,id),ap:v.ap};
      if(die>=5&&["p1","p2"].includes(id)){
        const alert=other.log.pop();
        assert.match(alert.text,/shot down an enemy probe/i);
        assert(alert.text.includes(s.worlds[2].name));
        assert.doesNotMatch(alert.text,/Private launcher|Hidden patrol|Hidden cargo/);
        assert.equal(alert.probeRoll,undefined);
      }
      assert.deepEqual(other,expected);
    }
    if(die<5){
      assert.equal(v.scans[0].fleets,3);
      assert(v.lastSeen.some(r=>r.name==="Hidden patrol"));
    }else{
      assert.match(e.text,/Shot down/);
      assert.deepEqual(v,{...before,ap:before.ap-1,log:[...before.log,e]});
      assert.doesNotMatch(JSON.stringify(v),/Hidden patrol|Hidden cargo/);
      for(const bad of [0,7,2.5,"5"]){
        const copy=save(v);copy.log.at(-1).probeRoll=bad;
        assert.throws(()=>F.validateView(copy));
      }
    }
  }
});

test("A failed rescan spends the last AP without refreshing, revealing or clearing any previous intel",t=>{
  const c=draft();c.fleets[1].world="w1";
  const roll=t.mock.method(Math,"random",()=>0);
  const prior=play(start(c),probe("w1"),probe("w2"),end,{type:"move",fleet:"p1f0",to:"w2"},end);
  const original=view(prior,"p0");
  assert.equal(roll.mock.callCount(),1);
  roll.mock.mockImplementation(()=>.99);
  const lost=play({...prior,ap:1},probe("w2")),v=view(lost,"p0");
  assert.equal(v.ap,0);
  assert.equal(v.log.at(-1).probeRoll,6);
  assert.deepEqual(v.scans,original.scans);
  assert.deepEqual(v.lastSeen,original.lastSeen);
  assert.equal(v.scans.find(r=>r.world==="w2").fleets,0);
  assert(v.lastSeen.every(r=>r.world==="w1"&&r.round===1&&!r.cleared));
  assert.throws(()=>F.order(lost,probe("w2")),/1 AP/);
  assert.equal(roll.mock.callCount(),2);
  roll.mock.mockImplementation(()=>0);
  const retry=view(play(save(lost),end,end,probe("w2")),"p0");
  assert.equal(retry.scans.find(r=>r.world==="w2").fleets,1);
  assert(retry.lastSeen.every(r=>r.world==="w2"&&r.round===3));
});

test("Disabled ships, distant fleets and ground defenders never roll against a probe",t=>{
  const c=draft();
  c.players[1].home="w2";
  c.fleets[1].world="w3";
  c.fleets.push({...D.fleet(c.players[1],1),world:"w2",hull:0});
  D.place(squad(c,"p1u1"),"w2");
  const s=start(c);
  const roll=t.mock.method(Math,"random",()=>.99);
  const next=play(s,probe("w2"),probe("w1"));
  assert.equal(roll.mock.callCount(),0);
  const v=view(next,"p0");
  assert.equal(v.scans.length,2);
  assert.equal(v.scans.find(r=>r.world==="w2").ground,1);
  assert(v.log.every(e=>e.probeRoll===undefined));
  assert.deepEqual(view(next,"p1"),{...view(s,"p1"),ap:next.ap});
});

test("Only a linked, unseen target and the active commander's operational fleet can spend an AP",()=>{
  const c=draft();
  D.place(squad(c,"p0u4"),"w2");
  c.fleets.push({...D.fleet(c.players[0],1),hull:0});
  const s=start(c),copy=save(s);
  for(const invalid of [probe("w0"),probe("w2"),probe("w3"),probe("unknown"),probe("w1","p0f1"),
    probe("w4","p1f0"),probe("w1","missing"),{type:"probe",to:"w1"}]){
    assert.throws(()=>F.order(s,invalid));
  }
  assert.throws(()=>F.order({...s,ap:0},probe("w1")),/1 AP/);
  assert.throws(()=>F.order({...s,winner:"p0"},probe("w1")));
  assert.throws(()=>F.order({...s,fog:false},probe("w1")));
  assert.deepEqual(F.probeTargets({...s,fog:false},"p0f0"),[]);
  assert.deepEqual(s,copy);
  const scanned=view(play({...s,ap:1},probe("w1")),"p0");
  assert.equal(scanned.ap,0);
  assert.match(scanned.log.at(-1).text,/No enemy forces detected/);
  assert.deepEqual(scanned.lastSeen,[]);
  for(const edit of [x=>x.turn="p1",x=>x.round=2,x=>x.world="w0",x=>x.fleets=-1,x=>x.cargo="private"]){
    const bad=save(scanned);edit(bad.scans[0]);
    assert.throws(()=>F.validateView(bad));
  }
});

test("A scan stays frozen between turns. An empty repeat clears obsolete reports without disclosing a retreat",t=>{
  t.mock.method(Math,"random",()=>0);
  const c=draft();c.fleets[1].world="w1";
  let s=play(start(c),probe("w1"),probe("w2"));
  const first=view(s,"p0");
  assert.equal(first.scans.length,2);assert.equal(first.lastSeen.length,9);
  s=play(s,end,{type:"move",fleet:"p1f0",to:"w2"},end);
  assert.deepEqual(view(s,"p0").lastSeen,first.lastSeen);
  assert.deepEqual(view(s,"p0").scans,first.scans);
  const cleared=play(save(s),probe("w1")),v=view(cleared,"p0");
  assert.equal(v.scans.length,2);
  assert.deepEqual(v.scans.find(r=>r.world==="w1"),{world:"w1",turn:"p0",round:2,fleets:0,ground:0,embarked:0});
  assert(v.lastSeen.every(r=>r.world==="w1"&&r.cleared&&r.round===1));
  const found=play(cleared,probe("w2")),fresh=view(found,"p0");
  assert.equal(fresh.lastSeen.length,9);
  assert(fresh.lastSeen.every(r=>r.world==="w2"&&!r.cleared&&r.round===2));
  const contact=view(play(found,move("w2")),"p0");
  assert.equal(contact.lastSeen.length,0);
  assert.deepEqual(contact.scans.map(r=>r.world),["w1"]);
});

test("A projection cannot act as the referee, even if all forces are visible",()=>{
  const c=draft("fifth",2,"boarding"),s=start(c),v=view(s,"p0");
  assert.equal(v.units.length,s.units.length);
  assert.throws(()=>S.validate(v));
  assert.throws(()=>S.apply(v,end));
  assert.throws(()=>F.order(v,end));
  assert.throws(()=>F.seat(v,0));
  assert.throws(()=>F.assemble(v,[null,null]));
  assert.throws(()=>F.validateView(s));
  for(const edit of [
    x=>x.sight.push("w2"),x=>x.viewer="p1",x=>x.fleets[1].world="w4",
    x=>x.units.at(-1).remaining=0,x=>x.units.at(-1).purchase="missing",
    x=>x.players[1].rp=2,x=>x.players[1].roster.units.push({key:"hidden"}),
    x=>x.intel.supply.push("w5"),x=>x.log.push({round:1,player:"p1",text:"PRIVATE"})
  ]){
    const tampered=save(v);edit(tampered);
    assert.throws(()=>F.validateView(tampered),String(edit));
  }
  delete s.fog;
  assert.deepEqual(F.project(s,"p0"),s);
  assert.equal(S.validate(s),true);
});

test("Only visible Guard platoon sections keep their custom names when a contact card opens",()=>{
  const c=draft();
  D.muster(fifth,c,c.players[0],example(fifth,"fifth"));
  const levy=c.units.find(u=>u.name==="Winter Levy");
  D.place(levy,"w3");
  const s=start(c,false);
  const raw=view(s,"p1"),card=raw.players[0].roster.units[0];
  assert.deepEqual(Object.values(card.squadNames),["Winter Levy"]);
  assert.doesNotMatch(JSON.stringify(raw),/Frost Command|First Section|The Long Watch/);
  const opened=save(raw);
  opened.players[0].roster.units=[s.players[0].roster.units.find(u=>u.key===card.key)];
  assert.deepEqual(F.contacts(opened),raw);
  assert.equal(Object.keys(opened.players[0].roster.units[0].squadNames).length,5);
  assert.equal(B.build(fifth,raw.players[0].roster).find(u=>u.id===levy.source).max,20);
});

test("Departure leaves only the last observed name, position and turn with no purchases or private notes",()=>{
  const c=draft();c.fleets[1].world="w1";c.fleets[1].name="Enemy vessel";
  let s=start(c);
  assert.equal(view(s,"p0").players[1].roster.units.length,0);
  assert.throws(()=>F.order(s,space));
  assert.throws(()=>F.order(s,{type:"rename",unit:"p1u0",name:"Forged"}));
  s=play(s,{type:"note",text:"PRIVATE orders"},{type:"rename",unit:"p0u4",name:"Winter Levy"},move("w1"));
  assert.equal(view(s,"p0").players[1].roster.units.length,8);
  assert.match(JSON.stringify(view(s,"p0").log),/PRIVATE/);
  assert.doesNotMatch(JSON.stringify(view(s,"p1")),/PRIVATE/);
  assert.equal(s.ap,s.actions-1);
  s=play(s,move("w0"));
  const {lastSeen:ours,...ourMap}=view(s,"p0"),{lastSeen:theirs,...theirMap}=view(s,"p1");
  assert.doesNotMatch(JSON.stringify(ourMap),/Enemy vessel|card-p1/);
  assert.doesNotMatch(JSON.stringify(theirMap),/Winter Levy|card-p0|PRIVATE/);
  assert.deepEqual(ours.find(r=>r.kind==="fleet"),{kind:"fleet",id:"p1f0",player:"p1",name:"Enemy vessel",
    world:"w1",turn:"p0",round:1,cleared:false});
  assert.deepEqual(theirs.find(r=>r.id==="p0u4"),{kind:"unit",id:"p0u4",player:"p0",name:"Winter Levy",
    world:"w1",fleet:"p0f0",turn:"p0",round:1,cleared:true});
  assert.deepEqual(view(s,null).lastSeen,[]);
  assert.doesNotMatch(JSON.stringify([ours,theirs]),/card-p|PRIVATE|w0/);
  assert.throws(()=>F.order(s,space));
});

test("Unobserved movement and renames leave the sighting frozen until a new sweep or positive contact",()=>{
  const c=draft("fifth",3);c.fleets[1].world="w1";
  c.fleets[2].world="w4";
  for(const u of c.units.filter(u=>u.player==="p2"))D.place(u,null,c.fleets[2].id);
  D.place(squad(c,"p1u3"),"w1");
  const jump=to=>({type:"move",fleet:"p1f0",to});
  let s=play(start(c),move("w1"),move("w0"));
  const reports=view(s,"p0").lastSeen;
  assert.equal(reports.length,9);
  assert.equal(reports.find(r=>r.id==="p1u3").fleet,null);
  assert.equal(reports.find(r=>r.id==="p1u4").fleet,"p1f0");
  assert(reports.every(r=>!r.cleared));
  s=play(s,end,{type:"rename",unit:"p1u4",name:"SECRET TITLE"},jump("w2"));
  assert.deepEqual(view(s,"p0").lastSeen,reports);
  assert.doesNotMatch(JSON.stringify(view(s,"p0")),/SECRET TITLE/);
  assert(!view(s,"p2").lastSeen.some(r=>r.world==="w1"));
  const another=play(save(s),end,end,move("w1"));
  assert(view(another,"p0").units.some(u=>u.id==="p1u3"));
  const swept=view(another,"p0").lastSeen;
  assert.equal(swept.length,8);
  assert(swept.every(r=>r.cleared&&r.world==="w1"&&r.round===1&&r.turn==="p0"));
  s=play(another,move("w0"));
  const latest=view(s,"p0").lastSeen;
  assert.equal(latest.filter(r=>r.cleared).length,8);
  assert.equal(latest.find(r=>!r.cleared).round,2);
  s=play(s,move("w2"));
  assert.equal(view(s,"p0").lastSeen.length,1);
  assert.equal(squad(view(s,"p0"),"p1u4").name,"SECRET TITLE");
  s=play(s,end,jump("w1"));
  const left=view(s,"p0").lastSeen;
  assert.equal(left.length,9);
  assert(left.filter(r=>r.world==="w2").every(r=>r.round===2&&r.turn==="p1"&&r.cleared));
  assert.equal(left.find(r=>r.id==="p1u4").name,"SECRET TITLE");
});

test("Two sides wiped out simultaneously leave no active last-known marker",()=>{
  const c=draft();
  D.place(squad(c,"p0u4"),"w1");D.place(squad(c,"p1u1"),"w1");
  const both=play(start(c),{type:"ground",world:"w1",enemy:"p1",own:1,other:1,
    losses:["p0u4","p1u1"].map(id=>({id,remaining:0,damage:null}))});
  for(const p of both.players){
    const v=view(both,p.id);
    assert(!v.sight.includes("w1"));
    assert.equal(v.lastSeen.length,1);
    assert.equal(v.lastSeen[0].cleared,true);
  }
  const boarding=draft("fifth",2,"boarding");
  for(const f of boarding.fleets)f.hull=1;
  for(const f of boarding.fleets)f.armor=2;
  const wrecks=play(start(boarding),{...space,tactic:"screen",counter:"screen",die:3,other:3});
  assert(wrecks.fleets.every(f=>!f.hull));
  for(const p of wrecks.players)assert(view(wrecks,p.id).lastSeen.every(r=>r.cleared));
});

test("A sighting is personal and cannot become a target, a future sighting or a container for hidden data",()=>{
  const c=draft();c.fleets[1].world="w1";
  const s=play(start(c),move("w1"),move("w0")),v=view(s,"p0");
  for(const edit of [
    r=>r.player="p0",r=>r.world="w0",r=>r.turn="p1",r=>r.round=2,r=>r.cleared=0,
    r=>r.box="PRIVATE",r=>r.kind="convoy",r=>r.world="unknown",r=>r.name=""
  ]){
    const changed=save(v);edit(changed.lastSeen[0]);
    assert.throws(()=>F.validateView(changed));
  }
  const observer=view(s,null);observer.lastSeen=v.lastSeen;
  assert.throws(()=>F.validateView(observer));
  assert.throws(()=>F.order(s,space));
  assert.throws(()=>F.order(s,{type:"ground",world:"w1",enemy:"p1",own:1,other:1}));
  const legacy=save(v);delete legacy.lastSeen;
  assert(F.validateView(legacy));
  const old=save(s);delete old.sightings;
  assert.deepEqual(view(old,"p0").lastSeen,[]);
  assert.deepEqual(view(play(old,move("w1"),move("w0")),"p0").lastSeen,v.lastSeen);
  assert.deepEqual(view(F.assemble({...start(c),sightings:s.sightings},[null,null]),"p0").lastSeen,[]);
});

test("Orbital and boarding reports keep scores while concealing retreats, deck evacuations and enemy destinations",()=>{
  const c=draft("fifth",2,"boarding");
  c.fleets[1].name="Enemy vessel";
  const s=start(c);
  for(const a of [space,...["bridge","engines","hangar"].map(deck=>({type:"board",deck,fleet:"p0f0",enemy:"p1f0",own:5,other:2}))]){
    const next=play(s,a),report=view(next,"p0").log.at(-1).text;
    assert.match(report,/Victory/);
    assert.doesNotMatch(report,/Enemy vessel|Talassar|Morholt|retreats to/);
    if(a.type==="board"){
      assert.equal(next.players[0].score,2);
      assert.equal(next.units[0].battles,1);assert.equal(next.units[0].wins,1);
      assert.equal(next.units.at(-1).battles,1);assert.ok(!next.units.at(-1).wins);
    }
  }
  const lost=play(s,{...space,die:1,other:6});
  const {lastSeen,...live}=view(lost,"p0");
  assert.doesNotMatch(JSON.stringify(live),/Enemy vessel/);
  assert.equal(lastSeen.find(r=>r.kind==="fleet").name,"Enemy vessel");
  assert(lastSeen.every(r=>r.world==="w1"&&!r.cleared));
  assert(view(lost,"p1").lastSeen.every(r=>r.world==="w1"&&r.cleared));
  assert.match(view(lost,"p0").log.at(-1).text,/Defeat/);
});

test("Ground battle honors wipeouts and wounds and does not identify an unseen rescue ship",()=>{
  const c=draft();
  D.place(squad(c,"p0u4"),"w1");D.place(squad(c,"p1u1"),"w1");
  c.fleets[1].name="PRIVATE rescue";
  const s=start(c);
  const action={type:"ground",world:"w1",enemy:"p1",own:4,other:2};
  const won=play(s,action);
  assert.equal(squad(won,"p1u1").fleet,"p1f0");
  assert.doesNotMatch(JSON.stringify(view(won,"p0")),/PRIVATE/);
  const losses=[{id:"p0u4",remaining:0,damage:null}];
  const lost=play(s,{...action,losses});
  assert.equal(squad(lost,"p1u1").wins,1);
  assert.equal(squad(lost,"p0u4").remaining,0);
  assert.deepEqual(view(lost,"p0").sight,["w0"]);
  assert.match(view(lost,"p0").log.at(-1).text,/Defeat/);
  assert.throws(()=>F.order(s,{...action,losses:[{id:"p0u4",remaining:1,damage:{secret:true}}]}));
  assert.throws(()=>F.order(lost,action));
});

test("Hidden blockades, relays, bastions and supply are calculated from the full board",()=>{
  const c=draft("fifth",3);
  c.worlds[0].site="forge";c.worlds[1].site="bastion";c.worlds[1].owner="p1";
  c.worlds[3].site="relay";c.links.push(["w1","w3"]);
  c.fleets[2].world="w0";c.fleets[2].name="PRIVATE blockade";
  c.fleets[0].world="w2";c.fleets[1].world="w2";
  D.place(squad(c,"p0u4"),"w1");D.place(squad(c,"p1u0"),"w1");
  const s=start(c),v=view(s,"p0");
  assert.doesNotMatch(JSON.stringify(v),/PRIVATE/);
  assert.equal(S.supplied(v,"w0","p0"),false);
  assert.equal(L.active(v,"w0"),false);
  assert.equal(L.active(v,"w1"),true);
  assert.equal(L.relay(v,"p1"),1);
  assert.equal(L.relay(v,"p2"),0);
  assert.equal(S.income(v,"p0"),S.income(s,"p0"));
  assert.equal(L.cost(v,squad(v,"p0u4")),L.cost(s,squad(s,"p0u4")));
  assert.deepEqual(S.space(v,space),S.space(s,space));
  assert.equal(S.ground(v,"w1","p1").enemyBonus,S.ground(s,"w1","p1").enemyBonus);
  assert.equal(S.ground(v,"w1","p1").enemyBonus,2);
});

test("Convoy arrivals, RP balances and personal orders stay with the receiving player when command passes",()=>{
  const c=draft();squad(c,"p0u4").reserve=true;
  const s=start(c);
  const sent=play(s,{type:"dispatch",unit:"p0u4",world:"w0",fleet:null});
  assert.equal(view(sent,"p0").convoys.length,1);
  assert.equal(view(sent,"p1").convoys.length,0);
  const arrived=play(sent,end,end);
  assert.match(JSON.stringify(view(arrived,"p0").log),/arrived/);
  assert.doesNotMatch(JSON.stringify(view(arrived,"p1").log),/arrived|Conscripts|dispatched/);
  assert.deepEqual(view(arrived,null).log,[]);
});

test("Classic campaigns can enable operations in fog without publishing pre-existing placements",()=>{
  const c=D.preset(fifth,"fifth",null,false);
  c.fog=true;
  const initial=start(c);
  assert.equal(view(initial,null).operations,undefined);
  assert.equal(S.supplied(view(initial,"p0"),"w0","p0"),true);
  const enabled=play(initial,{type:"enable"});
  assert.equal(view(enabled,"p0").players[0].rp,6);
  assert.equal(view(enabled,"p1").players[0].rp,undefined);
  assert.equal(view(enabled,null).relics.length,0);
});

test("Visible precision strikes and persistent Guard casualties agree with the referee, then disappear outside contact",()=>{
  const c=draft("fifth",3);
  c.fleets[0].world="w4";c.worlds[4].owner="p1";c.worlds[4].defence=1;
  D.place(squad(c,"p0u4"),"w4");D.place(squad(c,"p1u1"),"w4");
  c.worlds[1].bearer="p0u4";
  const s=start(c),fired=play(s,{type:"strike",kind:"precision",fleet:"p0f0",enemy:"p1"});
  assert.equal(view(fired,"p2").strikes.length,0);
  assert.equal(view(fired,"p2").relics.length,0);
  const attacker=view(fired,"p0"),defender=view(fired,"p1");
  assert.equal(attacker.strikes[0].bonus,3);
  assert.equal(defender.relics[0].unit,"p0u4");
  assert.equal(S.ground(attacker,"w4","p1").ownBonus,S.ground(fired,"w4","p1").ownBonus);
  const damage={damage:{0:1},status:[]};
  const resolved=play(fired,{type:"ground",world:"w4",enemy:"p1",own:5,other:1,
    losses:[{id:"p0u4",remaining:19,damage}]});
  assert.deepEqual(squad(view(resolved,"p0"),"p0u4").damage,damage);
  assert.equal(view(resolved,"p0").strikes.length,0);
  assert.equal(view(resolved,"p1").relics.length,0);
  assert.equal(squad(view(resolved,"p1"),"p0u4"),undefined);
});

test("The referee checks fleet settings, seat ownership, zones, mission, budget, units and assigned relics",()=>{
  const c=draft("fifth",2,"defence");
  c.players[0].deployWorlds=["w0"];c.worlds[1].bearer="p0u4";
  const s=start(c),pick=F.seat(s,0),before=save(s);
  for(const change of [
    p=>p.player.id="p1",p=>p.player.home="w2",p=>p.player.deployWorlds=["w5"],p=>p.player.rp++,
    p=>p.fleets[0].attack++,p=>p.fleets[0].hull--,p=>p.fleets[0].world="w3",p=>p.fleets=[],
    p=>p.units[0].player="p1",p=>p.units[0].id="p1u0",p=>p.units[0].remaining--,p=>p.units[0].purchase="missing",
    p=>D.place(p.units[0],"w5"),p=>p.units.forEach(u=>D.place(u,null,"p0f0")),
    p=>p.relics=[],p=>p.relics[0].unit="p1u1",p=>p.relics[0].name="Forged"
  ]){
    const bad=save(pick);change(bad);
    assert.throws(()=>F.assemble(s,[bad,null],true),String(change));
  }
  const guest=F.seat(s,1);
  guest.units.forEach(u=>D.place(u,"w3"));
  assert.throws(()=>F.assemble(s,[null,guest]),/Embark/);
  assert.deepEqual(s,before);
  s.pointsLimit=1;
  assert.throws(()=>F.assemble(s,[null,null]),/points/);
  assert.throws(()=>F.assemble(s,[pick,null],true),/points/);
  assert.equal(S.validate(F.assemble(s,[null,null],true)),true);
});

for(const [game,db] of Object.entries(window.catalogues))test(game+" supports four commanders, each mission, changed armies and sealed or local purchases",t=>{
  t.mock.method(Math,"random",()=>0);
  for(const mode of ["conquest","defence","boarding"]){
    const c=draft(game,4,mode);
    const initial=S.create(c);
    const picked=M.apply(db,initial,[{roster:example(db,game),ready:true}]);
    const all=tag(picked);
    const launched=F.assemble(tag(initial),[F.seat(all,0),null,F.seat(all,2),null]);
    assert.equal(launched.players[0].roster.name,example(db,game).name);
    const local=start(c,false);
    for(const board of [launched,local]){
      const f=board.fleets.find(f=>f.player===board.turn);
      const targets=F.probeTargets(board,f.id);
      assert(targets.length);
      const scanned=play(board,probe(targets[0],f.id));
      assert.equal(scanned.ap,board.ap-1);
      assert.deepEqual(scanned.fleets,board.fleets);
      assert.equal(view(scanned,board.turn).scans.length,1);
    }
    for(const p of c.players){
      assert.ok(view(launched,p.id).players.find(q=>q.id===p.id).roster.units.every(u=>u.box));
      assert.ok(view(local,p.id).players.find(q=>q.id===p.id).roster.units.every(u=>u.id));
    }
    const last=play({...launched,roundLimit:1},end,end,end,end);
    assert.ok(last.winner);
    assert.equal(view(last,null).winner,last.winner);
    assert.throws(()=>F.order(last,end));
  }
});
