"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const S=require("../campaign-state.js");
const D=require("../campaign-data.js");
const sample=require("./codex-examples.cjs");
const Battle=require("../battle-units.js");
const B=require("../battle-state.js");
global.window={catalogues:{}};
for(const game of ["fifth","hh","tow"])
  require((process.env.PUBLIC_BUILD?"../dist/site/data/":"../data/")+game+".js");

// Vanguard and raiders have units aboard their ships and on the same
// defended planet. Either player can win in space or on the surface.
function setup(n=2){
  const c={name:"Relief of Vesper",game:"fifth",star:"blue",seed:451,
    roundLimit:6,target:15,actions:5,bonus:2,attrition:true,
    players:[],worlds:[],fleets:[],links:[],units:[]};
  for(let i=0;i<=n;i++){
    c.worlds.push({id:"w"+i,name:["Vesper","Karsk","Tyrian","Vigil","Gethsemane"][i],
      type:"hive",x:i/4,y:0,z:.2,value:i?1:3,defence:i?0:1,owner:i?"p"+(i-1):"p0"});
    if(i)c.links.push(["w0","w"+i]);
  }
  for(let i=0;i<n;i++){
    const player="p"+i,fleet="f"+i;
    c.players.push({id:player,name:["Guard","Raiders","Sons","Fists"][i],
      color:"#224466",home:"w"+(i+1),roster:{name:"Playing copy",units:[]}});
    c.fleets.push({id:fleet,name:"Ship "+i,player,world:"w0",max:4,hull:4,attack:2,armor:2});
    for(let j=0;j<2;j++)c.units.push({id:"u"+i+j,name:"Squad "+i+j,player,source:"s"+j,points:100,
      world:j?"w0":null,fleet:j?null:fleet,max:10,remaining:10,damage:null});
  }
  return c;
}
const move={type:"move",fleet:"f0",to:"w1"};
const space={type:"space",fleet:"f0",enemy:"f1",tactic:"broadside",counter:"screen",die:4,other:4};
const land={type:"land",fleet:"f0",units:["u00"]};
const ground={type:"ground",world:"w0",enemy:"p1",own:3,other:5};
const end={type:"end"};
const unit=(s,id)=>s.units.find(u=>u.id===id);
const ship=(s,id)=>s.fleets.find(f=>f.id===id);
const save=s=>JSON.parse(JSON.stringify(s));
function play(s,...orders){
  for(const order of orders){
    const before=save(s);
    assert.equal(S.error(s,order),"");
    const next=S.apply(s,order);
    assert.equal(S.validate(next),true);
    assert.deepEqual(s,before);
    assert.deepEqual(save(next),next);
    s=next;
  }
  return s;
}
function invalid(s,order){
  const before=save(s),reason=S.error(s,order);
  assert(reason,JSON.stringify(order));
  assert.throws(()=>S.apply(s,order),{message:reason});
  assert.deepEqual(s,before);
}

test("campaign uses independent player copies with stable unit identities",()=>{
  const c=setup();
  const s=S.create(c);
  s.players[0].roster.units.push("x");s.units[0].remaining=8;
  assert.deepEqual(c,setup());
  assert.equal(s.players[1].roster.units.length,0);
  assert.equal(unit(s,"u10").remaining,10);
  assert.deepEqual([s.round,s.ap,s.turn,s.winner],[1,5,"p0",null]);
  const next=play(s,move);
  next.players[0].roster.units.push("y");
  assert.deepEqual(s.players[0].roster.units,["x"]);
});

