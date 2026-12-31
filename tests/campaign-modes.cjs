"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const S=require("../campaign-state.js");
const D=require("../campaign-data.js");
const Battle=require("../battle-units.js");
const B=require("../battle-state.js");
global.window={catalogues:{}};
for(const game of ["fifth","hh","tow"])
  require((process.env.PUBLIC_BUILD?"../dist/site/data/":"../data/")+game+".js");
const {fifth}=window.catalogues;
const save=s=>JSON.parse(JSON.stringify(s));
const fleet=(s,id)=>s.fleets.find(f=>f.id===id);
const unit=(s,id)=>s.units.find(u=>u.id===id);
const cargo=(s,id)=>s.units.filter(u=>u.fleet===id);
const on=(s,w)=>s.units.filter(u=>u.world===w&&u.remaining);
const end={type:"end"};
const flagship="p0f0",raider="p1f0";
const raid={type:"board",fleet:flagship,enemy:raider,deck:"bridge",own:2,other:1};
const invade={type:"move",fleet:raider,to:"w0"};
const shoot={type:"space",fleet:raider,enemy:flagship,tactic:"intercept",counter:"broadside",die:6,other:1};
const assault={type:"ground",world:"w0",enemy:"p0",own:4,other:4};
const land=(s,f=raider)=>({type:"land",fleet:f,units:cargo(s,f).map(u=>u.id)});
function draft(mode="boarding",n=2){
  const c=D.preset(fifth,"fifth");
  while(c.players.length<n)D.addPlayer(fifth,c,D.starter(fifth,"fifth",0));
  D.setMode(c,mode);
  return c;
}
function play(s,...orders){
  for(const a of orders){
    const before=save(s);
    assert.equal(S.error(s,a),"",JSON.stringify(a));
    const next=S.apply(s,a);
    assert.deepEqual(save(s),before);
    s=save(next);
    assert(S.validate(s));
  }
  return s;
}
function invalid(s,a){
  const reason=S.error(s,a);
  assert(reason,JSON.stringify(a));
  assert.throws(()=>S.apply(s,a),{message:reason});
}

test("legacy conquest saves and explicit conquest share scoring and reject boarding actions",()=>{
  const original=S.create(D.preset(fifth,"fifth"));
  delete original.mode;
  assert.equal(S.validate(save(original)),true);
  const next=play(original,end,end);
  assert(next.players.some(p=>p.score>0));
  assert.deepEqual({...next,mode:"conquest"},play({...original,mode:"conquest"},end,end));
  invalid(original,raid);invalid({...original,mode:"conquest"},raid);
  assert.throws(()=>S.validate({...original,mode:"old"}),/mode/);
  const c=draft("defence");
  D.setMode(c,"conquest");
  assert.equal(c.capital,undefined);
  assert.equal(c.defender,undefined);
  assert.equal(S.orbit(S.create(c),"w1"),"contested");
});

for(const game of ["fifth","hh","tow"])test(game+" keeps roster identities in both new openings",()=>{
  const c=D.preset(window.catalogues[game],game);
  const keys=()=>c.units.map(u=>[u.id,u.name,u.source,u.points]);
  const original=keys();
  const capital=D.setMode(c,"defence");
  assert.equal(capital,c.players[0].home);
  assert.equal(c.defender,"p0");
  assert(on(c,capital).length>0);
  assert(cargo(c,flagship).length>0);
  assert(cargo(c,raider).length>0);
  assert(S.neighbors(c,capital).includes(fleet(c,raider).world));
  assert.deepEqual(keys(),original);
  const s=S.create(c);
  assert.equal(S.captor(s),null);
  const rendezvous=D.setMode(c,"boarding");
  assert(c.units.every(u=>u.fleet&&u.world===null));
  assert(c.fleets.every(f=>f.world===rendezvous));
  assert.deepEqual(keys(),original);
  assert.equal(S.income(S.create(c),"p0"),0);
  assert.equal(S.error(S.create(c),raid),"");
});

test("defence roles, capital and guard units remain valid after roster, world and player changes",()=>{
  const c=draft("defence");
  assert.equal(D.setMode(c,"defence","p1","w5"),"w5");
  assert.equal(c.defender,"p1");
  assert.equal(c.worlds[5].owner,"p1");
  D.muster(fifth,c,c.players[1],D.starter(fifth,"fifth",0));
  assert(on(c,"w5").length);
  assert(cargo(c,raider).length);
  S.create(c);
  D.resize(c,3,"ring","hub");
  assert.equal(c.capital,c.players[1].home);
  assert(on(c,c.capital).some(u=>u.player==="p1"));
  S.create(c);
  const free=c.worlds.find(w=>!c.players.some(p=>w.id===p.home));
  D.setMode(c,"defence","p1",free.id);
  D.addPlayer(fifth,c,D.starter(fifth,"fifth",0));
  assert.equal(c.capital,c.players[1].home);
  assert.notEqual(c.capital,c.players[2].home);
  S.create(c);
});

