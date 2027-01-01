"use strict";

// Public and local play share the same order engine. This view only builds
// orders and encounter snapshots, leaving AP, authority and saves to Campaign.
const CampaignModes=(()=>{
  const S=CampaignState,D=CampaignData;
  const names={conquest:"Planetary conquest",defence:"System defence",boarding:"Boarding actions"};
  const tow=s=>s.game==="tow";
  const modes=s=>tow(s)?{conquest:"Conquest",defence:"Capital defence",boarding:"Camp raids"}:names;
  const decks={
    bridge:["Bridge","Take command. The target loses 1 hull and retreats."],
    engines:["Engines","Wreck the drives. The target loses 2 hull."],
    hangar:["Hangar","Clear the launch bays. Surviving defenders return to the surface of their home world."]
  };
  const stations={
    bridge:["Command dais","Vox relay","Navigation vault"],
    engines:["Reactor core","Coolant valves","Drive controls"],
    hangar:["Flight control","Launch ramp","Cargo lift"]
  };
  const layouts={
    bridge:"Put the command dais in the centre with a side chamber on each flank.",
    engines:"Build two narrow service corridors around a central reactor.",
    hangar:"Leave the flight deck open and place cargo cover along both edges."
  };
  // The same three order keys let old campaigns resume a raid. The
  // objectives shown in Battle Mode are the ones in the tabletop brief.
  const camps={
    bridge:["Command tent","Seize the enemy standard. The defending warband loses 1 cohesion and retreats."],
    engines:["Supply wagons","Burn the stores. The defending warband loses 2 cohesion."],
    hangar:["Horse lines","Scatter the remounts. Surviving defenders return to the settlement in their home province."]
  };
  const objectives={
    bridge:["Council table","War banner","Horn of alarm"],
    engines:["Grain cart","Powder wagon","Ford"],
    hangar:["Picket line","Water trough","Paddock gate"]
  };
  const campLayout={
    bridge:"Pitch the command tent at the centre. Set the council table inside and flank it with the war banner and the horn of alarm.",
    engines:"Run a winding road through the camp. Put the grain cart and powder wagon on opposite banks of a shallow ford.",
    hangar:"Fence a paddock with two gaps wide enough for ranked units. Mark the picket line outside, the trough inside and the main gate."
  };
  const targets=s=>tow(s)?camps:decks;
  // Keep each illustrated target directly over its radio button. Both
  // drawing and keyboard selection trigger the same preview and orders.
  const encampment=`<svg class="cm-camp" viewBox="0 0 360 112" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true" id="cm-hull">
    <g stroke-opacity=".45">
      <path d="M-3 40Q42 5 119 31T248 24T371 51M-2 36Q42 1 119 27T248 20T371 47M-2 95Q20 81 92 101T218 88T367 95"/>
      <path d="M15 32V12M8 28L15 17L22 28ZM35 23V5M28 19L35 8L42 19ZM242 30V7M235 26L242 12L249 26ZM351 35V14M344 30L351 18L358 30Z"/>
      <path d="M120 9V102M240 9V102" stroke-dasharray="1 5"/>
      <path d="M8 102l5-3m0 4 9-4m3-6 11-3m65 8 6-2m35 1 9-4m-4 6 10-4m59 5 12-3m29-1 18-6m32 7 12-5m9 8 19-4"/>
    </g>
    <g data-station="engines">
      <path d="M15 65V47Q15 30 31 30H76Q91 30 91 47V65Z"/>
      <path d="M31 30Q46 30 46 47V65M46 30Q61 30 61 47V65M61 30Q76 30 76 47V65M20 61V47Q20 36 30 36T40 47V61Z"/>
      <path d="M12 65H95V72H12ZM95 70L112 77M16 68H92"/>
      <circle cx="29" cy="75" r="12"/><circle cx="78" cy="75" r="12"/>
      <path d="M17 75H41M29 63V87M21 67L37 83M37 67L21 83M66 75H90M78 63V87M70 67L86 83M86 67L70 83"/>
    </g>
    <g data-station="hangar">
      <path d="M126 68H232V74H126ZM134 88V62L137 58L140 62V88ZM219 88V62L222 58L225 62V88Z"/>
      <path d="M144 82Q148 50 163 41L163 31L170 38L178 30L177 44L191 59L188 64L180 66L169 57L172 82Z"/>
      <path d="M150 68Q153 52 165 43M161 47Q159 62 175 69M162 54L179 44M179 63L187 55M173 47H174"/>
      <path d="M180 82Q184 55 196 48L194 37L202 43L209 36L208 50L219 62L215 67H209L201 61L207 82Z"/>
      <path d="M187 66Q190 54 198 49M196 56L208 49M205 65L214 58M204 52H205"/>
    </g>
    <g data-station="bridge">
      <path d="M297 33V7Q309 1 319 10T339 12L332 17L336 24Q320 27 313 19T297 17Z"/>
      <path d="M260 58Q288 48 297 24Q309 50 337 58L331 82Q296 93 265 82Z"/>
      <path d="M250 86L260 58Q297 70 337 58L348 86M275 61L297 24L319 61M265 82L275 61V85M331 82L319 61V85M284 86L297 64L311 86M297 64V88"/>
      <path d="M260 58Q263 69 269 61Q273 72 278 62Q283 73 288 64Q293 74 297 64Q302 74 307 64Q312 74 317 62Q322 72 327 61Q332 70 337 58"/>
    </g>
  </svg>`;
  const find=(rows,id)=>rows.find(row=>row.id===id);
  const title=s=>modes(s)[s.mode||"conquest"];
  const hasBoarding=s=>s.mode==="boarding"||s.mode==="defence";
  const projected=s=>s.fog===true&&Array.isArray(s.sight);
  const role=s=>find(s.players,s.defender);
  const seat=s=>find(s.worlds,s.capital);
  const aboard=(s,f)=>s.units.filter(u=>u.fleet===f.id&&u.remaining);
  function change(s,k,v){
    if(k==="mode")return D.setMode(s,v);
    if(k==="defender")return D.setMode(s,"defence",v,find(s.players,v).home);
    return D.setMode(s,"defence",s.defender,v);
  }
  function repair(s){
    if(s.mode==="defence"&&(!role(s)||!seat(s)))
      D.setMode(s,"defence",role(s)?.id||s.players[0].id,seat(s)?.id);
  }
  function create({flag,button,option,choices,select,num,pair,msg,help,team,check,sum,prompt,applyOrder,launch}){
    function setup(s){
      const mode=s.mode||"conquest";
      const summary=tow(s)?{
        conquest:"Take settlements and drive hostile warbands out of the field. Uncontested provinces earn victory points.",
        boarding:"Rival warbands camp in the same province. Earn victory points only by raiding an enemy camp or driving off raiders.",
        defence:"An invading army is one march away. Defend your capital until the end of the final round."
      }:{
        conquest:"Capture worlds and break enemy blockades to earn victory points.",
        boarding:"Fight deck by deck. Only shipboard victories score. Rival fleets start together with troops aboard.",
        defence:"Hold the capital against an incoming fleet. Invaders have until the final round to secure the planet and clear its orbit."
      };
      let html=select("Campaign mode","mode",Object.entries(modes(s)).map(([k,label])=>option(k,label,mode)).join(""))+
        '<div class="cm-intro">'+icon(mode==="boarding"?(tow(s)?"swords":"ship"):mode==="defence"?"shield":tow(s)?"flag":"orbit")+
        '<div>'+esc(summary[mode])+'</div></div>';
      if(mode==="defence"){
        const capitals=s.worlds.filter(w=>s.capital===w.id||!s.players.some(p=>p.id!==s.defender&&p.home===w.id));
        html+=pair(select("Defender","defender",choices(s.players,s.defender)),
          select("Capital","capital",choices(capitals,s.capital)));
      }
      return html+msg("Changing mode"+(mode==="defence"?", defender or capital":"")+" resets control and starting positions.");
    }
    function target(s){
      return "Highest VP wins after "+s.roundLimit+" rounds"+
        (s.target?" or at the first round end when a player reaches "+s.target+" VP.":".");
    }
    function settings(s){
      const duration=num("Round limit","roundLimit",s.roundLimit,1,100);
      const start=tow(s)?(s.mode==="defence"?msg("Give the defender a garrison in the capital. Keep at least one regiment with each invading army. Invaders begin one march away."):
        s.mode==="boarding"?msg("Each commander needs at least one regiment with a fighting warband. Choose starting provinces under Forces and assign regiments under Deploy."):
        msg("Relief brings rival warbands to the same settlement. Frontier starts each warband at home. Changing the opening resets control and deployment.")+
        '<div class="cp-row">'+button("opening","Relief","swords","hot")+button("opening","Frontier","flag","cold")+"</div>"):
        s.mode==="defence"?msg("Keep the capital under the defender’s control at setup. Use Deploy to assign a garrison and ship crews. Invaders start a jump away."):
        s.mode==="boarding"?msg("Keep at least one unit aboard an active ship for every player. Select Forces to move a fleet or Deploy to change its crew."):
        msg("Relief starts in contested orbit. Frontier starts each fleet at home. Changing the opening resets control and deployment.")+
        '<div class="cp-row">'+button("opening","Relief","swords","hot")+button("opening","Frontier","orbit","cold")+"</div>";
      return flag("Victory & orders","crown")+
        (s.mode==="defence"?duration:pair(duration,num("VP target","target",s.target,0,99999)))+
        pair(num(tow(s)?"AP per turn":"Orders per turn","actions",s.actions,1,20),num(tow(s)?"Field support":"Orbital bonus","bonus",s.bonus,0,10))+
        check("Carry losses between battles","attrition","on",s.attrition)+
        (tow(s)?msg("With persistent losses, each cut-off regiment outside home loses 1 model at turn end, or 2 in winter. The last model survives."):"")+
        msg(s.mode==="defence"?(tow(s)?"The defender wins if no invader secures the capital by the final round. Provinces earn no VP.":"The defender wins if no invader secures the capital by the final round. Planetary VP do not count."):
          (s.mode==="boarding"?"Successful raids earn 2 VP. Repelling a raid earns 1 VP.":tow(s)?"Score uncontested provinces you hold at round end.":"Score held, unblocked worlds at round end.")+
          " Set the target to 0 to play every round.")+
        (hasBoarding(s)?msg(tow(s)?"Field support applies only to battles for settlements.":"Orbital support applies to ground engagements only."):"")+
        flag("Opening position","flag")+start+msg("Select Forces to change armies or add players. Use Deploy to assign individual units.");
    }
    function objective(s){
      if(!hasBoarding(s))return "";
      const defence=s.mode==="defence",unseen=defence&&projected(s)&&!s.sight.includes(s.capital);
      const captor=defence&&find(s.players,s.winner?(s.winner===s.defender?null:s.winner):unseen?null:S.captor(s));
      const headline=defence?title(s)+" · "+seat(s).name:title(s);
      const body=defence?
        (captor?team(captor)+(s.winner?" secured the capital.":" will win if this holds at round end."):
          unseen&&!s.winner?"The capital is outside your sight.":team(role(s))+(s.winner?(tow(s)?" held the realm.":" held the system."):" must deny the capital through round "+s.roundLimit+"."))+
          (s.winner?"":tow(s)?" At round end the invader must hold the capital with a garrison and no hostile regiments or warbands in the province.":" An invader needs control, troops ashore and no hostile troops or ships here at round end."):
        "Win a raid for 2 VP or repel one for 1 VP. "+target(s);
      return `<section class="cm-objective">${flag(headline,defence?"shield":tow(s)?"swords":"ship")}
        <div>${body}</div>${defence?button("go","Locate capital","aim",s.capital):""}</section>`;
    }
    function rules(s){
      if(tow(s)){
        if(!hasBoarding(s))return msg("Score each province you hold at round end if no hostile warband or garrison remains there. "+target(s));
        return "<h3>"+esc(title(s))+"</h3>"+
          (s.mode==="defence"?msg(role(s).name+" defends "+seat(s).name+". An invader needs control of the capital, a surviving garrison and no hostile regiments or warbands there at round end. Otherwise the defender wins after round "+s.roundLimit+"."):
            msg("Earn 2 VP for winning a raid or 1 VP for repelling one. Ties earn nothing. "+target(s)))+
          msg("Provinces provide supplies and settlement defences. They earn no VP in this campaign.")+
          "<h3>Raiding an enemy camp</h3>"+
          msg("Spend 1 AP to raid a camp in the same province. Each warband can raid once per turn. Both warbands need cohesion and at least one regiment. Pick your raiders. All surviving regiments with the other warband defend.")+
          msg("Use the tabletop score without field support or settlement bonuses. A force wiped out loses regardless of VP. A draw leaves both warbands in place. Repelled raiders lose 1 cohesion.")+
          Object.values(camps).map(([name,detail])=>msg(name+" · "+detail)).join("");
      }
      if(!hasBoarding(s))return msg("Score each world held without enemy ships or ground units after the last turn of the round. "+target(s));
      return "<h3>"+esc(title(s))+"</h3>"+
        (s.mode==="defence"?msg(role(s).name+" defends "+seat(s).name+". An invader wins at round end by controlling the capital with surviving ground troops and no opposing ground forces or ships present. Otherwise the defender wins after round "+s.roundLimit+"."):
          msg("Earn 2 VP for winning an attack or 1 VP for repelling one. Ties earn nothing. "+target(s)))+
        msg("Worlds still matter for supply, garrisons and surface fighting. They do not score VP.")+
        "<h3>Boarding actions</h3>"+
        msg("Use 1 AP to raid a rival in the same orbit, once per attacking fleet each turn. Both ships must be operational and carry troops. Choose a boarding party. All living units on the target defend.")+
        msg("Play the mission on the tabletop. Compare VP without orbital or planetary bonuses. A wiped force loses regardless of VP. A draw leaves the fleets in place. Repelling the raid costs the attacker 1 hull.")+
        Object.values(decks).map(([name,detail])=>msg(name+" · "+detail)).join("");
    }
    function standings(s){
      const defence=s.mode==="defence";
      return objective(s)+flag(s.winner?"Final standings":"Commanders","crown")+
        [...s.players].sort((a,b)=>b.score-a.score).map(p=>{
          const active=s.fleets.filter(f=>f.player===p.id&&f.hull);
          const access=active.filter(f=>aboard(s,f).length);
          const limited=projected(s)&&s.viewer!==p.id;
          const report=tow(s)?(limited?(active.length?active.length+(active.length===1?" warband":" warbands")+" in sight · "+access.length+" with regiments":"No warbands in sight."):
            access.length+" of "+active.length+" active warbands have regiments ready to raid."):
            limited?(active.length?active.length+(active.length===1?" fleet":" fleets")+" in sight · "+access.length+" carrying troops":"No fleet contacts."):
            access.length+" of "+active.length+" operational fleets have boarding troops.";
          const marker=defence?(p.id===s.defender?"Defender":"Invader"):p.score+" VP";
          return `<div class="cp-vessel" style="--team:${p.color}">
            <div class="cp-line"><b>${team(p)}</b><strong>${marker}</strong></div>
            <small>${limited?"":esc(p.roster.name)+" · "}Home at ${esc(find(s.worlds,p.home).name)}</small>
            <p>${report}</p>
            <div class="cp-row">${active.map(f=>button("go",f.name,tow(s)?"flag":"ship",f.world)).join("")}</div></div>`;
        }).join("")+msg(tow(s)?"Holding provinces provides supplies and settlement defences. Your campaign objective decides the winner.":"World control provides supply and ground defence. Only the campaign objective decides the winner.");
    }
    function boardingButton(s,f,enemy,available){
      if(!hasBoarding(s)||projected(s)&&s.viewer!==s.turn)return "";
      const reason=S.error(s,{type:"board",fleet:f.id,enemy:enemy.id,deck:"bridge"});
      return button("board",(tow(s)?"Raid camp · ":"Board ")+enemy.name,tow(s)?"swords":"ship",f.id+":"+enemy.id,"cp-wide cm-board",reason||!available)+
        (reason&&available?`<small class="cm-reason">${esc(reason)}</small>`:"");
    }
    function board(s,key){
      const [fleet,enemy]=key.split(":"),ship=find(s.fleets,fleet),target=find(s.fleets,enemy);
      const a={type:"board",fleet,enemy,world:ship.world,deck:"bridge"};
      const blocked=S.error(s,a);
      if(blocked)throw Error(blocked);
      const b=S.board(s,a),defender=find(s.players,target.player);
      const plan=tow(s)?encampment:`<svg viewBox="0 0 360 91" fill="none" stroke="currentColor" stroke-linejoin="round" aria-hidden="true" id="cm-hull">
          <g opacity=".45"><path d="M7 10H353M7 81H353M7 46H353" stroke-dasharray="4 5"/>
          <circle cx="181" cy="46" r="38"/><path d="M181 2V89"/></g>
          <path fill="currentColor" fill-opacity=".09" d="M16 19H93L111 27H132L141 19H184L194 26H242L264 18H283L287 24L343 39V53L287 68L283 74H264L242 66H194L184 73H141L132 65H111L93 73H16L29 57H15V35H29Z"/>
          <path d="M20 41H285M20 51H285M264 18L287 46L264 74M296 30L334 41V51L296 62M237 26V66M125 27V65M94 20V72"/>
          <g data-station="engines"><path d="M29 25H79L90 36H40ZM40 56H90L79 67H29ZM32 41H70V51H32Z"/></g>
          <g data-station="hangar"><path d="M151 30H210V62H151Z"/><path d="M159 46H201M170 34V58M191 34V58"/></g>
          <g data-station="bridge"><path d="M248 32H267L278 46L267 60H248Z"/><circle cx="260" cy="46" r="7"/></g>
        </svg>`;
      const picture=`<div class="cm-plan">${plan}
        <div class="cm-decks" role="radiogroup" aria-label="${tow(s)?"Camp objective":"Target deck"}">${["engines","hangar","bridge"].map(k=>
          `<label><input type="radio" name="deck" value="${k}"${attr(k===a.deck,"checked")}><span>${targets(s)[k][0]}</span></label>`).join("")}</div>
      </div>`;
      prompt((tow(s)?"Raid camp · ":"Board ")+target.name,
        flag(ship.name+" · 1 AP",tow(s)?"flag":"ship")+picture+'<p class="cp-callout" id="cm-effect" aria-live="polite"></p>'+
        pair(select("Play using","play",option("battle","Battle Mode","battle")+option("manual","Manual entry","battle")),
          select("First turn","first",option("own",find(s.players,s.turn).name,"own")+option("enemy",defender.name,"own")))+
        '<details><summary>Tabletop mission</summary><p id="cm-mission"></p></details>'+
        `<details><summary>Defenders · ${esc(defender.name)} · ${sum(b.enemy)}</summary>
        ${b.enemy.map(u=>msg(u.name+" · "+u.remaining+" / "+u.max)).join("")}</details>`+
        flag(tow(s)?"Raiding party":"Boarding party","swords")+
        check(tow(s)?"All regiments":"All aboard","everyone","on",true)+'<div class="cm-party">'+
        b.own.map(u=>check(u.name+" · "+u.remaining+" / "+u.max+" · "+fmt(u.points)+" pts","party",u.id,true)).join("")+
        '</div><p id="cm-strength" aria-live="polite"></p><p id="cm-morale" class="morale-relic" aria-live="polite"></p>'+
        msg(tow(s)?"Use the tabletop score without field support or settlement bonuses. If repelled, your warband loses 1 cohesion.":"Use your tabletop score. No orbital or planetary bonuses apply. If repelled, your ship loses 1 hull."),
        "Start Battle Mode",(v,data)=>{
          const e={...a,deck:v.deck,first:v.first,units:data.getAll("party"),saved:null};
          const reason=S.error(s,e);
          if(reason)throw Error(reason);
          if(v.play==="manual")resolve(s,e);else launch(e);
        });
      const form=$("#cp-dialog form"),each=form.querySelectorAll('[name="party"]'),all=form.elements.everyone;
      $("#cm-hull").onclick=ev=>{
        const svg=ev.currentTarget,rect=svg.getBoundingClientRect();
        const zone=Math.max(0,Math.min(2,Math.floor((ev.clientX-rect.left)*3/rect.width)));
        form.elements.deck[zone].click();
      };
      function preview(event){
        if(event?.target===all)for(const x of each)x.checked=all.checked;
        const data=new FormData(form),deck=data.get("deck"),picked=new Set(data.getAll("party"));
        all.checked=picked.size===each.length;
        all.indeterminate=!!picked.size&&!all.checked;
        for(const g of form.querySelectorAll("[data-station]"))g.classList.toggle("cm-target",g.dataset.station===deck);
        $("#cm-effect").textContent=targets(s)[deck][1];
        $("#cm-mission").textContent=mission(s,deck);
        $("#cm-strength").textContent=picked.size+" selected · "+sum(b.own.filter(u=>picked.has(u.id)));
        const party=S.board(s,{...a,units:[...picked]});
        const note=Battle.moraleNote(CampaignSupport.morale(s,party),find(s.players,s.turn).name,defender.name);
        $("#cm-morale").hidden=!note;
        $("#cm-morale").textContent=note;
        const manual=data.get("play")==="manual",submit=form.querySelector('[type="submit"]');
        submit.textContent=manual?"Enter result":"Start Battle Mode";
        form.elements.first.disabled=manual;submit.disabled=!picked.size;
      }
      form.onchange=preview;preview();
    }
    const mission=(s,deck)=>tow(s)?campLayout[deck]+" Deploy from opposite table edges. Fight for five rounds. At the end of each round, score 1 VP per objective held by your side alone. Track these points under Command.":
      layouts[deck]+" Place three objectives ("+stations[deck].join(", ")+
      "). Deploy from opposite ends. Fight for five rounds. At round end, award 1 VP per held objective. Enter these points under Command, or use an agreed mission.";
    function options(s,e){
      const b=S.board(s,e),ship=find(s.fleets,e.enemy);
      return {roster:find(s.players,s.turn).roster,opponent:find(s.players,ship.player).name,
        enemyRoster:find(s.players,ship.player).roster,enemyForces:b.enemy,morale:CampaignSupport.morale(s,b),
        mission:ship.name+" · "+targets(s)[e.deck][0],boarding:true,stations:(tow(s)?objectives:stations)[e.deck],
        briefing:targets(s)[e.deck][1]+(tow(s)?" A repelled raid costs the attacker 1 cohesion. ":" A repelled raid costs the attacker 1 hull. ")+
          (s.attrition?"Losses persist. ":"Casualties return after the raid. ")+mission(s,e.deck),
        ownBonus:0,enemyBonus:0,first:e.first,forces:b.own,saved:e.saved};
    }
    function valid(s,e){
      const ship=find(s.fleets,e.fleet);
      return !!ship&&ship.world===e.world&&["own","enemy"].includes(e.first)&&Array.isArray(e.units)&&
        !S.error(s,{type:"board",fleet:e.fleet,enemy:e.enemy,deck:e.deck,units:e.units})&&
        Battle.validCampaign(options(s,e));
    }
    function resolve(s,e,result){
      const b=S.board(s,e),ship=find(s.fleets,e.enemy);
      const attacker=find(s.players,s.turn),defender=find(s.players,ship.player);
      const morale=Battle.moraleNote(CampaignSupport.morale(s,b),attacker.name,defender.name);
      const crew=result?b.enemy:[...b.own,...b.enemy];
      const survivors=(player,list)=>`<details><summary>${esc(player.name)} · survivors</summary>
        ${list.map(u=>num(esc(u.name)+" / "+u.remaining,"left-"+u.id,u.remaining,0,u.remaining)).join("")}</details>`;
      function action(v){
        const losses=(result?.losses||[]).map(l=>({id:b.own.find(u=>u.source===l.source).id,remaining:l.remaining,damage:l.damage}));
        for(const u of crew){
          const n=+v["left-"+u.id];
          if(n!==u.remaining)losses.push({id:u.id,remaining:n,damage:null});
        }
        return {type:"board",fleet:e.fleet,enemy:e.enemy,deck:e.deck,units:e.units,
          own:result?.own??+v.own,other:result?.enemy??+v.other,losses};
      }
      prompt(tow(s)?"Resolve camp raid":"Resolve boarding",flag(ship.name+" · "+targets(s)[e.deck][0],tow(s)?"flag":"ship")+
        (morale?help(morale):"")+
        (result?help("Battle Mode recorded "+result.own+" – "+result.enemy+" VP and "+
          result.losses.reduce((n,l)=>n+b.own.find(u=>u.source===l.source).remaining-l.remaining,0)+" friendly casualties."):
        pair(num(esc(attacker.name)+" VP","own",0,0,9999999),num(esc(defender.name)+" VP","other",0,0,9999999)))+
        msg("Enter surviving models. A wiped force loses even if ahead on points.")+
        (result?"":survivors(attacker,b.own))+survivors(defender,b.enemy)+
        '<p class="cp-callout" id="cm-preview" aria-live="polite"></p>'+
        msg(s.attrition?"Losses persist until replaced.":"Survivors decide the outcome, then strength resets."),
        "Apply result · 1 AP",v=>applyOrder(action(v)));
      const form=$("#cp-dialog form");
      form.oninput=()=>{
        const order=action(Object.fromEntries(new FormData(form)));
        const reason=S.error(s,order);
        // The referee resolves hidden retreats. Never simulate an order on
        // the partial board or guess a destination from missing enemies.
        $("#cm-preview").textContent=reason||(projected(s)?
          attacker.name+" "+order.own+" VP · "+defender.name+" "+order.other+" VP. A wiped "+(tow(s)?"raiding":"boarding")+" party loses regardless of score.":
          S.apply(s,order).log.at(-1).text);
      };
      form.oninput();
    }
    return {setup,settings,change,repair,objective,rules,standings,button:boardingButton,options,valid,board,resolve};
  }
  return {create};
})();
