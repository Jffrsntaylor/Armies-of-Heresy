"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const S=require("../campaign-state.js");
const D=require("../campaign-data.js");
const F=require("../campaign-fog.js");
const H=require("../campaign-support.js");
const B=require("../battle-units.js");
global.window={catalogues:{}};
for(const game of ["tow","fifth","hh"])
  require((process.env.PUBLIC_BUILD?"../dist/site/data/":"../data/")+game+".js");

const seasons=["white","gold","red","blue"];
const terrain=["ice","forge","hive","ocean","desert","volcanic","gas","garden"];
const save=s=>JSON.parse(JSON.stringify(s));
const warband=(s,id="p0f0")=>s.fleets.find(f=>f.id===id);
const troops=(s,fleet="p0f0")=>s.units.filter(u=>u.fleet===fleet&&u.remaining);
const march=(to,fleet="p0f0")=>({type:"move",fleet,to});
const hide=(fleet="p0f0")=>({type:"ambush",fleet});
const arrive=march("w1","p1f0"),end={type:"end"};
const duel={type:"space",fleet:"p0f0",enemy:"p1f0",tactic:"intercept",counter:"broadside"};
const ownsAmbush=f=>Object.hasOwn(f,"ambush");
const journal=v=>v.log.map(e=>e.text).join("\n");

function draft(game="tow",count=2){
  const db=window.catalogues[game],c=D.preset(db,game,null,false);
  while(c.players.length<count)D.addPlayer(db,c,D.starter(db,game,0));
  c.actions=6;c.target=0;c.roundLimit=18;c.star="gold";
  return c;
}
// Match the campaign client's association of each piece to a real roster
// purchase. The referee has no catalogue of its own.
function start(c){
  const s=S.create(c);
  if(c.fog)for(const p of s.players){
    const cards=B.build(window.catalogues[c.game],p.roster);
    const purchases=new Map(cards.map(u=>[u.id,u.key]));
    for(const u of s.units)if(u.player===p.id)u.purchase=purchases.get(u.source);
  }
  return save(s);
}
function view(s,id){
  const v=save(F.project(s,id));
  assert.equal(F.validateView(v),true);
  return v;
}
function play(s,...orders){
  for(const a of orders){
    const original=save(s);
    if(a.type!=="probe")assert.equal(S.error(s.fog?view(s,s.turn):s,a),"",JSON.stringify(a));
    const next=s.fog?F.order(s,a):S.apply(s,a);
    assert.deepEqual(s,original);
    s=save(next);
    assert.equal(S.validate(s),true);
  }
  return s;
}
function blocked(s,a){
  const original=save(s);
  assert.ok(S.error(s,a),JSON.stringify(a));
  assert.throws(()=>S.apply(s,a));
  if(s.fog){
    assert.ok(S.error(view(s,s.turn),a));
    assert.throws(()=>F.order(s,a));
  }
  assert.deepEqual(s,original);
}
function woodland(fog=false){
  const c=draft("tow",3);
  c.fog=fog;c.worlds[1].type="garden";
  c.fleets[0].world="w1";c.fleets[1].world="w2";c.fleets[2].world="w5";
  c.fleets[0].name="Hidden sentinels";
  c.units[0].name="Secret lancers";
  return c;
}

test("New realms rotate Spring to Summer to Autumn to Winter after complete rounds, with fixed and legacy games preserved",()=>{
  assert.equal(draft().seasonLength,1);
  for(const length of [undefined,0,1,2,3]){
    const c=draft("tow",4);
    c.star="white";
    if(length===undefined)delete c.seasonLength;
    else c.seasonLength=length;
    let s=start(c);
    if(length===undefined)delete s.seasonLength;
    for(let round=1;round<=13;round++){
      for(const p of c.players){
        assert.equal(s.turn,p.id);
        assert.equal(s.round,round);
        assert.equal(s.star,seasons[length?Math.floor((round-1)/length)%4:0]);
        s=play(s,end);
      }
    }
  }
});