test("invalid boards, owners, references, strengths, turns and route networks are rejected",()=>{
  const valid=S.create(setup());
  for(const change of [
    s=>s.players.pop(),s=>s.players[1].id="p0",s=>s.players[0].color="red",
    s=>s.players[0].home="missing",s=>s.players[1].name=" ",
    s=>s.worlds.pop(),s=>s.worlds[0].owner="none",s=>s.worlds[0].defence=-1,
    s=>s.worlds[0].z=Infinity,s=>s.worlds[1].id="__proto__",s=>s.seed=NaN,
    s=>s.links.pop(),s=>s.links.push(["w1","w0"]),s=>s.links.push(["w0","w0"]),
    s=>s.links.push(["w2","w9"]),s=>s.links.push(["w0","w1","w2"]),
    s=>s.units[0].world="w1",s=>s.units[1].world=null,s=>s.units[0].remaining=11,
    s=>s.units[0].fleet="f1",s=>s.units[0].source=s.units[1].source,
    s=>s.units[1].wins=2,s=>s.units[0].battles="two",
    s=>s.units[0].player="draw",s=>s.fleets[0].hull=5,s=>s.fleets[1].world="bad",
    s=>s.fleets[1].hull=0,s=>s.fleets[0].attack=1.5,s=>s.attrition="yes",
    s=>s.round=0,s=>s.actions=0,s=>s.ap=6,s=>s.turn="contested",s=>s.winner="bad",
    s=>s.log[0].text={},s=>s.log[0].round=2,s=>s.players[0].score=-1
  ]){
    const s=save(valid);
    change(s);
    assert.throws(()=>S.validate(s),change.toString());
  }
});

test("one action per lane, withdrawal is legal, cargo stays with the ship and transfers are atomic",()=>{
  const initial=S.create(setup());
  assert.deepEqual(S.neighbors(initial,"w0"),["w1","w2"]);
  assert.equal(S.orbit(initial,"w0"),"contested");
  invalid(initial,land);
  invalid(initial,{...land,type:"embark",units:["u01"]});
  invalid(initial,{...move,fleet:"f1"});
  invalid(initial,{...move,to:"w0"});
  const home=play(initial,move);
  assert.equal(home.ap,4);
  assert.equal(S.orbit(home,"w0"),"p1");
  assert.equal(unit(home,"u00").world,null);
  assert.equal(ship(home,unit(home,"u00").fleet).world,"w1");
  invalid(home,{...move,to:"w2"});
  for(const units of [[],["u00","u00"],["u01"],["u00","u11"],["u00","missing"]])
    invalid(home,{...land,units});
  const onWorld=play(home,land);
  assert.equal(unit(onWorld,"u00").world,"w1");
  assert.equal(unit(onWorld,"u00").fleet,null);
  const back=play(onWorld,{...land,type:"embark"});
  assert.deepEqual(back.units,home.units);
});

test("tactical advantage cycles and both dice are checked without rolling in previews",()=>{
  const s=S.create(setup());
  for(const [tactic,counter] of [["broadside","screen"],["screen","intercept"],["intercept","broadside"]]){
    const a={...space,tactic,counter};
    assert.deepEqual(S.space(s,a),{own:6,enemy:4});
    assert.deepEqual(S.space(s,{...a,tactic:counter,counter:tactic}),{own:4,enemy:6});
    assert.deepEqual(S.space(s,{...a,counter:tactic}),{own:4,enemy:4});
    const win=play(s,a),loss=play(s,{...a,tactic:counter,counter:tactic});
    assert.equal(ship(win,"f1").hull,3);
    assert.equal(ship(win,"f1").world,"w2");
    assert.equal(ship(loss,"f0").world,"w1");
    assert.match(win.log.at(-1).text,/Ship 0 wins.*Ship 1 retreats to Tyrian/);
  }
  for(const bad of [{die:0},{other:7},{die:4.2},{tactic:"other"},{counter:"constructor"},{enemy:"f0"},{enemy:"f9"}])
    invalid(s,{...space,...bad});
  invalid(play(s,move),space);
  const random=Math.random;
  try{
    let rolls=0;
    Math.random=()=>++rolls===1 ? .999 : 0;
    const rolled=play(s,{...space,die:null,other:undefined});
    assert.equal(rolls,2);
    assert.equal(ship(rolled,"f1").hull,2);
    assert.match(rolled.log.at(-1).text,/6 \+ 6 = 12.*1 \+ 4 = 5/);
  }finally{Math.random=random;}
});