test("an invasion starts with assigned roles, control, a garrison and an embarked force",()=>{
  const c=draft("defence");
  assert.throws(()=>D.setMode(c,"defence","missing"),/defender/);
  assert.throws(()=>D.setMode(c,"defence","p0","w3"),/home/);
  assert.throws(()=>S.create({...c,capital:"w9"}),/capital/);
  assert.throws(()=>S.create({...c,defender:"x"}),/defender/);
  const empty=save(c);
  for(const u of on(empty,c.capital))D.place(u,null,flagship);
  assert.throws(()=>S.create(empty),/defending unit/);
  c.worlds[0].owner=null;
  assert.throws(()=>S.create(c),/control/);
  c.worlds[0].owner=c.defender;
  for(const u of cargo(c,raider))D.place(u,"w3");
  assert.throws(()=>S.create(c),/invasion force/);
  const boarding=draft();
  for(const u of cargo(boarding,raider))D.place(u,"w3");
  assert.throws(()=>S.create(boarding),/boarding party/);
});

test("defender holds until deadline, with zero territory income and no early VP win",()=>{
  const s=S.create({...draft("defence"),roundLimit:2,target:1});
  const next=play(s,end,end);
  assert.equal(next.round,2);
  assert.equal(next.winner,null);
  assert.equal(S.income(next,"p0"),0);
  assert.equal(S.income(next,"p1"),0);
  const complete=play(next,end,end);
  assert.equal(complete.winner,complete.defender);
  assert.equal(complete.ap,0);
  assert.deepEqual(complete.players.map(p=>p.score),[0,0]);
  assert.match(complete.log.at(-1).text,/defended Karsk/);
  invalid(complete,end);
});

test("invaders must clear orbit, land, win on the surface and hold through round end",()=>{
  const c=draft("defence");
  const contested=play(S.create(c),end,invade);
  invalid(contested,land(contested));
  const clear=play(contested,shoot);
  assert.equal(S.captor(clear),null);
  const landed=play(clear,land(clear));
  assert.equal(S.captor(landed),null);
  const brief=S.ground(landed,"w0","p0");
  assert.deepEqual([brief.ownBonus,brief.enemyBonus],[2,1]);
  const captured=play(landed,assault);
  assert.equal(S.captor(captured),"p1");
  assert.equal(captured.winner,null);
  const won=play(captured,end);
  assert.equal(won.winner,"p1");
  assert.match(won.log.at(-1).text,/secured Karsk/);
  const withdrew=play(captured,{type:"embark",fleet:raider,units:on(captured,"w0").map(u=>u.id)});
  assert.equal(S.captor(withdrew),null);
  assert.equal(play(withdrew,end).winner,null);
});

test("a third player can deny a capital with a blockade even after a successful invasion",()=>{
  const c=draft("defence",4);
  const s=play(S.create(c),end,invade,shoot,land(c),assault,end);
  assert.equal(S.captor(s),"p1");
  assert.equal(s.turn,"p2");
  const disputed=play(s,{...invade,fleet:"p2f0"},end,end);
  assert.equal(S.captor(disputed),null);
  assert.equal(disputed.winner,null);
  assert.equal(disputed.round,2);
});

test("defence allows shipboard raids to open a landing without giving raid VP",()=>{
  const c=draft("defence");
  const clear=play(S.create(c),end,invade,{...raid,fleet:raider,enemy:flagship});
  assert.equal(fleet(clear,flagship).hull,3);
  assert.equal(S.orbit(clear,"w0"),"p1");
  assert.equal(clear.players[1].score,0);
  assert.equal(play(clear,land(clear),assault,end).winner,"p1");
});

test("a bridge raid forces withdrawal and scores once without changing planetary control",()=>{
  const s=S.create({...draft(),target:2});
  const result=play(s,raid);
  assert.deepEqual(result.worlds,s.worlds);
  assert.equal(fleet(result,raider).hull,3);
  assert.notEqual(fleet(result,raider).world,fleet(s,raider).world);
  assert.equal(result.ap,s.actions-1);
  assert.equal(result.players[0].score,2);
  assert.equal(result.winner,null);
  assert.match(result.log.at(-1).text,/raids the bridge.*2 VP.*retreats/);
  assert.equal(play(result,end,end).winner,"p0");
});

test("engine sabotage persists, cannot be repeated in one turn, then disables the target next round",()=>{
  const s=S.create(draft()),engines={...raid,deck:"engines"};
  const result=play(s,engines);
  assert.equal(fleet(result,raider).hull,2);
  assert.equal(fleet(result,raider).world,fleet(s,raider).world);
  assert.equal(fleet(result,flagship).boardedRound,1);
  invalid(result,engines);
  const disabled=play(result,end,end,engines);
  assert.equal(fleet(disabled,raider).hull,0);
  assert.equal(fleet(disabled,raider).world,s.players[1].home);
  assert.equal(cargo(disabled,raider).length,cargo(s,raider).length);
  assert.equal(disabled.players[0].score,4);
  assert.equal(fleet(play(disabled,end,{type:"repair",fleet:raider}),raider).hull,4);
});