test("Season changes are public in fog, never on the winning round, including capital defence and raids",()=>{
  for(const mode of ["conquest","boarding","defence"]){
    const c=draft();c.fog=true;c.star="blue";c.seasonLength=1;c.roundLimit=2;
    D.setMode(c,mode);
    const s=start(c),middle=play(s,end),next=play(middle,end);
    assert.equal(middle.star,"blue");
    assert.equal(next.star,"white");
    for(const id of ["p0","p1",null]){
      const v=view(next,id);
      assert.equal(v.star,"white");
      assert.equal(v.seasonLength,1);
    }
    const won=play(next,end,end);
    assert.ok(won.winner);
    assert.equal(won.round,2);assert.equal(won.star,"white");
  }
});

test("March costs depend on destination and season, never stack, and stay payable with a one-order allowance",()=>{
  const s=start(draft());
  for(const star of seasons)for(const kind of terrain){
    const before=save(s),a=march("w1");
    before.star=star;before.worlds[1].type=kind;
    const expensive=star==="blue"||kind==="gas"&&star!=="gold"||kind==="ocean"&&star==="white";
    const cost=expensive?2:1;
    const after=play(before,a);
    assert.equal(before.ap-after.ap,cost,star+" "+kind);
    assert.equal(warband(after).world,"w1");
    assert.equal(after.ap-play(after,march("w0")).ap,star==="blue"?2:1);
    assert.equal(play({...before,actions:1,ap:1},a).ap,0);
    if(expensive)blocked({...before,ap:1},a);
    else assert.equal(play({...before,ap:1},a).ap,0);
    blocked({...before,ap:0},a);
  }
});

test("Fog previews and authoritative movement agree on the last AP, including a thaw after Winter",()=>{
  const c=draft();c.fog=true;c.star="blue";c.seasonLength=1;c.actions=3;
  c.worlds[1].type="garden";
  const winter=play(start(c),march("w1"));
  assert.equal(winter.ap,1);
  blocked(winter,march("w0"));
  const spring=play(winter,end,end,march("w0"));
  assert.equal(spring.star,"white");assert.equal(spring.ap,2);
});

test("Every terrain and seasonal modifier applies to the correct side, tactic and settlement owner",()=>{
  const c=draft();
  for(const f of c.fleets)f.world="w1";
  c.worlds[1].defence=3;
  const s=start(c),w=s.worlds[1];
  const tactics=["screen","intercept","broadside"];
  for(const star of seasons)for(const kind of terrain)for(const owner of [null,"p0","p1"]){
    s.star=star;w.type=kind;w.owner=owner;
    const mountain=kind==="ice"||kind==="forge";
    for(const tactic of tactics){
      const favoured={ocean:"screen",desert:"broadside",volcanic:"intercept"}[kind];
      const base=4+Number(tactic===favoured)+Number(star==="red"&&tactic==="intercept");
      const field=S.space(s,{...duel,tactic,counter:tactic});
      assert.deepEqual(field,{own:base+Number(mountain&&owner==="p0"),enemy:base+Number(mountain&&owner==="p1")},
        [star,kind,owner,tactic].join(" "));
    }
    const defence=3+(mountain?2:kind==="hive"?1:0);
    const battle=S.ground(s,"w1","p1");
    assert.equal(battle.ownBonus,owner==="p0"?defence:0);
    assert.equal(battle.enemyBonus,owner==="p1"?defence:0);
  }
});

test("Autumn Flank stacks with watchtower, high ground and tactic advantage, but camp raids ignore them all",()=>{
  const c=draft();D.setMode(c,"boarding");H.defaults(c);
  c.fog=true;c.star="red";c.worlds[0].site="relay";
  Object.assign(c.worlds[1],{owner:"p0",type:"ice"});
  const s=start(c),raid={type:"board",fleet:"p0f0",enemy:"p1f0",deck:"bridge",own:2,other:2};
  for(const board of [s,view(s,"p0"),view(s,"p1")]){
    assert.deepEqual(S.space(board,duel),{own:9,enemy:4});
    const b=S.board(board,raid);
    assert.deepEqual([b.ownBonus,b.enemyBonus],[0,0]);
  }
  const draw=play(s,raid);
  assert.deepEqual(draw.players.map(p=>p.score),[0,0]);
  assert.ok(draw.fleets.every(f=>f.hull===f.max));
  const field=play(s,{...duel,die:1,other:5});
  assert.equal(warband(field).hull,4);
  assert.equal(warband(field,"p1f0").hull,3);
});