test("ships can specialise in firepower, armour or mixed tactics",()=>{
  const c=setup();
  c.fleets[0].attack=4;c.fleets[0].armor=1;
  c.fleets[1].attack=2;c.fleets[1].armor=3;
  const s=S.create(c);
  const pair=tactic=>S.space(s,{...space,tactic,counter:tactic});
  assert.deepEqual(pair("broadside"),{own:8,enemy:4});
  assert.deepEqual(pair("screen"),{own:2,enemy:6});
  assert.deepEqual(pair("intercept"),{own:5,enemy:5});
  assert.deepEqual(S.space(s,space),{own:10,enemy:6});
});

test("disabled fleets withdraw to reserve with cargo and can be refitted even when home is besieged",()=>{
  const c=setup();
  for(const f of c.fleets)f.hull=1;
  const s=play(S.create(c),{...space,counter:"broadside"});
  assert.equal(S.orbit(s,"w0"),null);
  assert.equal(S.orbit(s,"w1"),null);
  assert.equal(unit(s,"u00").fleet,"f0");
  assert.equal(ship(s,"f0").hull,0);
  invalid(s,move);invalid(s,land);
  const attack=play(s,{type:"repair",fleet:"f0"},{...move,to:"w0"},{...move,to:"w2"},end);
  assert.equal(S.supplied(attack,"w2","p1"),false);
  const response=play(attack,{type:"repair",fleet:"f1"});
  assert.equal(S.orbit(response,"w2"),"contested");
  assert.equal(ship(response,"f1").hull,4);
  invalid(response,{type:"repair",fleet:"f1"});
});

test("three-way orbit requires clearing every enemy before landing, and the last garrison determines ownership",()=>{
  let s=play(S.create(setup(3)),space);
  assert.equal(S.orbit(s,"w0"),"contested");
  invalid(s,land);
  s=play(s,{...space,enemy:"f2"},land,{...ground,own:8});
  assert.equal(S.orbit(s,"w0"),"p0");
  assert.equal(unit(s,"u11").fleet,"f1");
  assert.equal(unit(s,"u21").world,"w0");
  assert.equal(S.income(s,"p0"),1);
  s=play(s,{...ground,enemy:"p2",own:8});
  assert.equal(S.income(s,"p0"),4);
  assert.equal(unit(s,"u21").fleet,"f2");
  assert.equal(s.ap,0);
  invalid(s,move);
  assert.equal(play(s,end).turn,"p1");
});

test("a twelve-world network accepts four naval groups of eight fleets and finds alternate supply routes",()=>{
  const c=setup(4);
  for(let i=c.worlds.length;i<12;i++)c.worlds.push({...c.worlds[0],id:"w"+i,name:"Outpost "+i,x:-i/12});
  for(const ship of c.fleets.slice()){
    for(let i=1;i<=7;i++)c.fleets.push({...ship,id:ship.id+"s"+i,name:ship.name+" / "+i,
      world:c.players.find(p=>p.id===ship.player).home});
  }
  for(let i=2;i<=4;i++)c.worlds[i].owner="p0";
  for(let i=5;i<=11;i++)c.links.push(["w"+(i-1),"w"+i]);
  c.links.push(["w1","w4"]);
  const s=S.create(c);
  assert.equal(S.orbit(s,"w0"),"contested");
  assert(!S.supplied(s,"w11","p0"));
  // Reroute through a friendly harbour without moving the main force.
  const rerouted=S.create({...c,links:c.links.concat([["w5","w1"]])});
  assert(S.supplied(rerouted,"w11","p0"));
  const blocked=play(rerouted,{...move,fleet:"f0s1",to:"w5"},end,end,end,
    {type:"move",fleet:"f3s1",to:"w5"});
  assert.equal(S.orbit(blocked,"w5"),"contested");
  assert(!S.supplied(blocked,"w11","p0"));
  c.fleets.push({...c.fleets[0],id:"too-many"});
  assert.throws(()=>S.create(c),/fleets/);
});

