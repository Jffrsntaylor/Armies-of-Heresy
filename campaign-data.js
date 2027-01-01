"use strict";

// Rosters are copied into a campaign once. Only catalogue keys and choices
// travel with it. Rebuild battle cards on the device that opens the file.
const CampaignData=(()=>{
  const A=typeof module==="undefined"?Army:require("./engine.js");
  const B=typeof module==="undefined"?BattleUnits:require("./battle-units.js");
  const palette=["#6dcaf1","#ff806a","#a0db87","#cc9cf8"];
  const types=["hive","ice","garden","forge","volcanic","ocean","desert","gas"];
  const names=["Karsk","Vesper","Talassar","Morholt","Ilex","Caligo","Gethsemane","Varda","Rime","Nacre","Vigil","Tyrian"];
  // The fields shared by saved campaigns and live rooms stay stable.
  // In the Old World they describe a province, its roads and its warbands.
  const provinces=["Highmarch","Greyford","Briarwood","Thornhold","Ashfen","White Pass",
    "Red Heath","Cinder Crag","Dunwall","Elmbridge","Stagwood","Iron Gate"];
  const terrain={hive:"Walled city",ice:"Snow pass",garden:"Woodland",forge:"Mountain hold",
    volcanic:"Badlands",ocean:"Riverlands",desert:"Heath",gas:"Marsh"};
  const provinceTypes=["hive","ocean","garden","forge","gas","ice","desert","volcanic"];
  const starters={
    fifth:[
      ["Imperial Guard","Imperium","Company Command Squad","Infantry Platoon","Veteran Squad","Leman Russ Squadron"],
      ["Chaos Space Marines","Chaos","Chaos Lord","Chaos Space Marines","Khorne Berzerkers","Chaos Dreadnought","Chaos Predator","Chaos Terminators","Raptors","Chaos Vindicator"]
    ],
    hh:[
      ["Blood Angels","Loyalist","Praetor","Tactical Squad","Assault Squad","Contemptor Dreadnought Talon","Predator Squadron"],
      ["Sons of Horus","Traitor","Centurion","Tactical Squad","Despoiler Squad","Castra Ferrum Dreadnought Talon","Justaerin Terminator Squad"]
    ],
    tow:[
      ["Kingdom of Bretonnia","Order","Duke","Men-At-Arms","Peasant Bowmen","Mounted Knights of the Realm","Field Trebuchet"],
      ["Warriors of Chaos","Destruction","Chaos Lord","Chaos Warriors","Chaos Marauders","Chaos Knights","Chaos Trolls"]
    ]
  };
  function starter(db,game,n){
    const [name,side,...choices]=starters[game][n];
    const f=db.factions.find(f=>f.name===name);
    const r={name,game,side,limit:1500,forces:[f.id],key:"starter-"+n,units:[]};
    for(const label of choices){
      const id=f.units.find(i=>db.nodes[i].name===label);
      if(!id)continue;
      const unit={id,key:"muster-"+r.units.length,faction:f.id,choices:{},extras:[],loadoutVersion:3};
      r.units.push(unit);
      const pick=(parent,child)=>{
        for(const c of A.evaluate(db,unit,side).chosen){
          if(c.n.name!==parent||!c.n.children?.length)continue;
          const o=A.options(db,c.n,c.path,unit.choices).find(o=>o.n.name===child);
          if(o){A.setQty(db,unit,o.path,1);return;}
        }
      };
      if(name==="Imperial Guard"){
        pick("Commander","Lord Castellan Creed");
        pick("Veterans","Colour Sergeant Kell");
        pick("Infantry Platoon","Conscripts");
        pick("Officer","Commander Chenkov");
        pick("Leman Russ Battle Tank","Knight Commander Pask");
      }
    }
    return r;
  }
  function cleanRoster(db,game,raw){
    const check=test=>{if(!test)throw Error("This roster does not match the current catalogue.");};
    const text=(value,max)=>typeof value==="string"&&value.length<=max;
    check(raw.game===game && text(raw.name,200) && text(raw.side,40) && text(raw.key,128) &&
      Number.isInteger(raw.limit)&&raw.limit>0 && raw.limit<=999999 &&
      Array.isArray(raw.forces)&&raw.forces.length>=1&&raw.forces.length<=2&&
      raw.forces.every(id=>db.factions.some(f=>f.id===id))&&Array.isArray(raw.units)&&raw.units.length<=1000);
    const used=new Set();
    const units=raw.units.map(x=>{
      check(typeof x.key==="string"&&/^[a-z0-9_-]{1,128}$/i.test(x.key)&&!used.has(x.key)&&raw.forces.includes(x.faction)&&
        db.factions.find(f=>f.id===x.faction).units.includes(x.id));
      used.add(x.key);
      const u={key:x.key,id:x.id,faction:x.faction,choices:{},extras:[],squadNames:{}};
      if([2,3].includes(x.loadoutVersion))u.loadoutVersion=x.loadoutVersion;
      for(const [path,q] of Object.entries(x.choices)){
        check(Number.isInteger(q)&&Math.abs(q)<=999999&&A.validPath(db,u,path));
        u.choices[path]=q;
      }
      for(const [path,label] of Object.entries(x.squadNames||{})){
        check(A.validPath(db,u,path,true)&&text(label,80));u.squadNames[path]=label;
      }
      for(const e of x.extras||[]){
        check(text(e.name,100)&&Number.isInteger(e.qty)&&Number.isInteger(e.cost));
        u.extras.push({name:e.name,qty:e.qty,cost:e.cost});
      }
      A.upgrade(db,u);
      return u;
    });
    return {key:raw.key,game,name:raw.name,side:raw.side,forces:[...raw.forces],limit:raw.limit,units};
  }
  function fleet(p,index,game=p.roster?.game){
    const first=game==="tow"?["Gilded Lances","Ashen Host","Wolf Guard","Oakbound"]:
      ["Resolute","Nightfall","Argent Wind","Last Oath"];
    return {id:p.id+"f"+index,player:p.id,name:first[Number(p.id.slice(1))]+(index?" "+(index+1):""),
      world:p.home,max:4,hull:4,attack:2,armor:2};
  }
  function muster(db,c,p,raw){
    const roster=cleanRoster(db,c.game,raw);
    const first=c.fleets.find(f=>f.player===p.id);
    const previous=c.units.filter(u=>u.player===p.id);
    const surface=previous[0]?.world;
    const garrison=surface&&previous.every(u=>u.world===surface);
    const units=B.build(db,roster).filter(u=>u.max>0).map((u,i)=>{
      const alias=raw.units.find(x=>x.key===u.key)?.inscriptions?.[u.slot]?.alias;
      return {id:p.id+"u"+i,source:u.id,player:p.id,name:alias||u.label,fleet:garrison?null:first.id,world:garrison?surface:null,
        max:u.max,remaining:u.max,points:u.report.cost,damage:null};
    });
    if(!units.length)throw Error("Choose a roster with at least one deployable unit.");
    p.roster=roster;
    c.units=c.units.filter(u=>u.player!==p.id).concat(units);
    if(c.mode==="defence"&&c.defender===p.id&&!garrison)garrisonCapital(c);
  }
  const place=(u,w,f=null)=>{u.world=w;u.fleet=f;};
  function pattern(c,style){
    const links=[];
    function add(a,b){
      if(a!==b&&!links.some(pair=>pair.includes(a)&&pair.includes(b)))links.push([a,b]);
    }
    const ids=c.worlds.map(w=>w.id),n=ids.length;
    ids.forEach((id,i)=>{
      if(style==="hub")add(ids[0],id);
      else{
        add(id,ids[(i+1)%n]);
        if(style==="web"&&i%3===0)add(id,ids[(i+2)%n]);
      }
    });
    c.links=links;
  }
  // Three-dimensional chart coordinates. Seeding perturbs positions inside
  // sectors, leaving room around the sun and avoiding random clusters.
  function arrange(c,layout){
    let random=c.seed>>>0;
    const next=()=>((random=(Math.imul(random,1664525)+1013904223)>>>0)/4294967296);
    if(c.game==="tow"){
      // A passable circuit keeps consecutive neighbours close on the flat
      // chart. The irregular frontier varies with the selected map seed.
      const frontier=[[-.91,.04],[-.39,-.69],[.47,-.82],[.93,-.06],[.43,.69],[-.42,.85]];
      c.worlds.forEach((w,i)=>{
        const a=Math.PI*(1+2*i/c.worlds.length);
        const r=layout==="ring"?.92:.65+.35*next();
        const [x,y]=c.seed===451&&layout==="spiral"&&c.worlds.length===6?frontier[i]:
          [r*Math.cos(a),r*Math.sin(a)];
        Object.assign(w,{x,y,z:0});
      });
      return;
    }
    c.worlds.forEach((w,i)=>{
      const fixed=c.seed===451&&c.worlds.length===6&&layout==="spiral";
      const a=Math.PI*(1+2*(i+(layout==="ring"||fixed?0:(next()-.5)*.23))/c.worlds.length);
      const r=fixed?[.96,.72,.94,.8,.91,.71][i]:layout==="ring"?.91:i%2?.48+next()*.2:.85+next()*.15;
      w.x=r*Math.cos(a);w.y=r*Math.sin(a);w.z=fixed?[0,.17,-.15,.11,-.1,.1][i]:(next()-.5)*.44;
    });
  }
  function resize(c,count,layout,routes){
    c.worlds.length=Math.min(c.worlds.length,count);
    while(c.worlds.length<count){
      const i=c.worlds.length;
      c.worlds.push({id:"w"+i,name:(c.game==="tow"?provinces:names)[i],type:(c.game==="tow"?provinceTypes:types)[i%8],value:i%3===0?1:i%3===1?3:2,
        defence:i%3===0?1:0,owner:null});
    }
    arrange(c,layout);pattern(c,routes);
    const exists=id=>c.worlds.some(w=>w.id===id);
    const taken=new Set(c.players.filter(p=>exists(p.home)).map(p=>p.home));
    for(const p of c.players){
      if(!exists(p.home)){
        p.home=c.worlds.find(w=>!taken.has(w.id)).id;taken.add(p.home);
        c.worlds.find(w=>w.id===p.home).owner=p.id;
      }
      for(const f of c.fleets)if(f.player===p.id&&!exists(f.world))f.world=p.home;
      for(const u of c.units)if(u.player===p.id&&u.world&&!exists(u.world))place(u,p.home);
    }
    if(c.mode==="defence"){
      const defender=c.players.find(p=>p.id===c.defender);
      if(defender&&(!exists(c.capital)||c.players.some(p=>p!==defender&&p.home===c.capital))){
        c.capital=defender.home;
        c.worlds.find(w=>w.id===c.capital).owner=c.defender;
        garrisonCapital(c);
      }
    }
  }
  function addPlayer(db,c,r){
    const i=c.players.length;
    const available=c.worlds.filter(w=>!c.players.some(p=>p.home===w.id));
    const home=available.find(w=>!w.owner&&w.id!==c.capital)||available.find(w=>w.id!==c.capital)||available[0];
    if(!home)throw Error(c.game==="tow"?"Add a province before adding another commander.":"Add a world before adding another commander.");
    if(c.mode==="defence"&&home.id===c.capital){
      c.capital=c.players.find(p=>p.id===c.defender).home;
      c.worlds.find(w=>w.id===c.capital).owner=c.defender;
      garrisonCapital(c);
    }
    const p={id:"p"+i,color:palette[i],name:r.name.trim().slice(0,160)||"Commander "+(i+1),home:home.id};
    const first=fleet(p,0,c.game);
    if(c.mode==="boarding")first.world=c.worlds[1].id;
    if(c.mode==="defence"){
      const lanes=approaches(c,c.capital);
      if(lanes.length)first.world=lanes[(i-1)%lanes.length];
    }
    c.fleets.push(first);muster(db,c,p,r);
    c.players.push(p);home.owner=p.id;
    return p;
  }
  function deploy(c,hot){
    c.players.forEach((p,i)=>{
      const fleets=c.fleets.filter(f=>f.player===p.id);
      for(const f of fleets)f.world=p.home;
      const units=c.units.filter(u=>u.player===p.id);
      units.forEach((u,j)=>place(u,null,fleets[j%fleets.length].id));
      if(!hot||i>1)return;
      fleets[0].world="w1";
      if(i===1)units.forEach(u=>place(u,"w1"));
    });
    if(hot)c.worlds[1].owner=c.players[1].id;
  }
  function garrisonCapital(c){
    const units=c.units.filter(u=>u.player===c.defender&&!u.omitted);
    for(const u of units)place(u,c.capital);
    if(units.length>1){
      const crew=units.find(u=>/veteran squad|tactical squad|men-at-arms/i.test(u.name))||units[1];
      place(crew,null,c.fleets.find(f=>f.player===c.defender).id);
    }
  }
  const approaches=(c,id)=>c.links.filter(edge=>edge.includes(id)).map(([a,b])=>a===id?b:a);
  // Reposition a draft for a new objective without touching its map, roster
  // choices, unit identities, fleet ratings or the player's turn limits.
  function setMode(c,mode,defenderId=c.players[0].id,capitalId){
    if(!["conquest","defence","boarding"].includes(mode))throw Error("Choose a campaign mode.");
    const defender=c.players.find(p=>p.id===defenderId);
    const capital=capitalId??defender?.home;
    if(mode==="defence"){
      if(!defender||!c.worlds.some(w=>w.id===capital))throw Error("Choose a defender and a capital.");
      if(c.players.some(p=>p!==defender&&p.home===capital))
        throw Error(c.game==="tow"?"Choose a capital outside the invaders’ home provinces.":"Choose a capital outside the invading players’ home worlds.");
    }
    c.mode=mode;delete c.defender;delete c.capital;
    for(const w of c.worlds)w.owner=c.players.find(p=>p.home===w.id)?.id||null;
    deploy(c,mode==="conquest");
    if(mode==="conquest")return "w1";
    if(mode==="boarding"){
      const rendezvous=c.worlds[1].id;
      for(const f of c.fleets)f.world=rendezvous;
      return rendezvous;
    }
    c.defender=defender.id;c.capital=capital;
    for(const w of c.worlds)w.owner??=defender.id;
    const lanes=approaches(c,capital);
    let index=0;
    for(const f of c.fleets){
      if(f.player===c.defender)f.world=capital;
      else if(lanes.length)f.world=lanes[index++%lanes.length];
    }
    garrisonCapital(c);
    return capital;
  }
  function preset(db,game,current=null,hot=true){
    const c={game,name:game==="tow"?"The Shattered Realms":"The Vesper Front",star:"gold",seed:451,
      roundLimit:6,target:15,actions:5,bonus:2,attrition:true,worlds:[],players:[],fleets:[],units:[]};
    if(game==="tow")c.seasonLength=1;
    resize(c,6,"spiral","web");
    const first=current?.units.length?current:starter(db,game,0);
    addPlayer(db,c,first);
    const enemy=starter(db,game,1);
    const p=addPlayer(db,c,first.forces[0]===enemy.forces[0]?starter(db,game,0):enemy);
    c.worlds[1].owner=null;p.home="w3";c.worlds[3].owner=p.id;
    deploy(c,hot);
    return c;
  }
  return {types,terrain,starter,cleanRoster,muster,fleet,place,resize,pattern,arrange,addPlayer,deploy,setMode,preset};
})();
if(typeof module!=="undefined")module.exports=CampaignData;