test("Mountain defence stacks with a supplied keep, field support, provincial defences and an aimed shot",()=>{
  const c=draft();H.defaults(c);c.fog=true;
  Object.assign(c.worlds[1],{owner:"p0",type:"forge",defence:2,site:"bastion"});
  c.fleets[0].world="w1";
  for(const id of ["p0u0","p1u0"])D.place(c.units.find(u=>u.id===id),"w1");
  const s=play(start(c),{type:"strike",kind:"precision",fleet:"p0f0",enemy:"p1"});
  for(const board of [s,view(s,"p0"),view(s,"p1")]){
    const b=S.ground(board,"w1","p1");
    assert.deepEqual([b.ownBonus,b.enemyBonus],[10,0]);
  }
  const won=play(s,{type:"ground",world:"w1",enemy:"p1",own:0,other:9});
  assert.equal(won.worlds[1].owner,"p0");
  assert.equal(won.units.find(u=>u.id==="p0u0").wins,1);
});

test("An ambush requires a controlled woodland, a living attached regiment and an order",()=>{
  const c=woodland();
  // An opposing garrison can see the field without controlling it.
  D.place(c.units.find(u=>u.player==="p2"),"w1");
  const s=start(c);
  blocked(s,hide("p1f0"));
  blocked({...s,ap:0},hide());
  for(const kind of terrain.filter(k=>k!=="garden")){
    const other=save(s);other.worlds[1].type=kind;
    blocked(other,hide());
  }
  const enemy=save(s);warband(enemy,"p1f0").world="w1";
  blocked(enemy,hide());
  const routed=save(s);
  routed.worlds[0].type="garden";Object.assign(warband(routed),{hull:0,world:"w0"});
  blocked(routed,hide());
  const wiped=save(s);
  for(const u of troops(wiped))u.remaining=0;
  blocked(wiped,hide());
  const empty=save(s);
  for(const u of troops(empty))D.place(u,"w1");
  blocked(empty,hide());
  // A different friendly warband's regiments cannot set an ambush for it.
  empty.fleets.push({...D.fleet(empty.players[0],1),world:"w1"});
  D.place(empty.units[0],null,"p0f1");
  blocked(empty,hide());
  const waiting=play({...s,ap:1},hide());
  assert.equal(waiting.ap,0);
  assert.equal(warband(waiting).ambush,true);
  assert.deepEqual(waiting.units,s.units);
  assert.deepEqual(waiting.worlds,s.worlds);
});

test("Only one trap per province. Friendly marches leave it intact and only the first enemy loses cohesion",()=>{
  const c=woodland();
  c.fleets.push(D.fleet(c.players[0],1),{...D.fleet(c.players[1],1),world:"w2"});
  D.place(troops(c).at(-1),null,"p0f1");
  const s=play(start(c),hide(),march("w1","p0f1"));
  assert.equal(warband(s).ambush,true);
  assert.equal(warband(s,"p0f1").hull,4);
  blocked(s,hide());blocked(s,hide("p0f1"));
  const afterSupply=play(s,end),next=play(afterSupply,arrive);
  assert.equal(ownsAmbush(warband(next)),false);
  assert.equal(warband(next,"p1f0").hull,3);
  assert.equal(warband(next,"p1f0").world,"w1");
  assert.equal(next.ap,next.actions-1);
  assert.deepEqual(next.units,afterSupply.units);
  assert.match(journal(next),/ambush.*1 cohesion/i);
  const again=play(next,march("w1","p1f1"));
  assert.equal(warband(again,"p1f1").hull,4);
  assert.equal(warband(again,"p1f0").hull,3);
});

test("A trap expires when its warband marches or detaches its last regiment, not when one of several leaves",()=>{
  const s=play(start(woodland()),hide());
  assert.equal(ownsAmbush(warband(play(s,march("w0")))),false);
  const ids=troops(s).map(u=>u.id);
  const intoTown=units=>({type:"land",fleet:"p0f0",units});
  const last=play(s,intoTown(ids.slice(1)));
  assert.equal(troops(last).length,1);
  assert.equal(warband(last).ambush,true);
  const town=play(last,intoTown([ids[0]]));
  assert.equal(ownsAmbush(warband(town)),false);
  const joined=play(town,{type:"embark",fleet:"p0f0",units:ids});
  assert.equal(ownsAmbush(warband(joined)),false);
  assert.equal(warband(play(joined,end,arrive),"p1f0").hull,4);
});