test("evacuation places survivors on the nearest active ship ahead of a distant flagship",()=>{
  const c=setup();
  c.fleets[0].world="w1";
  c.fleets.push({...c.fleets[0],id:"relief",name:"Relief",world:"w0"});
  const result=play(S.create(c),ground);
  assert.equal(unit(result,"u01").fleet,"relief");
  assert.equal(unit(result,"u00").fleet,"f0");
  const reserve=setup();
  reserve.fleets[0].world="w1";reserve.fleets[0].hull=0;
  const routed=play(S.create(reserve),ground);
  assert.equal(unit(routed,"u01").fleet,"f0");
  const ready=play(routed,{type:"repair",fleet:"f0"},{...land,units:["u01"]});
  assert.equal(unit(ready,"u01").world,"w1");
});

test("orbital support reverses a tabletop loss, while a contest suppresses support and income",()=>{
  const s=S.create(setup());
  const brief=S.ground(s,"w0","p1");
  assert.equal(brief.ownBonus,1);
  assert.equal(brief.enemyBonus,0);
  assert.deepEqual(brief.own.map(u=>u.id),["u01"]);
  assert.equal(S.income(s,"p0"),1);
  const undefended=play(s,ground);
  assert.equal(undefended.worlds[0].owner,"p1");
  assert.equal(unit(undefended,"u01").fleet,"f0");
  assert.equal(S.income(undefended,"p1"),1);
  const rescue=play(s,space,land);
  const support=S.ground(rescue,"w0","p1");
  assert.equal(support.ownBonus,3);
  assert.equal(support.own.length,2);
  const held=play(rescue,ground);
  assert.equal(held.worlds[0].owner,"p0");
  assert.equal(unit(held,"u11").fleet,"f1");
  assert.equal(S.income(held,"p0"),4);
  assert.match(held.log.at(-1).text,/3 \+ 3 = 6.*5 \+ 0 = 5.*Guard wins/);
  const tie=play(rescue,{...ground,other:6});
  assert.equal(unit(tie,"u11").world,"w0");
  assert.equal(S.income(tie,"p0"),1);
});

test("orbital blockade cuts downstream supply, income, repairs and replacements until the route opens",()=>{
  const c=setup();
  c.worlds[2].owner="p0";
  c.units[1].world="w2";c.units[1].remaining=2;
  c.units[3].world="w1";
  c.fleets[0].world="w2";c.fleets[0].hull=2;
  c.fleets[1].hull=1; // A retreat to either adjacent world would also cut the line.
  const s=S.create(c);
  const replace={type:"replace",unit:"u01"},repair={type:"repair",fleet:"f0"};
  assert.equal(S.supplied(s,"w2","p0"),false);
  assert.equal(S.income(s,"p0"),1);
  invalid(s,replace);invalid(s,repair);
  const open=play(s,{...move,to:"w0"},space);
  assert.equal(S.supplied(open,"w2","p0"),true);
  const fixed=play(open,replace,repair);
  assert.equal(unit(fixed,"u01").remaining,10);
  assert.equal(ship(fixed,"f0").hull,4);
  invalid(fixed,replace);
});

test("wipes override VP, preserve identities and return casualties to home for replacements",()=>{
  const s=S.create(setup());
  const loss={id:"u01",remaining:0,damage:{damage:{0:1},status:[]}};
  const lost=play(s,{...ground,own:100,losses:[loss]});
  assert.equal(lost.worlds[0].owner,"p1");
  assert.equal(unit(lost,"u01").world,"w1");
  assert.equal(unit(lost,"u01").remaining,0);
  assert.deepEqual(unit(lost,"u01").damage,loss.damage);
  loss.damage.damage[0]=9;
  assert.equal(unit(lost,"u01").damage.damage[0],1);
  invalid(lost,ground);
  const recovered=play(lost,{type:"replace",unit:"u01"});
  assert.equal(unit(recovered,"u01").damage,null);
  assert.equal(unit(recovered,"u01").remaining,10);
  const both=play(s,{...ground,losses:[{id:"u01",remaining:0},{id:"u11",remaining:0}]});
  assert.equal(both.worlds[0].owner,null);
  assert.equal(unit(both,"u11").world,"w2");
});

