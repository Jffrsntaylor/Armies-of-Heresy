"use strict";

// A saved game contains the roster as fielded and play counters. Rebuild
// reports from the local catalogue, never serialise rules, scans or OCR.
const Battle=(()=>{
  const S=BattleState, O=BattleOrders;
  const prefix="armies-of-heresy.battle.v1.", resumeKey=prefix+"active";
  const fallback=new Map();
  const playerNames={own:"Your turn",enemy:"Opponent’s turn"};
  const results={pass:"Passed",fail:"Failed",double1:"Double 1",double6:"Double 6"};
  let match,units=[],state,selected,filterBy="All",past=[],future=[],builderFaction,campaign;
  const current=()=>units.find(u=>u.id===selected)||units[0];
  const data=u=>state.units[u.id];
  const alive=u=>S.remaining(u,state);
  const hull=u=>u.vehicle&&u.report.profiles.some(p=>Number(p.stats.HP)>0);
  const healthLabel=u=>hull(u)?" HP":" W";
  const marked=u=>data(u).done.includes(state.phase);
  const player=side=>side==="own"?match.roster.name:match.opponent;
  const stamp=()=>`Round ${state.round} · ${playerNames[state.side]} · ${state.phase}`;
  const btn=(act,label,symbol="",extra="",cls="")=>`<button type="button" class="${cls}" data-battle="${act}" ${extra}>${symbol?icon(symbol):""}${esc(label)}</button>`;
  const tiny=(act,label,symbol,extra="")=>btn(act,"",symbol,`title="${esc(label)}" aria-label="${esc(label)}" ${extra}`);
  const memoryKey=()=>prefix+army.key;

  function read(){
    try{return fallback.get(army.key)||JSON.parse(localStorage.getItem(memoryKey()));}
    catch{return fallback.get(army.key);}
  }
  function persist(){
    if(campaign){
      campaign.onSave(structuredClone({selected,state}));
      return;
    }
    const text=JSON.stringify(match);
    try{localStorage.setItem(memoryKey(),text);fallback.delete(army.key);}
    catch{
      fallback.set(army.key,match);
      notice("Could not save this battle on the device. Keep this tab open and export the report.");
    }
  }
  function forget(key){
    fallback.delete(key);
    try{localStorage.removeItem(prefix+key);}catch{}
  }
  function setButton(){
    const saved=read(),b=$("#battle-open");
    b.innerHTML=icon("swords")+(saved&&!saved.finished?"Resume battle":"Battle mode");
    b.disabled=!army.units.length&&!saved;
    b.title=b.disabled?"Add a unit to start a battle":"Open Battle Mode";
  }
  // Campaign data may come from a shared file. Only accept counters that
  // refer to this deployment and model slots present in this catalogue.
  const only=(obj,keys)=>obj && typeof obj==="object" && !Array.isArray(obj) &&
    Object.keys(obj).every(k=>keys.includes(k));
  const amount=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
  const text=(x,max)=>typeof x==="string"&&x.length<=max;
  const side=x=>x==="own"||x==="enemy";
  const persistent=(u,x)=>u.vehicle&&(x==="Immobilised"||x==="Weapon destroyed"||u.mounts?.some(m=>m.marker===x));
  function conditionsFor(u){
    const statuses=u.vehicle?
      (game==="fifth"?["Shaken","Stunned","Weapon destroyed","Immobilised","Smoke used"]:["Immobilised","Weapon destroyed"]):
      (game==="tow"?["Fleeing","In combat","Disrupted"]:["Pinned","Gone to ground","Falling back","In combat","Embarked"]);
    if(u.mounts?.length)statuses.splice(statuses.indexOf("Weapon destroyed"),1);
    return [...statuses,"In reserve","Destroyed"];
  }
  function validRow(u,row,live=false){
    if(!only(row,live?["damage","status","done","destroyedAt"]:["damage","status"])||
      !Array.isArray(row.status)||!row.status.every(x=>persistent(u,x)||(live&&conditionsFor(u).includes(x)))||
      !row.damage||typeof row.damage!=="object"||Array.isArray(row.damage))return false;
    const fresh={units:{[u.id]:{damage:{}}}};
    return Object.entries(row.damage).every(([i,value])=>String(+i)===i&&
      amount(+i,u.max-1)&&value>0&&amount(value,S.health(u,fresh,+i)));
  }
  function validDamage(u,row,remaining){
    return !!u&&amount(remaining,u.max)&&(row==null||
      (validRow(u,row)&&S.remaining(u,{units:{[u.id]:row}})===remaining));
  }
  function validProgress(progress,baseline,list){
    if(!only(progress,["state","selected"]))return false;
    const s=progress.state;
    const phase=x=>S.phases(game).includes(x);
    const turn=t=>t&&side(t.side)&&amount(t.round,Number.MAX_SAFE_INTEGER)&&t.round>0;
    const ids=new Map(list.map(u=>[u.id,u]));
    if(!only(s,["game","first","phase","round","side","layout","units","orders","score","log","objectives"])||
      s.game!==game||s.layout!==2||!side(s.first)||!turn(s)||!phase(s.phase)||!ids.has(progress.selected)||
      !s.units||Array.isArray(s.units)||Object.keys(s.units).length!==list.length||!only(s.score,["own","enemy"])||
      !amount(s.score.own,9999999)||!amount(s.score.enemy,9999999))return false;
    if(!Array.isArray(s.log)||!s.log.every(e=>only(e,["time","text"])&&text(e.time,100)&&text(e.text,2048))||
      !Array.isArray(s.objectives)||!s.objectives.every(o=>only(o,["label","owner"])&&text(o.label,48)&&
        (side(o.owner)||o.owner==="neutral"||o.owner==="contested"))||
      !Array.isArray(s.orders)||!s.orders.every(o=>only(o,["from","to","result","order","rank"])&&
        ids.has(o.to)&&ids.has(o.from)&&O.officer(ids.get(o.from))?.orders.includes(o.order)&&
        O.rank(ids.get(o.from))===o.rank&&typeof o.result==="string"&&Object.hasOwn(results,o.result)))return false;
    return list.every(u=>{
      const row=s.units[u.id],floor=baseline.units[u.id];
      if(!validRow(u,row,true)||!Array.isArray(row.done)||!row.done.every(phase)||
        !floor.status.every(x=>row.status.includes(x))||
        !Object.entries(floor.damage).every(([i,n])=>row.damage[i]>=n))return false;
      const lost=!S.remaining(u,s);
      return row.status.includes("Destroyed")===lost&&
        (lost?only(row.destroyedAt,["side","round"])&&turn(row.destroyedAt)&&row.destroyedAt.round<=s.round:
          !row.destroyedAt);
    });
  }
  function deployedEntries(roster,forces){
    const all=new Map(BattleUnits.build(db,roster).map(u=>[u.id,u]));
    return forces.map(f=>{
      const entry=all.get(f.source);
      if(!entry||!text(f.name,256)||!f.name.trim()||!f.remaining||!validDamage(entry,f.damage,f.remaining+(f.stragglers||0)))
        throw Error("Unknown campaign unit or invalid model damage.");
      all.delete(f.source); // Each card can only deploy once.
      return Object.freeze({...entry,label:f.name});
    });
  }
  function baselineFor(list,forces,first){
    const baseline=S.create(game,list,first);
    for(const [i,u] of list.entries()){
      const f=forces[i];
      // Manual headcounts lack individual wounds. Restore those saves using
      // Battle Mode's ordinary troops-first casualty allocation.
      if(f.damage)Object.assign(baseline.units[u.id],structuredClone(f.damage));
      const delta=f.remaining-S.remaining(u,baseline);
      if(delta)S.adjust(u,baseline,delta);
    }
    return baseline;
  }
  function deployment(options){
    const {roster,forces,saved,first="own",ownBonus=0,enemyBonus=0}=options;
    if(!side(first)||roster.game!==game||!Array.isArray(forces)||!forces.length||
       !amount(ownBonus,9999)||!amount(enemyBonus,9999))return null;
    const list=deployedEntries(roster,forces),baseline=baselineFor(list,forces,first);
    if(saved!=null&&!validProgress(saved,baseline,list))return null;
    return {list,baseline,ownBonus,enemyBonus};
  }
  function validCampaign(options){
    try{return !!deployment(options);}catch{return false;}
  }
  function startCampaign(options,onSave,onExit){
    if(match||typeof onSave!=="function"||typeof onExit!=="function")return false;
    let setup;
    try{setup=deployment(options);}catch{return false;}
    if(!setup)return false;
    const {list,baseline,ownBonus,enemyBonus}=setup;
    const {roster,opponent,mission,briefing,forces,saved,boarding,stations,morale,enemyRoster,enemyForces}=structuredClone(options);
    const progress=saved||{state:{...structuredClone(baseline),layout:2,score:{own:0,enemy:0},objectives:[],log:[]}};
    if(!saved&&boarding)progress.state.objectives=stations.map(label=>({label,owner:"neutral"}));
    campaign={onSave,onExit,forces,baseline,enemyRoster,enemyForces};
    enter({roster,opponent,mission,operation:{briefing,ownBonus,enemyBonus,boarding,morale},...progress},list);
    return true;
  }
  function campaignResult(){
    const losses=units.map(u=>{
      const damage={damage:{...data(u).damage},status:data(u).status.filter(x=>persistent(u,x))};
      return {source:u.id,remaining:alive(u),damage:damage.status.length||Object.keys(damage.damage).length?damage:null};
    });
    return {...state.score,losses};
  }
  function groundScore(saved){
    const {score}=saved.state,{ownBonus,enemyBonus}=saved.operation;
    if(saved.operation.boarding)return `${saved.roster.game==="tow"?"Raid":"Boarding"} total · ${score.own} – ${score.enemy} VP`;
    return `${saved.roster.game==="tow"?"Settlement":"Ground"} total · ${score.own+ownBonus} – ${score.enemy+enemyBonus} VP`;
  }
  function currentMorale(){
    const morale=match.operation?.morale;
    if(!morale?.bearers?.length)return morale;
    const carried=morale.bearers.find(b=>units.some(u=>u.id===b.source&&alive(u)));
    return {...morale,own:carried?.name||""};
  }
  function moraleNote(morale,own="You",enemy="Opponent"){
    if(!morale?.own&&!morale?.enemy)return "";
    const carriers=[morale.own&&own+" · "+morale.own,morale.enemy&&enemy+" · "+morale.enemy];
    return carriers.filter(Boolean).join(" / ")+". +1 Leadership for morale, maximum 10.";
  }
  function setup(previous){
    const saved=previous?`<p class="replace-match">Starting a new battle replaces the saved game. ${btn("download","Save its report","share")}</p>`:"";
    dialog("Battle mode",`<p class="eyebrow">${esc(army.name)} · ${fmt([...evaluated.values()].reduce((n,r)=>n+r.cost,0))} pts</p>
      <p>Play a copy of this roster. Casualties, orders and scores stay in this browser, separate from your list.</p>
      <label>Opponent<input name="opponent" placeholder="Opponent" maxlength="48" autocomplete="off"></label>
      <label>Mission<input name="mission" placeholder="Optional" maxlength="70" autocomplete="off"></label>
      <label>First turn<select name="first"><option value="own">My army</option><option value="enemy">Opponent</option></select></label>
      ${checks?.issues.length?`<p>${checks.issues.length} army checks to review. You can still play.</p>`:""}${saved}`,
      previous?"Replace and start":"Start battle",values=>{
        const roster=structuredClone(army);
        const list=BattleUnits.build(db,roster);
        if(!list.length){notice("Add a playable unit first.");return;}
        const fresh=S.create(game,list,values.first);
        Object.assign(fresh,{layout:2,score:{own:0,enemy:0},objectives:[],log:[]});
        enter({roster,opponent:values.opponent.trim()||"Opponent",mission:values.mission.trim(),state:fresh},list);
      });
  }
  function panels(on){
    Quick.reset();
    document.body.classList.toggle("in-battle",on);
    document.body.classList.toggle("in-ground-battle",!!campaign);
    const back=$('#battle-actions [data-battle="leave"]');
    back.innerHTML=icon("back")+(campaign?"Campaign":"Builder");
    back.title=campaign?"Save and return to the campaign":"Save and return to the army builder";
    for(const area of ["#catalogue","#roster"])$(area).hidden=on;
    for(const area of ["#command","#field","#battle-actions"])$(area).hidden=!on;
    $("#mast").setAttribute("aria-label",on?"Battle progress":"Army settings");
    $('#mobile [data-panel="catalogue"]').textContent=on?"Command":"Catalogue";
    $('#mobile [data-panel="roster"]').textContent=on?"Units":"Roster";
    $("#look").value="";hideHits();lookup=null;openRules.clear();index=null;
  }
  function enter(saved,list){
    const deployed=list||BattleUnits.build(db,saved.roster,saved.state);
    if(!deployed.length || deployed.some(u=>!saved.state.units[u.id])){
      notice("This battle needs its original catalogue. You can still save the report.");
      return;
    }
    modal.close();
    builderFaction=faction;
    match=saved;state=match.state;units=deployed;
    selected=units.some(u=>u.id===match.selected)?match.selected:units[0].id;
    past=[];future=[];filterBy="All";
    panels(true);setPanel("roster");
    document.title=match.roster.name+" · Battle mode";
    if(!campaign)try{sessionStorage.setItem(resumeKey,army.key);}catch{}
    persist();paint();showUnit(current());
    $("#command-body").scrollTop=0;
    $("#battle-line").scrollTop=0;
    if(match.selected)reveal();
    if(!campaign&&JSON.stringify(match.roster)!==JSON.stringify(army))notice("Resumed with the army you fielded. Builder edits are saved separately.");
  }
  function reopen(){
    let resume;
    try{resume=sessionStorage.getItem(resumeKey);}catch{}
    if(resume===army.key){
      const saved=read();
      if(saved&&!saved.finished)enter(saved);
    }
  }
  function leave(result=null){
    persist();
    const exit=campaign?.onExit;
    if(!campaign)try{sessionStorage.removeItem(resumeKey);}catch{}
    campaign=null;
    match=state=selected=null;past=[];future=[];units=[];
    panels(false);faction=builderFaction;
    $("#command-body").replaceChildren();$("#battle-line").replaceChildren();
    setPanel("roster");render();$("#sheet").scrollTop=0;
    if(exit)exit(result);
  }
  function refresh(){
    units=campaign?deployedEntries(match.roster,campaign.forces):BattleUnits.build(db,match.roster,state);
    Quick.invalidate();
    paint();
  }
  function mutate(fn){
    const before=JSON.stringify(state),time=stamp();
    const note=fn();
    if(!note)return;
    past.push(before);if(past.length>60)past.shift();
    future=[];
    state.log.push({time,text:note});
    persist();paint();
  }
  function history(from,to){
    if(!from.length)return;
    to.push(JSON.stringify(state));
    state=match.state=JSON.parse(from.pop());
    filterBy="All";persist();paint();
  }
  function paint(){
    const scroll=$("#sheet").scrollTop;
    const steps=S.phases(game);
    const last=state.phase===steps.at(-1),next=steps[steps.indexOf(state.phase)+1];
    $("#mast").innerHTML=`<div class="battle-name">
        <div class="edition"><i></i>${match.operation?.boarding?(game==="tow"?"Camp raid":"Boarding action"):campaign?(game==="tow"?"Campaign · Settlement battle":"Campaign · Ground battle"):"Battle mode"}</div>
        <h1>${esc(match.roster.name)}</h1>
        <small>${campaign?esc(match.mission)+" · ":""}vs ${esc(match.opponent)}${!campaign&&match.mission?" · "+esc(match.mission):""}</small>
      </div>
      <div class="turn-panel">
        <div class="turn-heading" aria-live="polite"><b>Round ${state.round}</b> · ${playerNames[state.side]}</div>
        <div class="phases">${steps.map((p,i)=>`<span ${p===state.phase?'aria-current="step"':i<steps.indexOf(state.phase)?'class="passed"':""}>${esc(p)}</span>`).join("")}</div>
      </div>
      <button data-battle="next" class="primary">${last?"End turn":"Next phase"}${icon("next")}
        <small>${last?playerNames[state.side==="own"?"enemy":"own"]:esc(next)}</small>
      </button>`;
    $('[data-battle="undo"]').disabled=!past.length;
    $('[data-battle="redo"]').disabled=!future.length;
    command();line();
    if(!lookup){renderSheet();$("#sheet").scrollTop=scroll;}
  }
  function command(){
    const scores=["own","enemy"].map(side=>`<div class="vp">
      <span>${side==="own"?"You":esc(match.opponent)}</span>
      ${tiny("score","Subtract "+side+" point","minus",`data-side="${side}" data-amount="-1"${attr(!state.score[side],"disabled")}`)}
      <button data-battle="points" class="score-value" aria-label="Edit ${side} score"><b>${state.score[side]}</b></button>
      ${tiny("score","Add "+side+" point","plus",`data-side="${side}" data-amount="1"`)}
    </div>`).join("");
    const objectives=state.objectives.map((o,i)=>`<div class="objective">
        ${btn("control",o.label,"flag",`data-i="${i}" title="Change control"`)}
        ${btn("control",o.owner==="own"?"Yours":o.owner==="enemy"?"Enemy":o.owner==="contested"?"Contested":"Neutral","",`data-i="${i}"`,"owner "+o.owner)}
      </div>`).join("");
    const arrivals=units.filter(u=>!alive(u)&&S.canWave(u,units,state)&&!S.waveReason(u,units,state))
      .map(u=>btn("wave","Return "+u.label,"plus",`data-id="${esc(u.id)}"`,"battle-link")).join("");
    const officers=units.filter(u=>O.officer(u)).sort((a,b)=>O.rank(a)-O.rank(b));
    const orders=officers.map(u=>{
      const officer=O.officer(u),left=O.remaining(u,state);
      const range=officer.range?officer.range+"″":"Own squad";
      return `<button type="button" class="officer" data-battle="orders" data-id="${esc(u.id)}">
        ${icon("crown")}<span>${esc(officer.name)}<small>${esc(u.label)} · ${range}</small></span>
        <b>${alive(u)?left+" / "+officer.limit:"Lost"}</b>${icon("next")}</button>`;
    }).join("");
    const latest=state.log.slice(-5).reverse().map(e=>`<div class="event"><small>${esc(e.time)}</small>${esc(e.text)}</div>`).join("");
    const free=officers.find(u=>O.free(u,state)&&O.remaining(u,state));
    const tip=state.phase!=="Shooting"||state.side!=="own"?"Issued in your Shooting phase.":
      free?O.officer(free).name+" can issue a free order now.":
      state.orders.some(o=>o.result==="double6")?"Double 6 ended orders this phase.":"Issue senior orders first.";
    const op=match.operation;
    const blessing=moraleNote(currentMorale(),"You",match.opponent);
    const brief=op?`<section class="ground-brief">
      <div class="battle-heading">${icon("flag")}${esc(match.mission)}</div>
      <p>${esc(op.briefing)}</p>
      ${blessing?`<p class="morale-relic">${icon("star")} ${esc(blessing)}</p>`:""}
      ${op.boarding?"":`<div>Bonuses · You +${op.ownBonus} / Opponent +${op.enemyBonus}</div>`}
      <strong aria-live="polite">${groundScore(match)}</strong>
      ${btn("morale","Morale check","dice","","morale-action")}</section>`:"";
    $("#command-body").innerHTML=`${brief}<div class="battle-heading">${op?"Tabletop points":"Victory points"}</div>
      <div class="scores">${scores}</div>
      <div class="battle-heading">Objectives ${tiny("objective","Add objective","plus")}</div>
      ${objectives||btn("objective","Add objective","plus","","battle-link")}
      ${arrivals?`<div class="battle-heading">Next wave</div>${arrivals}`:""}
      ${orders?`<div class="battle-heading">Orders ${quickRule("Orders")}</div>
      <small class="order-tip">${esc(tip)}</small>${orders}`:""}
      <div class="battle-heading">Battle log ${tiny("note","Add note","edit")}</div>
      ${latest||'<p class="order-tip">Actions and notes will appear here.</p>'}
      ${btn("report","View full report","scroll","","battle-link")}`;
  }
  function quickRule(name,label="Rule"){
    const target=refs.resolve(name,{force:"Imperial Guard"});
    return target?termButton(target,db.factions.find(f=>f.name==="Imperial Guard")?.id||faction,label,"battle-rule"):"";
  }
  function showUnit(u){
    if(faction!==u.fid){faction=u.fid;index=null;}
    lookup=null;$("#look").value="";hideHits();openRules.clear();
    selected=match.selected=u.id;
    renderSheet();$("#sheet").scrollTop=0;line();
  }
  function sheet(){
    const u=current(),s=data(u),officer=O.officer(u);
    const status=[...s.status,...(marked(u)?["Acted in "+state.phase]:[])];
    const strength=u.vehicle&&u.max===1?
      !alive(u)?"Destroyed":hull(u)?S.health(u,state,0)+" / "+u.tracks[0].wounds+" HP":"Vehicle":
      alive(u)+" / "+u.max+" models";
    const original=match.roster.units.find(unit=>unit.key===u.key);
    const first=units.find(x=>x.key===u.key)===u;
    const part={...u,extras:first?original.extras:[]};
    const text=[strength,...status.filter(x=>x!==strength),...(hull(u)&&u.max===1?[]:wounds(u))].join(" · ");
    return `<div class="field-readout">${esc(text)}</div>
      ${unitSheet(u.report,u.fid,part)}${officer?btn("orders","Officer orders","crown",`data-id="${esc(u.id)}"`,"book-link"):""}`;
  }
  function wounds(u){
    const partial=[];
    let i=0;
    for(const track of u.tracks){
      if(track.wounds>1)for(let j=0;j<track.count;j++){
        const left=S.health(u,state,i+j);
        if(left&&left<track.wounds)partial.push(track.label+" "+left+"/"+track.wounds+healthLabel(u));
      }
      i+=track.count;
    }
    return partial;
  }
  function weaponTable(u){
    const guns=BattleUnits.weapons(u,state);
    if(!guns.length)return "";
    const rows=guns.map(p=>{
      const w=p.stats;
      const target=refs.resolve(p.name,{force:getFaction(u.fid)?.name,field:"gear"});
      const name=target?.kind==="profile"&&target.item.name===p.name?termButton(target,u.fid):esc(p.name);
      return `<tr><th scope="row">${p.count>1?p.count+"× ":""}${name}</th><td>${esc(w.Range??w.R??"–")}</td><td>${esc(w["Str."]??w.Strength??w.S??"–")}</td>
        <td>${esc(w.AP??"–")}</td><td>${linked(w.Type||w["Special Rules"]||"–",p,u.fid,w.Type?"Type":"Special Rules")}</td></tr>`;
    }).join("");
    return `<h3>${icon("swords")}${u.vehicle?"Vehicle weapons":"Weapons in play"}</h3>
      <div class="tablewrap"><table class="fire-table"><thead><tr><th>Weapon</th><th>Range</th><th>S</th><th>AP</th><th>Type</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  function reveal(){
    $("#battle-line .selected")?.scrollIntoView({block:"nearest"});
  }
  // Replacements are strategic orders. Restorations on the tabletop can
  // only undo losses suffered in this engagement.
  const starting=u=>campaign?S.remaining(u,campaign.baseline):u.max;
  const startingHealth=(u,i)=>S.health(u,campaign.baseline,i);
  function adjust(u,delta){
    if(!campaign||delta<0){S.adjust(u,state,delta);return;}
    for(let i=u.max-1;i>=0&&delta>0;i--){
      if(S.health(u,state,i)||!startingHealth(u,i))continue;
      S.wound(u,state,i,startingHealth(u,i));
      delta--;
    }
  }
  function oldLosses(u){
    if(!campaign||!Object.keys(campaign.baseline.units[u.id].damage).length)return "";
    const detail=u.max===1?startingHealth(u,0)+" / "+u.tracks[0].wounds+healthLabel(u):
      starting(u)+" of "+u.max+" models";
    return `<p class="battle-kit">Deployed with ${detail}. Restore earlier losses on the campaign map.</p>`;
  }
  function line(){
    const filters={All:()=>true,Ready:u=>alive(u)&&!marked(u)&&!data(u).status.includes("In reserve"),
      Acted:u=>alive(u)&&marked(u),Reserves:u=>alive(u)&&data(u).status.includes("In reserve"),Lost:u=>!alive(u)};
    const available=units.filter(u=>alive(u)).length;
    $("#strength").textContent=available+" / "+units.length+" units";
    $("#battle-filters").innerHTML=Object.entries(filters).map(([name,test])=>
      `<button data-battle="filter" data-filter="${name}" aria-pressed="${filterBy===name}">${name} <b>${units.filter(test).length}</b></button>`).join("");
    let heading="";
    $("#battle-line").innerHTML=units.filter(filters[filterBy]).map(u=>{
      const s=data(u),n=alive(u),isCurrent=selected===u.id,done=marked(u),id=`data-id="${esc(u.id)}"`;
      const group=(match.roster.forces.length>1?getFaction(u.fid).name+" · ":"")+u.group;
      const section=group===heading?"":`<div class="detachment">${esc(group)}<span></span></div>`;
      heading=group;
      const single=u.max===1&&u.tracks[0]?.wounds>1;
      const left=single?S.health(u,state,0):n,limit=single?u.tracks[0].wounds:u.max;
      const action=single?"single":"adjust",word=single?(hull(u)?"hull point":"wound"):"model";
      const harm=tiny(action,"Remove one "+word+" from "+u.label,"minus",`${id} data-amount="-1"${attr(!left,"disabled")}`);
      const cap=campaign?(single?startingHealth(u,0):starting(u)):limit;
      const heal=tiny(action,"Restore one "+word+" to "+u.label,"plus",`${id} data-amount="1"${attr(left>=cap,"disabled")}`);
      const statuses=[...s.status,...wounds(u)].map(x=>`<span>${esc(x)}</span>`).join("");
      const received=state.orders.find(o=>o.to===u.id);
      const badge=received?`<span>${esc(received.order)} · ${results[received.result]}</span>`:"";
      const detail=isCurrent?loadout(u.report.chosen):"";
      const wave=!n&&S.canWave(u,units,state);
      const due=wave&&S.waveReason(u,units,state);
      return section+`<article class="card battle-card${isCurrent?" selected":""}${n?"":" lost"}" ${id}>
        <div class="battle-row">
          <button class="battle-unit" data-battle="select" ${id} aria-pressed="${isCurrent}">
            ${art(u.report.root,u.fid)}<span><strong>${esc(u.label)}</strong><small>${fmt(u.report.cost)} pts${done?" · Acted":""}</small></span>
          </button>
          ${u.vehicle&&!single&&u.max===1?btn("status",n?"Damage":"Lost","",id,"tank-damage"):
            `<div class="loss-control">${harm}<button data-battle="models" ${id} title="Track individual models">${left} / ${limit}${single?healthLabel(u):""}</button>${heal}</div>`}
          <button class="acted" aria-label="Mark ${esc(u.label)} as acted" title="Acted this phase" data-battle="mark" ${id} aria-pressed="${done}"${attr(!n,"disabled")}>${icon("check")}</button>
        </div>
        ${isCurrent?oldLosses(u):""}
        ${detail?`<p class="battle-kit">${n!==u.max||s.status.some(x=>x.startsWith("Disabled · "))?"At deployment · ":""}${esc(detail)}</p>`:""}
        ${statuses||badge?`<div class="conditions">${statuses}${badge}</div>`:""}
        ${wave?due?`<p class="battle-kit">${esc(due)}</p>`:btn("wave","Send in the Next Wave","plus",id,"battle-link"):""}
        ${isCurrent?`<div class="field-tools">
          ${!u.vehicle||single||u.max>1?btn("models",hull(u)?"Hull points":"Wounds","minus",id):""}
          ${btn("status","Status","flag",id)}
          ${campaign&&n?btn("morale","Morale","dice",id):""}
          ${O.officer(u)?btn("orders","Orders","crown",id):""}
          ${btn("profile","Profile","eye",id)}</div>`:""}
      </article>`;
    }).join("")||`<div class="empty">No units in this group.${btn("filter","Show all units","",'data-filter="All"')}</div>`;
  }

  // Track identical single-wound models as a group. A wounded officer or
  // gun crew has an individual row so damage need never hit another model.
  function models(u){
    const id=`data-id="${esc(u.id)}"`;
    let rows="",index=0;
    for(const track of u.tracks){
      const group=track.wounds===1;
      for(let i=0;i<(group?1:track.count);i++){
        const label=track.label+(group||track.count===1?"":" "+(i+1));
        let left=0,minus=-1,plus=-1;
        const size=group?track.count:1;
        for(let k=index;k<index+size;k++){
          const hp=S.health(u,state,k);
          left+=hp;
          if(hp&&minus===-1)minus=k;
          if(hp<track.wounds&&(!campaign||hp<startingHealth(u,k)))plus=k;
        }
        const command=(action,idx,amount)=>tiny("wound",action+" "+label,amount>0?"plus":"minus",
          `${id} data-index="${idx}" data-amount="${amount}" data-label="${esc(label)}"${attr(idx<0,"disabled")}`);
        rows+=`<div class="model-row"><span>${esc(label)}</span><div class="loss-control">
          ${command("Reduce",minus,-1)}<b>${left} / ${size*track.wounds}${group?"":healthLabel(u)}</b>${command("Restore",plus,1)}
          </div></div>`;
        index+=size;
      }
    }
    const bulk=u.max>1?`<div class="bulk-loss"><b>${alive(u)} / ${u.max} models</b>
      ${btn("batch","−5 models","",id+attr(!alive(u),"disabled")+' data-amount="-5"')}
      ${btn("batch","+5 models","",id+attr(alive(u)>=starting(u),"disabled")+' data-amount="5"')}</div>`:"";
    dialog(hull(u)?"Hull points":"Wounds & casualties",`<p class="eyebrow">${esc(u.label)}</p>
      ${oldLosses(u)}${hull(u)?"":"<p>Choose who takes the loss. Quick losses remove regular troops first.</p>"}${bulk}${rows}`,"Done",()=>modal.close(),false);
  }
  function conditions(u){
    const statuses=conditionsFor(u);
    const locked=x=>attr(campaign?.baseline.units[u.id].status.includes(x),"disabled");
    const mounts=(u.mounts||[]).map(m=>{
      const disabled=data(u).status.includes(m.marker);
      return btn("toggle",m.label,disabled?"close":"",`data-id="${esc(u.id)}" data-status="${esc(m.marker)}" aria-pressed="${disabled}"${locked(m.marker)}`);
    }).join("");
    const buttons=statuses.map(label=>{
      const on=data(u).status.includes(label);
      return btn("toggle",label,on?"check":"",`data-id="${esc(u.id)}" data-status="${esc(label)}" aria-pressed="${on}"${locked(label)}`);
    }).join("");
    const carriers=units.filter(t=>t.attachedTo===u.id);
    const rules=game==="fifth"?(u.vehicle?["Armour Penetration","Vehicle Damage Table"]:["Morale Test","Pinning","Going to Ground","Regrouping"]):[];
    const links=rules.map(name=>quickRule(name,name)).join("");
    dialog(u.vehicle?"Vehicle damage":"Unit status",`<p class="eyebrow">${esc(u.label)}</p>
      ${carriers.map(t=>`<p>Assigned transport · ${esc(t.label)}</p>`).join("")}
      <p>Clear these markers when their effects end.</p>
      <div class="markers">${buttons}</div>
      ${mounts?`<p>Mark a destroyed or spent weapon to remove it from the weapon table.</p><div class="markers disabled-guns">${mounts}</div>`:""}
      ${campaign?.baseline.units[u.id].status.length?"<p>Use replacements on the campaign map to repair earlier damage.</p>":""}
      ${S.canWave(u,units,state)?`<p>At the start of your turn, use Destroyed to withdraw this squad. ${quickRule("Send in the Next Wave","Send in the Next Wave")}</p>`:""}
      ${links?`<div class="markers">${links}</div>`:""}
      <p class="check-footer">Destroyed removes every model. Undo restores the previous damage state.</p>`,"Done",()=>modal.close(),false);
  }
  function orders(u,picked="",recipient=""){
    const officer=O.officer(u);
    if(!officer)return;
    const free=O.free(u,state);
    const order=officer.orders.includes(picked)?picked:officer.orders[0];
    const targetOptions=units.map(unit=>({unit,reason:O.reason(u,unit,order,state)}));
    const target=targetOptions.find(t=>t.unit.id===recipient&&!t.reason)||
      targetOptions.find(t=>!t.reason&&t.unit.id!==u.id)||targetOptions.find(t=>!t.reason);
    const available=!!target;
    const ledger=state.orders.filter(x=>x.from===u.id).map(entry=>
      `<div class="event">${esc(entry.order)} · ${esc(units.find(t=>t.id===entry.to)?.label)} · ${results[entry.result]}</div>`).join("");
    const block=available?"":O.reason(u,null,order,state);
    const reason=block==="Choose a friendly unit."?"No eligible target for this order.":block;
    const options=targetOptions.map(({unit,reason})=>
      `<option value="${esc(unit.id)}"${attr(unit===target?.unit)}${attr(!!reason,"disabled")}>${esc(unit.label)}${reason?" — "+esc(reason):""}</option>`).join("");
    const choices=officer.orders.map(text=>`<option${attr(text===order)}>${esc(text)}</option>`).join("");
    dialog("Issue order",`<p class="eyebrow">${esc(officer.name)}</p>
      <p>${officer.range?officer.range+"″ command range":"Own squad only"} · ${O.remaining(u,state)} remaining ${quickRule("Orders","Order rules")}</p>
      <label>Order<select name="order">${choices}</select></label>
      ${quickRule(order,"Read "+order)}
      ${!available?`<p class="order-block">${esc(reason)}</p>`:""}
      <label>Target<select name="target"${attr(!available,"disabled")}>${!target?"<option>No eligible target</option>":""}${options}</select></label>
      ${available?`<p>Check range and line of sight on the table.</p>
        ${units.some(t=>O.rank(t)<O.rank(u)&&O.remaining(t,state)>0)?'<p class="order-block">Giving this order ends any unused senior orders.</p>':""}
        <label>Order test<select name="result">${free?'<option value="pass">Automatic pass · free order</option>':
          Object.entries(results).map(([val,label])=>`<option value="${val}">${esc(label)}</option>`).join("")}</select></label>`:""}
      ${ledger}`,available?"Record order":"Close",values=>{
        if(!available){modal.close();return;}
        const receiver=units.find(x=>x.id===values.target);
        mutate(()=>{
          const error=O.issue(u,receiver,values.order,values.result,state);
          if(error){notice(error);return;}
          modal.close();
          return officer.name+" → "+receiver.label+" · "+values.order+" · "+results[values.result];
        });
        if(!modal.open&&values.result==="double6")notice("Double 6 ends orders for this phase.");
        if(!modal.open&&values.result==="double1")notice("This officer has an immediate free order.");
      });
    const orderPick=$('#modal [name="order"]');
    orderPick.onchange=()=>{orders(u,orderPick.value,$('#modal [name="target"]').value);$('#modal [name="order"]').focus();};
  }
  function objective(index){
    const obj=state.objectives[index];
    const labels={neutral:"Neutral",own:"Yours",enemy:"Enemy",contested:"Contested"};
    dialog(obj?"Edit objective":"Add objective",`<label>Objective name<input name="label" maxlength="48" required
        value="${esc(obj?.label||"Objective "+(state.objectives.length+1))}"></label>
      <label>Control<select name="owner">${Object.entries(labels).map(([value,name])=>
        `<option value="${value}"${attr(value===obj?.owner)}>${name}</option>`).join("")}</select></label>
      <p>Update victory points separately for your mission.</p>
      ${obj?btn("remove-objective","Remove objective","trash",`data-i="${index}"`):""}`,"Save objective",values=>{
        if(!values.label.trim())return;
        modal.close();
        mutate(()=>{
          const result={label:values.label.trim(),owner:values.owner};
          if(obj)state.objectives[index]=result;
          else state.objectives.push(result);
          return result.label+" · "+labels[result.owner];
        });
      });
  }
  // The model with the highest surviving Leadership is a suggestion. A
  // player can use another value to account for a character or mission rule.
  function leader(u,counters){
    let index=0;
    const lost=new Set(),active=new Set();
    for(const t of u.tracks){
      let live=false;
      for(let i=0;i<t.count;i++)if(S.health(u,counters,index++))live=true;
      const labels=live?active:lost;
      labels.add(Army.fold(t.label));
      labels.add(Army.fold(t.label.split(" · ")[0]));
    }
    let best;
    for(const p of u.report.profiles){
      const n=Number(p.stats.Ld??p.stats.LD??p.stats.Leadership),name=Army.fold(p.name);
      if(lost.has(name)&&!active.has(name))continue;
      if(amount(n,10)&&n>(best?.ld||0))best={ld:n,name:p.name};
    }
    return best;
  }
  function moraleUnits(team){
    if(team==="own")return units.filter(u=>alive(u)).map(u=>({label:u.label,best:leader(u,state)}));
    if(!campaign.opposition){
      const {enemyRoster,enemyForces}=campaign;
      if(!enemyRoster||!enemyForces?.length)return [];
      // Opposing casualty records are entered at the end of the engagement.
      // Keep their starting values separate from the tracked force.
      const list=deployedEntries(enemyRoster,enemyForces),base=baselineFor(list,enemyForces);
      campaign.opposition=list.map(u=>({label:u.label,best:leader(u,base)}));
    }
    return campaign.opposition;
  }
  function moraleDie(n){
    const dots=[[],[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]][n];
    const pips=dots.map(i=>`<circle cx="${8+i%3*10}" cy="${8+Math.floor(i/3)*10}" r="3.2"/>`).join("");
    return `<svg class="morale-die" viewBox="0 0 36 36" aria-hidden="true">${pips}</svg>`;
  }
  function moraleCheck(unit){
    const die=n=>`<label>Die ${n}<select name="d${n}" required><option value="">–</option>
      ${[1,2,3,4,5,6].map(x=>`<option>${x}</option>`).join("")}</select></label>`;
    let list,method="Tabletop";
    dialog("Morale check",`<section class="morale">
      <label>Force<select name="team"><option value="own">You · ${esc(player("own"))}</option>
        <option value="enemy">${esc(player("enemy"))}</option></select></label>
      <label>Unit<select name="squad"></select></label>
      <div class="morale-lead"><label>Base Ld<input required min="1" max="10" type="number" inputmode="numeric" name="ld"></label>
        <div><b id="morale-target"></b><small id="morale-source"></small></div></div>
      <div id="morale-bonus" class="morale-relic"></div>
      <label id="morale-enemy" hidden>Enemy relic bearer<select name="bearer">
        <option value="active">Still fighting</option><option value="lost">Wiped out · no bonus</option></select></label>
      <div class="morale-roll">${die(1)}${die(2)}<button type="button" class="primary" id="morale-roll">${icon("dice")}Roll 2D6</button></div>
      <div id="morale-result" aria-live="polite"></div>
      <small>Adjust Leadership for the situation. Roll at or below the target to pass. Record the result and apply any effects on the table.</small>
      </section>`,"Record check",()=>{
        const note=preview();
        if(!note)return;
        const outcome=$("#morale-result").textContent;
        modal.close();mutate(()=>note);notice(outcome);
      });
    const form=modal.querySelector("form");
    const {team,squad,ld,d1,d2}=form.elements;
    function preview(){
      const bonus=currentMorale()?.[team.value];
      const opposing=team.value==="enemy"&&!!bonus;
      $("#morale-enemy").hidden=!opposing;
      const relic=opposing&&form.elements.bearer.value==="lost"?"":bonus;
      const base=+ld.value,valid=ld.validity.valid;
      const target=Math.min(10,base+Number(!!relic));
      const a=+d1.value,b=+d2.value,roll=a+b,ready=valid&&a&&b;
      const result=$("#morale-result");
      $("#morale-target").textContent=valid?"Target "+target:"Enter Leadership";
      $("#morale-bonus").textContent=relic?relic+" · +1 Ld"+(base===10?" (capped at 10)":""):"";
      form.querySelector("[type=submit]").disabled=!ready;
      const outcome=roll<=target?"Passed":"Failed";
      result.dataset.outcome=ready?outcome:"";
      const readout=ready?`${outcome} · ${roll} vs Ld ${target}`:!valid?"Enter a base value from 1 to 10":"Enter two dice or roll here";
      result.innerHTML=moraleDie(a)+moraleDie(b)+`<strong>${readout}</strong>`;
      if(!ready)return;
      const name=list[squad.value]?.label;
      return ["Morale",player(team.value),name,method+" 2D6 ("+a+" + "+b+") = "+roll,
        "Base Ld "+base,relic&&relic+" +1","Target "+target,outcome].filter(Boolean).join(" · ");
    }
    function choose(){
      const best=list[squad.value]?.best;
      ld.value=best?.ld??"";
      $("#morale-source").textContent=best?(team.value==="own"?"Suggested":"At deployment")+" · "+best.name+" "+best.ld:"Use the tabletop value";
      d1.value=d2.value="";method="Tabletop";preview();
    }
    function roster(){
      list=moraleUnits(team.value);
      squad.innerHTML=list.map((u,i)=>`<option value="${i}">${esc(u.label)}</option>`).join("")+'<option value="">Other unit</option>';
      if(team.value==="own"){
        const index=units.filter(u=>alive(u)).indexOf(unit||current());
        if(index!==-1)squad.value=String(index);
      }
      choose();
    }
    team.onchange=roster;squad.onchange=choose;form.elements.bearer.onchange=preview;
    ld.oninput=preview;
    d1.onchange=d2.onchange=()=>{method="Tabletop";preview();};
    $("#morale-roll").onclick=()=>{
      d1.value=1+Math.floor(Math.random()*6);d2.value=1+Math.floor(Math.random()*6);
      method="Rolled";preview();
    };
    roster();
  }
  function reportText(saved,final=false){
    const {state:s,roster,mission,opponent}=saved;
    const players={own:roster.name,enemy:opponent,neutral:"Neutral",contested:"Contested"};
    const lines=[games[roster.game],roster.name+" vs "+opponent,mission,
      `Round ${s.round} · ${playerNames[s.side]} · ${s.phase}`,
      `Victory points · ${s.score.own} – ${s.score.enemy}`];
    if(saved.operation){
      const {briefing,ownBonus,enemyBonus}=saved.operation;
      lines.push(briefing,saved.operation.boarding?(saved.roster.game==="tow"?"Camp raid":"Boarding action"):`Campaign bonuses · +${ownBonus} / +${enemyBonus}`,groundScore(saved));
      const note=moraleNote(saved.operation.morale,roster.name,opponent);
      if(note)lines.push(note);
    }
    lines.push(final?(saved.roster.game==="tow"?(saved.operation.boarding?"Camp raid result":"Settlement battle result"):(saved.operation.boarding?"Boarding result":"Ground battle result")):saved.finished?"Battle ended":"In progress","");
    for(const o of s.objectives)lines.push(o.label+" · "+players[o.owner]);
    lines.push("","Force remaining");
    for(const u of (match===saved?units:BattleUnits.build(db,roster,s))){
      const row=s.units[u.id];
      if(!row)continue;
      const damage=Object.values(row.damage).reduce((a,b)=>a+b,0);
      lines.push([u.label,S.remaining(u,s)+" / "+u.max,damage?damage+(hull(u)?" HP lost":" wounds lost"):"",...row.status].filter(Boolean).join(" · "));
    }
    lines.push("","Battle log",...s.log.map(e=>e.time+" — "+e.text));
    return lines.join("\n");
  }
  function report(saved,finish=false){
    const ending=finish?"End battle?":"Battle report";
    const final=!!campaign&&finish;
    const content=`<div class="report-actions">${btn("download","Save report","share",final?'data-final="yes"':"")}
      ${saved.finished&&army.units.length?btn("replace","New battle","swords"):""}</div>
      ${finish?(campaign?"<p>Return the tabletop score and casualties to the campaign. Save the report now to keep a copy.</p>":
         "<p>End play and keep the report until you start another battle with this roster.</p>"):""}
      <div class="report-text">${esc(reportText(saved,final))}</div>`;
    dialog(ending,content,finish?(campaign?"Return result":"End battle"):"Close",()=>{
      modal.close();
      if(finish&&campaign){leave(campaignResult());return;}
      if(finish){match.finished=true;const completed=match;leave();report(completed);}
    },finish);
  }

  function handle(action,b){
    const d=b?.dataset||{},u=units.find(x=>x.id===d.id),delta=Number(d.amount);
    if(action==="open"&&!match){
      const saved=read();
      if(saved?.finished)report(saved);
      else if(saved)enter(saved);
      else if(army.units.length)setup();
      return;
    }
    if(action==="replace"&&!match){setup(true);return;}
    if(action==="download"){
      const saved=match||read();
      const final=!!campaign&&d.final==="yes";
      if(saved)download(".battle.txt",reportText(saved,final),saved.roster.name);
      if(final)report(saved,true);
      return;
    }
    if(!match)return;
    switch(action){
      case "leave":leave();break;
      case "morale":if(campaign)moraleCheck(u);break;
      case "finish":report(match,true);break;
      case "report":report(match);break;
      case "undo":history(past,future);break;
      case "redo":history(future,past);break;
      case "next":
        filterBy="All";
        mutate(()=>{
          S.advance(state);
          return "Began "+stamp();
        });
        break;
      case "score":
        mutate(()=>{
          state.score[d.side]=Math.max(0,Math.min(9999999,state.score[d.side]+delta));
          return player(d.side)+(delta>0?" +1":" −1")+" VP · "+state.score.own+" – "+state.score.enemy;
        });
        break;
      case "points":
        dialog("Victory points",["own","enemy"].map(side=>`<label>${esc(player(side))}
          <input name="${side}" type="number" min="0" max="9999999" required value="${state.score[side]}"></label>`).join(""),
          "Set score",values=>{
            modal.close();mutate(()=>{
              state.score={own:+values.own,enemy:+values.enemy};
              return "Victory points · "+state.score.own+" – "+state.score.enemy;
            });
          });
        break;
      case "objective":objective();break;
      case "control":objective(+d.i);break;
      case "remove-objective":modal.close();mutate(()=>"Removed "+state.objectives.splice(+d.i,1)[0].label);break;
      case "note":
        dialog("Battle note",`<label>Note<input required maxlength="280" name="note" placeholder="What happened?"></label>`,"Add note",values=>{
          if(!values.note.trim())return;
          modal.close();mutate(()=>values.note.trim());
        });
        $("#modal input").focus();
        break;
      case "filter":filterBy=d.filter;line();$("#battle-line").scrollTop=0;break;
      case "select":case "profile":
        showUnit(u);persist();
        if(action==="profile")setPanel("reference");else reveal();
        break;
      case "models":models(u);break;
      case "status":conditions(u);break;
      case "orders":orders(u);break;
      case "wave":
        dialog("Send in the Next Wave",`<p>Return ${esc(u.label)} at ${campaign?"campaign deployment":"full"} strength from your own board edge at the start of this turn. This clears damage and status markers from this battle.</p>`,"Return squad",()=>{
          modal.close();
          mutate(()=>{
            const error=S.wave(u,units,state);
            if(error){notice(error);return;}
            if(campaign)state.units[u.id]=structuredClone(campaign.baseline.units[u.id]);
            filterBy="All";
            return u.label+" · Returned at full strength from reserve";
          });
          showUnit(u);setPanel("roster");reveal();persist();
        });
        break;
      case "mark":
        mutate(()=>{
          S.mark(u,state);
          return u.label+(marked(u)?" · Acted":" · Ready");
        });
        break;
      case "toggle":
        mutate(()=>{
          if(campaign&&d.status==="Destroyed"&&!alive(u))adjust(u,u.max);
          else S.toggle(u,state,d.status);
          return u.label+" · "+(data(u).status.includes(d.status)?"":"Cleared ")+d.status;
        });
        conditions(u);break;
      case "single":case "wound":case "adjust":case "batch":{
        const index=action==="single"?0:+d.index;
        const scroll=modal.scrollTop;
        mutate(()=>{
          if(action==="adjust"||action==="batch"){
            const before=alive(u);
            adjust(u,delta);
            return u.label+" · "+Math.abs(alive(u)-before)+(delta>0?" restored":" lost")+" · "+alive(u)+" remaining";
          }
          if(campaign&&delta>0&&S.health(u,state,index)>=startingHealth(u,index))return;
          S.wound(u,state,index,delta);
          const left=hull(u)?S.health(u,state,index)+" HP":alive(u);
          return u.label+(d.label?" · "+d.label:"")+(delta>0?" +1":" −1")+(hull(u)?" hull point":" wound")+" · "+left+" remaining";
        });
        if(action==="wound"||action==="batch"){models(u);modal.scrollTop=scroll;}
        break;
      }
    }
  }
  function inspect(id){
    const u=units.find(x=>x.id===id);
    if(!u)return;
    filterBy="All";showUnit(u);reveal();persist();setPanel("reference");
  }
  return {active:()=>!!match,deployed:()=>match?units:null,inspect,handle,forget,setButton,refresh,reopen,sheet,weaponTable,
    startCampaign,validCampaign,validDamage,moraleNote};
})();