test("A middle commander's trap remains across the season change until that commander takes another turn",()=>{
  const c=woodland(true);
  c.seasonLength=1;
  warband(c).world="w0";warband(c,"p1f0").world="w1";
  const placed=play(start(c),end,hide("p1f0"),end);
  assert.equal(placed.turn,"p2");
  const autumn=play(placed,end);
  assert.equal(autumn.turn,"p0");assert.equal(autumn.star,"red");
  assert.equal(warband(view(autumn,"p1"),"p1f0").ambush,true);
  const expired=play(autumn,end);
  assert.equal(expired.turn,"p1");
  assert.equal(ownsAmbush(warband(expired,"p1f0")),false);
  assert.equal(expired.ap,expired.actions);
  assert.equal(warband(play(expired,hide("p1f0")),"p1f0").ambush,true);
});

test("The trap flag is private even to a garrison in the woods. March previews reveal no trap",()=>{
  const c=woodland(true);
  D.place(c.units.find(u=>u.player==="p2"),"w1");
  const waiting=play(start(c),hide(),end);
  const without=save(waiting);delete warband(without).ambush;
  assert.equal(warband(view(waiting,"p0")).ambush,true);
  assert.ok(warband(view(waiting,"p2")));
  for(const id of ["p1","p2",null]){
    const v=view(waiting,id);
    assert.deepEqual(v,view(without,id));
    assert.doesNotMatch(JSON.stringify(v),/ambush/i);
  }
  assert.equal(S.error(waiting,arrive),S.error(without,arrive));
  assert.equal(S.error(view(waiting,"p1"),arrive),"");
  const hit=play(waiting,arrive);
  assert.equal(warband(hit,"p1f0").hull,3);
  for(const id of ["p0","p1"]){
    const v=view(hit,id);
    assert.ok(v.sight.includes("w1"));
    assert.match(v.log.at(-1).text,/ambush.*1 cohesion/i);
    assert.ok(v.fleets.every(f=>!ownsAmbush(f)));
  }
  assert.doesNotMatch(journal(view(hit,"p2")),/ambush/i);
  assert.deepEqual(view(hit,null).log,[]);
  const forged=view(waiting,"p2");
  warband(forged).ambush=true;
  assert.throws(()=>F.validateView(forged));
});

test("A routed attacker pays the full winter cost, returns home and learns no names, cards or sightings",()=>{
  const c=woodland(true);
  c.star="blue";warband(c,"p1f0").hull=1;
  const waiting=play(start(c),hide(),end);
  blocked({...waiting,ap:1},arrive);
  assert.equal(warband(waiting).ambush,true);
  const routed=play(waiting,arrive),v=view(routed,"p1");
  const f=warband(routed,"p1f0");
  assert.equal(f.world,c.players[1].home);assert.equal(f.hull,0);
  assert.equal(ownsAmbush(warband(routed)),false);
  assert.equal(routed.ap,routed.actions-2);
  assert.equal(v.sight.includes("w1"),false);
  assert.deepEqual(v.lastSeen,[]);assert.deepEqual(v.scans,[]);
  assert.equal(v.players[0].roster.units.length,0);
  assert.doesNotMatch(JSON.stringify(v),/Hidden sentinels|Secret lancers/);
  assert.match(journal(v),/ambush.*routed/i);
  assert.match(view(routed,"p0").log.at(-1).text,/ambush.*1 cohesion/i);
  assert.doesNotMatch(journal(view(routed,"p2")),/ambush/i);
  assert.deepEqual(view(routed,null).units,[]);
});