test("attrition can be disabled without undoing a rout or ignoring a wipe",()=>{
  const s=S.create({...setup(),attrition:false});
  const result=play(s,{...ground,own:80,losses:[{id:"u01",remaining:0},{id:"u11",remaining:3}]});
  assert.equal(result.worlds[0].owner,"p1");
  assert.equal(unit(result,"u01").fleet,"f0");
  assert.equal(unit(result,"u01").remaining,10);
  assert.equal(unit(result,"u11").remaining,10);
});

test("a home garrison can recover under siege but needs orbital control to restore income",()=>{
  const c=setup();
  c.worlds[1].owner="p1";c.fleets[1].world="w1";
  c.units[1].world="w1";c.units[1].remaining=0;
  const s=play(S.create(c),{type:"replace",unit:"u01"});
  assert.equal(s.worlds[1].owner,"p0");
  assert.equal(S.income(s,"p0"),0);
  const reopened=play(s,move,space);
  assert.equal(S.income(reopened,"p0"),1);
});

test("a neutral world changes hands upon landing, and a final embarkation leaves its flag behind",()=>{
  const c=setup();
  c.worlds[1].owner=null;
  const deployed=play(S.create(c),move,land);
  assert.equal(deployed.worlds[1].owner,"p0");
  const departed=play(deployed,{...land,type:"embark"},{...move,to:"w0"});
  assert.equal(departed.worlds[1].owner,"p0");
  assert.equal(S.income(departed,"p0"),1);
});

test("manual losses clear stale wound details but unchanged units keep partial wounds",()=>{
  const s=S.create(setup()),damage={damage:{0:1},status:[]};
  unit(s,"u01").damage=damage;
  const replace={type:"replace",unit:"u01"};
  invalid(s,replace);
  const victory=play(s,space,ground);
  assert.deepEqual(unit(victory,"u01").damage,damage);
  assert.equal(unit(play(victory,replace),"u01").damage,null);
  const manual=play(s,space,{...ground,losses:[{id:"u01",remaining:6}]});
  assert.equal(unit(manual,"u01").damage,null);
  assert.equal(unit(manual,"u01").remaining,6);
});

test("ground orders reject alien casualties, double counting, healing and bad scores",()=>{
  const s=S.create(setup()),x={id:"u01",remaining:3};
  assert.equal(S.error(s,{type:"ground",world:"w0",enemy:"p1"}),"");
  assert.throws(()=>S.apply(s,{type:"ground",world:"w0",enemy:"p1"}),/scores/);
  for(const bad of [{world:"w1"},{enemy:"p0"},{own:-1},{other:1.2},{own:1e7},{other:"5"}])
    invalid(s,{...ground,...bad});
  for(const losses of [[x,x],[{...x,id:"u10"}],[{...x,id:"no"}],[{...x,remaining:11}],[{...x,remaining:-1}]])
    invalid(s,{...ground,losses});
});

test("all commanders act before scoring, early victory waits for the round and time limits can draw",()=>{
  const s=S.create({...setup(4),target:1});
  const waiting=play(s,end,end,end);
  assert.equal(waiting.winner,null);
  assert.equal(waiting.turn,"p3");
  assert.equal(waiting.round,1);
  assert.deepEqual(waiting.players.map(p=>p.score),[0,0,0,0]);
  const drawn=play(waiting,end);
  assert.equal(drawn.winner,"draw");
  assert.equal(drawn.ap,0);
  invalid(drawn,end);invalid(drawn,move);
  const c=setup();
  c.roundLimit=2;c.target=0;c.worlds[1].value=2;
  const next=play(S.create(c),end,end);
  assert.equal(next.winner,null);
  assert.equal(next.round,2);
  assert.equal(next.turn,"p0");
  const won=play(next,end,end);
  assert.equal(won.round,2);
  assert.equal(won.winner,"p0");
  assert.deepEqual(won.players.map(p=>p.score),[4,2]);
  assert.equal(play(S.create({...c,target:2}),end,end).winner,"p0");
});