test("hangar raids evacuate enemy cargo, leaving the fleet and third-party units in place",()=>{
  const s=S.create(draft("boarding",3)),others=cargo(s,"p2f0");
  const result=play(s,{...raid,deck:"hangar"});
  assert.equal(fleet(result,raider).hull,4);
  assert.equal(cargo(result,raider).length,0);
  assert.equal(on(result,s.players[1].home).length,cargo(s,raider).length);
  assert.deepEqual(cargo(result,"p2f0"),others);
  assert.equal(S.orbit(result,fleet(s,raider).world),"contested");
});

test("selected Imperial Guard boarders keep wounds and destroyed units return home",()=>{
  const s=S.create(draft()),force=cargo(s,flagship);
  const conscripts=force.find(u=>u.name==="Conscripts");
  const command=force.find(u=>u.name==="Company Command Squad");
  const a={...raid,deck:"engines",units:[conscripts.id,command.id]};
  const b=S.board(s,a);
  assert.deepEqual(b.own.map(u=>u.id).sort(),a.units.slice().sort());
  assert.deepEqual(b.enemy,cargo(s,raider));
  assert.deepEqual([b.ownBonus,b.enemyBonus],[0,0]);
  const cards=Battle.build(fifth,s.players[0].roster),state=B.create("fifth",cards);
  const card=cards.find(u=>u.id===conscripts.source);
  B.adjust(card,state,-3);
  const damage={damage:state.units[card.id].damage,status:[]};
  const losses=[{id:conscripts.id,remaining:B.remaining(card,state),damage},{id:command.id,remaining:0}];
  const result=play(s,{...a,losses});
  assert.equal(unit(result,conscripts.id).remaining,17);
  assert.deepEqual(unit(result,conscripts.id).damage,damage);
  assert.equal(unit(result,conscripts.id).fleet,flagship);
  assert.equal(unit(result,command.id).world,s.players[0].home);
  assert.equal(unit(result,command.id).fleet,null);
  assert.equal(unit(result,command.id).remaining,0);
  for(const u of force.filter(u=>!a.units.includes(u.id)))assert.deepEqual(unit(result,u.id),u);
  const restored=play(result,{type:"replace",unit:command.id});
  assert.equal(unit(restored,command.id).remaining,command.max);
});

test("a repelled raid awards one VP to the defender, with a wipe overriding the raw score and attrition optional",()=>{
  const c=draft();
  c.attrition=false;c.target=1;
  const s=S.create(c),u=cargo(s,flagship)[0];
  const result=play(s,{...raid,units:[u.id],own:50,losses:[{id:u.id,remaining:0}]});
  assert.equal(fleet(result,flagship).hull,3);
  assert.deepEqual(unit(result,u.id),u);
  assert.deepEqual(result.players.map(p=>p.score),[0,1]);
  assert.equal(play(result,end,end).winner,"p1");
});

test("drawn raids consume an order with no fleet effects or points, including mutual annihilation",()=>{
  const s=S.create({...draft(),roundLimit:1});
  const draw=play(s,{...raid,own:1});
  assert.deepEqual(draw.players.map(p=>p.score),[0,0]);
  assert.equal(fleet(draw,flagship).hull,4);
  assert.equal(fleet(draw,raider).hull,4);
  assert.equal(draw.ap,s.ap-1);
  assert.equal(play(draw,end,end).winner,"draw");
  const wiped=play(s,{...raid,losses:s.units.map(u=>({id:u.id,remaining:0}))});
  assert(wiped.units.every(u=>!u.fleet&&!u.remaining));
  assert.equal(play(wiped,end,end).winner,"draw");
});

test("boarding rejects empty, duplicated, off-ship, opposing or unknown parties and bad results",()=>{
  const s=S.create(draft()),u=cargo(s,flagship)[0],other=cargo(s,raider)[0];
  for(const bad of [{deck:"mine"},{enemy:flagship},{fleet:raider},{enemy:"missing"},{units:[]},
    {units:[u.id,u.id]},{units:[other.id]},{units:["missing"]},{units:"all"},{own:-1},{other:1.5},
    {units:[u.id],losses:[{id:cargo(s,flagship)[1].id,remaining:0}]},{losses:[{id:u.id,remaining:u.max+1}]}])
    invalid(s,{...raid,...bad});
  const separate=play(s,{type:"move",fleet:flagship,to:S.neighbors(s,fleet(s,flagship).world)[0]});
  invalid(separate,raid);
  const empty=save(s);
  for(const u of cargo(empty,raider))D.place(u,"w3");
  invalid(empty,raid);
  fleet(empty,raider).boardedRound=3;
  assert.throws(()=>S.validate(empty),/boarding/);
});