test("A roll of 5 intercepts scouts and preserves the trap. A roll of 4 foils it and the next march is safe",t=>{
  const c=woodland(true),waiting=play(start(c),hide(),end);
  const scout={type:"probe",fleet:"p1f0",to:"w1"};
  assert.ok(F.probeTargets(view(waiting,"p1"),"p1f0").includes("w1"));
  const roll=t.mock.method(Math,"random",()=>.75);
  const missed=play(waiting,{...scout,die:1});
  assert.equal(roll.mock.callCount(),1);
  const blind=view(missed,"p1");
  assert.equal(blind.log.at(-1).probeRoll,5);
  assert.equal(warband(missed).ambush,true);
  assert.equal(missed.ap,waiting.ap-1);
  assert.deepEqual(blind.lastSeen,[]);assert.deepEqual(blind.scans,[]);
  assert.doesNotMatch(JSON.stringify(blind),/ambush|Hidden sentinels|Secret lancers/i);
  assert.equal(warband(play(missed,arrive),"p1f0").hull,3);
  roll.mock.mockImplementation(()=>.55);
  const found=play(missed,{...scout,die:6}),report=view(found,"p1");
  assert.equal(roll.mock.callCount(),2);
  assert.equal(report.log.at(-1).probeRoll,4);
  assert.equal(found.ap,waiting.ap-2);
  assert.equal(ownsAmbush(warband(found)),false);
  assert.equal(report.sight.includes("w1"),false);
  assert.equal(report.scans[0].world,"w1");
  assert.ok(report.lastSeen.some(r=>r.id==="p0f0"));
  for(const id of ["p0","p1"])assert.match(view(found,id).log.at(-1).text,/ambush/i);
  for(const id of ["p2",null])assert.doesNotMatch(journal(view(found,id)),/ambush/i);
  const safe=play(found,arrive);
  assert.equal(warband(safe,"p1f0").hull,4);
  assert.equal(view(safe,"p1").scans.length,0);
});

test("Bad seasons, illegal traps and setting free traps through the initial deployment are rejected",()=>{
  const c=woodland(true),s=start(c);
  for(const value of [-1,4,1.5,null,"1",true,{},[]]){
    assert.throws(()=>S.validate({...s,seasonLength:value}));
    assert.throws(()=>F.validateView({...view(s,"p0"),seasonLength:value}));
  }
  for(const value of [false,1,"true",null,{},[]]){
    const bad=save(s);warband(bad).ambush=value;
    assert.throws(()=>S.validate(bad));
  }
  const waiting=play(s,hide());
  for(const edit of [
    q=>q.worlds[1].type="hive",
    q=>warband(q,"p1f0").world="w1",
    q=>troops(q).forEach(u=>D.place(u,"w1")),
    q=>{q.worlds[0].type="garden";Object.assign(warband(q),{world:"w0",hull:0});},
    q=>{
      q.fleets.push({...D.fleet(q.players[0],1),world:"w1",ambush:true});
      D.place(troops(q).at(-1),null,"p0f1");
    }
  ]){
    const bad=save(waiting);edit(bad);
    assert.throws(()=>S.validate(bad),String(edit));
  }
  warband(c).ambush=true;
  assert.throws(()=>S.create(c));
  const forged=F.seat(s,0);
  forged.fleets[0].ambush=true;
  assert.throws(()=>F.assemble(s,[forged,null,null],true));
  const initial=save(s);warband(initial).ambush=true;
  assert.throws(()=>F.assemble(initial,[null,null,null]));
});

for(const game of ["fifth","hh"])test(game+" retains its star, standard movement, combat and fleet orders regardless of terrain",()=>{
  const c=draft(game);c.fog=true;c.star="blue";
  c.worlds[0].type="garden";c.worlds[1].type="gas";
  const s=start(c);
  assert.equal(s.seasonLength,undefined);
  for(const length of [0,1,2,3])assert.throws(()=>S.validate({...s,seasonLength:length}));
  blocked(s,hide());
  const fake=save(s);warband(fake).ambush=true;
  assert.throws(()=>S.validate(fake));
  const moved=play(s,march("w1"));
  assert.equal(moved.ap,s.actions-1);
  assert.equal(play(moved,end,end).star,"blue");
  const battle=save(moved);
  warband(battle,"p1f0").world="w1";battle.star="red";
  for(const type of terrain){
    Object.assign(battle.worlds[1],{type,owner:"p0",defence:2});
    for(const tactic of ["intercept","broadside","screen"]){
      assert.deepEqual(S.space(battle,{...duel,tactic,counter:tactic}),{own:4,enemy:4});
    }
    assert.equal(S.ground(battle,"w1","p1").ownBonus,2);
  }
});