for(const game of ["fifth","hh","tow"])test(game+" plays a full orbital landing with personalised rosters",()=>{
  const db=window.catalogues[game],roster=sample(db,game),before=save(roster);
  const s=S.create(D.preset(db,game,roster));
  const [p,q]=s.players;
  const f=s.fleets.find(f=>f.player===p.id),op=s.fleets.find(f=>f.player===q.id);
  const force=s.units.filter(u=>u.player===p.id);
  const cards=Battle.build(db,p.roster);
  assert.deepEqual(force.map(u=>u.source),cards.map(u=>u.id));
  if(game==="fifth"){
    assert.ok(force.some(u=>u.name==="Winter Levy"&&u.max===20));
    assert.ok(force.some(u=>u.name.includes("Pask")));
  }
  const cargo={type:"land",fleet:f.id,units:force.map(u=>u.id)};
  invalid(s,cargo);
  const moved=play(s,{...space,fleet:f.id,enemy:op.id,die:6,other:1},cargo);
  const b=S.ground(moved,f.world,q.id);
  assert.equal(b.own.length,cards.length);
  assert.equal(b.ownBonus,s.bonus);
  const result=play(moved,{type:"ground",world:f.world,enemy:q.id,own:3,other:4});
  assert.equal(result.worlds.find(w=>w.id===f.world).owner,p.id);
  assert.deepEqual(save(roster),before);
});

test("all 98 army lists can land, record ground damage and score the round, preserving each deployable card",()=>{
  let lists=0,cards=0;
  for(const [game,db] of Object.entries(window.catalogues)){
    for(const f of db.factions){
      const units=f.units.map((id,i)=>({id,key:"u"+i,faction:f.id,choices:{},extras:[],loadoutVersion:3}));
      const roster={game,units,key:"sample",name:f.name,forces:[f.id],side:f.side||"Loyalist",limit:999999};
      const s=S.create(D.preset(db,game,roster));
      const [p,q]=s.players;
      const f1=s.fleets.find(f=>f.player===p.id),f2=s.fleets.find(f=>f.player===q.id);
      const all=s.units.filter(u=>u.player===p.id).map(u=>u.id);
      const open=S.apply(s,{...space,fleet:f1.id,enemy:f2.id,die:6,other:1});
      const landed=S.apply(open,{type:"land",fleet:f1.id,units:all});
      const deployed=S.ground(landed,f1.world,q.id).own;
      assert.equal(deployed.length,all.length,f.name);
      const entries=Battle.build(db,p.roster),state=B.create(game,entries);
      const bySource=new Map(entries.map(u=>[u.id,u]));
      const losses=deployed.map((unit,i)=>{
        const u=bySource.get(unit.source);
        assert.equal(u.max,unit.remaining);
        // Keep at least one survivor, even if every entry is a lone vehicle.
        if(i||u.max>1||B.health(u,state,0)>1)B.wound(u,state,0,-1);
        const {damage}=state.units[u.id];
        return {id:unit.id,remaining:B.remaining(u,state),damage:Object.keys(damage).length?{damage,status:[]}:null};
      });
      const result=S.apply(landed,{type:"ground",world:f1.world,enemy:q.id,own:3,other:4,losses});
      assert.equal(result.worlds.find(w=>w.id===f1.world).owner,p.id,f.name);
      assert.equal(result.units.length,s.units.length,f.name);
      const scored=save(S.apply(S.apply(result,end),end));
      assert.equal(S.validate(scored),true);
      assert.equal(scored.players[0].score,S.income(result,p.id),f.name);
      for(const loss of losses){
        const saved=unit(scored,loss.id);
        assert.equal(saved.remaining,loss.remaining);
        assert.deepEqual(saved.damage,loss.damage);
      }
      cards+=all.length;lists++;
    }
  }
  assert.equal(lists,98);
  assert.equal(cards,4997);
});
