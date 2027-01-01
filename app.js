"use strict";
window.catalogues = {};
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const esc = s => String(s??"").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = num => Number(num).toLocaleString("en-US");
const points = num => `<span class="points">${fmt(num)} <small>pts</small></span>`;
const uid = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
const attr = (test,k="selected")=>test?" "+k:"";
const modal = $("#modal");
const storageKey = "armies-of-heresy.v1";
const games = {fifth:"Warhammer 40,000 · 5th Edition",hh:"The Horus Heresy · 2nd Edition",tow:"Warhammer · The Old World"};
const sides = {fifth:["Imperium","Chaos","Xenos"],hh:["Loyalist","Traitor"],tow:["Order","Destruction","Neutral"]};
const sortRoles = ["HQ","Troops","Elites","Fast Attack","Heavy Support","Primarch","Lords of War","Characters","Core","Special","Rare","Mercenaries","Allies","Fortification","Army Options"];
const tools = (action,symbol,label,extra="")=>`<button data-action="${action}" title="${esc(label)}" aria-label="${esc(label)}" ${extra}>${icon(symbol)}</button>`;
const isMobile = () => matchMedia("(max-width: 900px)").matches;
let store = {lists:[],current:{}}, db, game, army, faction, active, preview, editor, lookup, index, loadId=0;
let tab = "roster", filter = "", hits = [], hit = 0, undo = [], redo = [], base = new Map(), evaluated;
let squadPath="", checks;
let closed = new Set(), expanded = new Set(), openRules = new Set(), toastTimer;
try { const saved = JSON.parse(localStorage.getItem(storageKey)); if (saved?.lists) store=saved; } catch {}
function notice(text) {
  $("#toast").textContent=text;
  $("#toast").hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$("#toast").hidden=true,3300);
}
function save() {
  store.current[game] = army.key;
  store.game=game;
  try {localStorage.setItem(storageKey,JSON.stringify(store));}
  catch {notice("Browser storage unavailable. Export a JSON copy to keep your roster.");}
}
function roster(name,side,fid,limit) {
  return {key:uid(),game,name,side,forces:[fid],limit,units:[]};
}
const getFaction = id => db.factions.find(f=>f.id===id);
const getUnit = key => army.units.find(u=>u.key===key);
function unit(fid,id) {return {key:uid(),faction:fid,id,choices:{},extras:[],loadoutVersion:3};}
function example() {
  if(game==="fifth"){
    const force=db.factions.find(f=>f.name==="Space Marines");
    const r=roster("The Emperor's Shield","Imperium",force.id,1500);
    for(const name of ["Captain","Tactical Squad","Scout Squad","Dreadnought","Assault Squad","Predator"]){
      const id=force.units.find(id=>db.nodes[id].name===name);
      if(id)r.units.push(unit(force.id,id));
    }
    return r;
  }
  const heresy=game==="hh";
  const force = db.factions.find(f=>f.name.includes(heresy?"Blood Angels":"Bretonnia") && !f.name.includes(" - ")) || db.factions[0];
  const r=roster(heresy?"The Crimson Host":"The Lion's Crusade",heresy?"Loyalist":"Order",force.id,heresy?3000:2000);
  const targets=heresy?[/^praetor$/i,/^tactical squad$/i,/^assault squad$/i,/^contemptor dreadnought talon$/i,/^predator squadron$/i,/^crimson paladins/i]:
    [/^duke/i,/^mounted knights of the realm/i,/men.at.arms/i,/peasant bowmen/i,/pegasus knights/i,/field trebuchet/i];
  for (const re of targets) {
    const id=force.units.find(id=>re.test(db.nodes[id].name));
    if(id)r.units.push(unit(force.id,id));
  }
  return r;
}
const scripts=new Map();
function loadCatalogue(next) {
  if(window.catalogues[next])return Promise.resolve(true);
  if(!scripts.has(next))scripts.set(next,new Promise(resolve=>{
    const script=document.createElement("script");
    script.src="data/"+next+".js";
    script.onload=script.onerror=()=>{
      scripts.delete(next);
      resolve(!!window.catalogues[next]);
    };
    document.head.append(script);
  }));
  return scripts.get(next);
}
async function switchGame(next, key=null, openCampaign=false) {
  const seq=++loadId;
  document.body.dataset.game=next;
  $("#campaign-open .icon").outerHTML=icon(next==="tow"?"castle":"orbit");
  if(!window.catalogues[next]) {
    document.body.classList.add("loading");
    if(window.Offline)$("#mast").innerHTML='<div class="setup" role="status"><h1>Opening catalogue…</h1></div>';
    const ok = await loadCatalogue(next);
    if(seq!==loadId)return;
    if(!ok){
      $("#mast").innerHTML=window.Offline?
        '<div class="setup"><h1>Catalogue unavailable</h1><p>Reconnect and select the game above to retry.</p></div>':
        '<div class="setup"><h1>Load the catalogue</h1><p>Run <b>Start.cmd</b> or <code>python prepare.py</code> in this folder. Then reload this page.</p></div>';
      return;
    }
  }
  game=next;
  db=window.catalogues[game];
  refs=References.create(db,game);
  base.clear(); index=null;
  $("#library-button").hidden=!Books.available();
  $("#look").placeholder=Books.available()?"Search rules, units, book pages…":"Search rules, units, equipment…";
  const chosen=store.lists.find(a=>a.game===game && a.key===(key||store.current[game])) || store.lists.find(a=>a.game===game);
  if(!chosen) store.lists.push(example());
  openRoster(chosen||store.lists.at(-1),openCampaign);
  document.body.classList.remove("loading");
  window.Offline?.start(game);
}
function refreshDescriptions() {
  if(!army||document.body.classList.contains("loading"))return;
  refs=References.create(db,game);
  index=null;
  base.clear();
  evaluateRoster();
  if(Battle.active())Battle.refresh();
  if(Codex.active())Codex.refresh();
  const scroll=$("#sheet").scrollTop;
  renderSheet();
  $("#sheet").scrollTop=scroll;
  if(definition.open){
    trail.at(-1).scroll=$("#definition .paper").scrollTop;
    renderDefinition();
  }
  if(!$("#hits").hidden)suggest();
}
function openRoster(r,openCampaign=false) {
  army=r;
  Quick.reset();
  for(const u of army.units)Army.upgrade(db,u);
  faction=r.forces[0]; undo=[];redo=[];
  clearSelection();
  const first=r.units[1]||r.units[0];
  active=first?.key;
  preview=first?null:getFaction(faction).units[0];
  resetCatalogue();
  $("#look").value=""; hideHits();
  setPanel(first?"roster":"catalogue"); save(); render();
  for(const area of $$(".scroll")) area.scrollTop=0;
  if(!openCampaign)Battle.reopen();
}
function clearSelection(){
  editor=lookup=preview=active=null;
  squadPath="";
  expanded.clear(); openRules.clear();
}
function resetCatalogue() {
  index=null;
  closed.clear(); filter=""; $("#query").value=""; $("#units").scrollTop=0;
  $("#role-filter").innerHTML="";
}
function setPanel(name){
  tab=name;document.body.dataset.panel=tab;
  for(const b of $$("[data-panel]"))if(b.tagName==="BUTTON")b.setAttribute("aria-pressed",String(b.dataset.panel===tab));
}
function recordChange() {
  undo.push(JSON.stringify(army));
  if(undo.length>60)undo.shift();
  redo=[];
  $('[data-action="undo"]').disabled=false;
  $('[data-action="redo"]').disabled=true;
}
function change(fn) {
  recordChange();
  fn(); save(); render();
}
function restore(from,to){
  if(!from.length)return;
  to.push(JSON.stringify(army));
  const previous=JSON.parse(from.pop());
  if(!previous.codex)delete army.codex;
  Object.assign(army,previous);
  if(!army.forces.includes(faction)) {faction=army.forces[0];resetCatalogue();}
  if(!getUnit(active)){clearSelection();active=army.units[0]?.key;}
  save(); render();
}
function baseline(id){
  if(!base.has(id)) base.set(id,Army.evaluate(db,{id}));
  return base.get(id);
}
const roleIcon = role=>/HQ|Character|Primarch/i.test(role)?"crown":/Fast/i.test(role)?"bolt":/Elites|Special|Rare/i.test(role)?"star":/Troop|Core/i.test(role)?"shield":"flag";
function portrait(n,fid){
  const f=getFaction(fid)?.name||"", s=n.name+" "+n.role;
  if(game==="fifth"){
    if(/orks/i.test(f))return 11;
    if(/necron/i.test(f))return 8;
    if(/dark eldar/i.test(f))return 10;
    if(/eldar/i.test(f))return 9;
    if(/tyranid/i.test(f))return 13;
    if(/tau empire/i.test(f))return 12;
    if(/tank|predator|whirlwind|vindicator|rhino|land raider|leman russ|basilisk|ordnance battery|artillery|hellhound|chimera/i.test(s))return 4;
    if(/dreadnought|sentinel|terminator|penitent|defiler/i.test(s))return 2;
    if(/chaos|daemon/i.test(f))return 14;
    if(/psyker|librarian|inquisitor|rune priest|techmarine|techpriest/i.test(s))return 15;
    if(/sisters|witch hunters/i.test(f))return 7;
    if(/krieg/i.test(f))return 6;
    if(/guard/i.test(f)||/scout/i.test(s))return 5;
  }
  if(game!=="tow"){
    if(/daemon/i.test(f))return 6;
    if(/tank|predator|baneblade|rhino|sicaran|lord.s? of war|leviathan tank|artillery|land raider|squadron|spartan/i.test(s))return 4;
    if(/dreadnought|automata|terminator|titan|knight/i.test(s))return 2;
    if(/militia|auxilia|assassin/i.test(f))return 5;
    if(/mechanicum|techmarine|magos|librarian/i.test(s+f))return 7;
    if(/HQ|primarch|command/i.test(s))return 0;
    if(/fast attack|assault|dawnbreaker|destroyer/i.test(s))return 3;
    return /paladin|veteran/i.test(s)?0:1;
  }
  if(/dragon|carnosaur|lizardmen/i.test(s+f))return 15;
  if(/tomb|vampire/i.test(f))return 14;
  if(/dwarf|dwarfen/i.test(f))return 12;
  if(/orc|goblin|ogre|skaven/i.test(f))return 11;
  if(/daemon|beastmen|chaos/i.test(f))return 6;
  if(/on foot/i.test(n.name))return 8;
  if(/knight|horse|rider|cavalry/i.test(n.name) && !/character/i.test(n.role))return 10;
  if(/elf|elves/i.test(f))return 13;
  return /character|duke|lord|baron/i.test(s)?8:9;
}
function art(n,fid){
  const i=portrait(n,fid);
  return `<span class="portrait" style="--px:${i%4*100/3}%;--py:${Math.floor(i/4)*100/3}%" aria-hidden="true"></span>`;
}
function evaluateRoster(){
  Quick.invalidate();
  if(lookup?.kind==="fielded")lookup=null;
  evaluated = new Map(army.units.map(u=>[u.key,Army.evaluate(db,u,army.side)]));
  checks=Validation.check(db,army,evaluated);
  if(checks){
    for(const u of army.units){
      const r=evaluated.get(u.key);
      if(getFaction(u.faction).name==="Imperial Guard")r.hasChenkov=checks.hasChenkov;
      r.warnings=[...new Set(checks.issues.filter(x=>x.key===u.key).map(x=>x.message))];
    }
  }
}
function render(){
  evaluateRoster();
  const total = [...evaluated.values()].reduce((a,r)=>a+r.cost,0);
  const remaining=army.limit-total;
  document.title=army.name+" · Armies of Heresy";
  $("#mast").innerHTML=`<div class="mast-text">
    <div class="edition"><i></i>${game==="fifth"?"Warhammer 40,000 &nbsp; / &nbsp; 5th Edition":game==="hh"?"Age of Darkness &nbsp; / &nbsp; 2nd Edition":"Warhammer Fantasy &nbsp; / &nbsp; The Old World"}</div>
    <button class="title" title="Rename roster or edit points" data-action="settings"><h1>${esc(army.name)}</h1>${icon("edit")}</button>
    <div class="settings">
      <button data-action="settings">${icon("shield")}${army.side}${icon("down")}</button>
      <button data-action="settings">${icon("flag")}<span>${esc(getFaction(army.forces[0]).name)}</span>${icon("down")}</button>
      <button data-action="allies">${icon(army.forces.length>1?"swords":"plus")}<span>${army.forces.length>1?esc(getFaction(army.forces[1]).name):"Add allies"}</span></button>
    </div></div>
    <button class="budget ${remaining<0?"over":""}" data-action="settings" title="Edit points limit">
      <span><b>${fmt(total)}</b> / ${fmt(army.limit)} <small>pts</small>${icon("edit")}</span>
      <span class="meter"><i style="width:${Math.max(0,Math.min(100,total/army.limit*100))}%"></i></span>
      <span>${fmt(Math.abs(remaining))} points ${remaining<0?"over limit":"remaining"}</span>
    </button>`;
  $("#forces").innerHTML=army.forces.length>1?army.forces.map(fid=>`<button data-force="${fid}" class="${fid===faction?"current":""}">${esc(getFaction(fid).name)}</button>`).join(""):"";
  $('[data-action="undo"]').disabled=!undo.length;
  $('[data-action="redo"]').disabled=!redo.length;
  renderCatalogue();renderArmy();renderSheet();
  Battle.setButton();
}
function catalogueGroups() {
  const f=getFaction(faction), q=Army.fold($("#query").value);
  const groups=new Map();
  Quick.matches.clear();
  for(const id of f.units) {
    const n=db.nodes[id];
    if(n.side && n.side!==army.side)continue;
    if(!Army.fold(n.name+" "+n.role).includes(q)&&!Quick.matchOption(n,q))continue;
    const role=n.expansion && !f.expansion?"Imperial Armour":n.role;
    if(!groups.has(role))groups.set(role,[]);
    groups.get(role).push(id);
  }
  const rank=r=>sortRoles.includes(r)?sortRoles.indexOf(r):50;
  const onlyOptions=ids=>ids.every(id=>Quick.matches.has(db.nodes[id]));
  return [...groups].sort(([a,x],[b,y])=>Number(onlyOptions(x))-Number(onlyOptions(y))||rank(a)-rank(b));
}
function renderCatalogue() {
  const groups=catalogueGroups().filter(([role])=>!filter||filter===role);
  $("#count").textContent=groups.reduce((n,[,ids])=>n+ids.length,0);
  const sel=preview||getUnit(active)?.id;
  $("#units").innerHTML=groups.map(([role,ids],idx)=>{
    const isOpen=!closed.has(role);
    ids.sort((a,b)=>Number(Quick.matches.has(db.nodes[a]))-Number(Quick.matches.has(db.nodes[b]))||db.nodes[a].name.localeCompare(db.nodes[b].name));
    return `<button class="group-title" data-role="${esc(role)}" aria-expanded="${isOpen}">${icon(roleIcon(role))}${esc(role)}<span>${ids.length}</span>${icon(isOpen?"up":"down")}</button>`+
    (isOpen?ids.map(id=>{
      const n=db.nodes[id],match=Quick.matches.get(n);
      const hint=match?`<small class="option-hint">Option · ${esc(match.name)}</small>`:"";
      return `<div class="catalog-row ${id===sel?"selected":""}"><button data-preview="${id}"><span>${esc(n.name)}${hint}</span>${points(baseline(id).cost)}</button>${tools("add","plus","Add "+n.name,`data-id="${id}"`)}</div>`;
    }).join(""):"");
  }).join("")||`<div class="empty small">No matching units.<button data-action="clear-filter">Clear filters</button></div>`;
}
function showFilter(){
  const box=$("#role-filter");
  if(box.children.length && !filter){box.innerHTML="";return;}
  const roles=[...new Set(getFaction(faction).units.map(id=>db.nodes[id].expansion && !getFaction(faction).expansion?"Imperial Armour":db.nodes[id].role))];
  box.innerHTML=`<select aria-label="Unit role" id="role"><option value="">All roles</option>${roles.map(s=>`<option${attr(filter===s)}>${esc(s)}</option>`).join("")}</select>${tools("clear-filter","close","Reset filters")}`;
}
function renderArmy(){
  const status=$("#checks");
  status.hidden=!checks;
  if(checks){
    const count=checks.issues.length;
    status.classList.toggle("review",!!count);
    status.innerHTML=icon(count?"warning":"check")+"Army checks"+
      `<span>${count?count+" to review":"No issues found"}</span>`+icon("next");
  }
  const num=army.units.length;
  $("#unit-count").textContent=num+(num===1?" unit":" units");
  $("#army").innerHTML=army.forces.map((fid,i)=>{
    const list=army.units.filter(u=>u.faction===fid);
    return `<div class="detachment"><button data-force="${fid}">${icon("flag")}${esc(getFaction(fid).name)}</button><span></span>${army.forces.length>1?points(list.reduce((n,u)=>n+evaluated.get(u.key).cost,0)):""}</div>`+
      list.map(u=>{
        const r=evaluated.get(u.key), n=r.root, editing=editor===u.key;
        return `<div class="card ${active===u.key&&!preview?"selected":""}" data-key="${u.key}">
          <div class="unit">
            <button class="unit-name" data-action="select">${art(n,fid)}<span><strong>${esc(n.name)}</strong>
              <small>${esc(n.role)}${r.models?" &nbsp;·&nbsp; "+r.models+(r.models===1?" model":" models")+(r.squads?" total":""):""}${r.warnings.length?' &nbsp; '+icon("warning"):""}</small></span>${points(r.cost)}</button>
            ${tools("unit-menu","dots","Unit actions")}
            ${tools("edit",editing?"up":"down",editing?"Close options":"Edit models and equipment",`aria-expanded="${editing}"`)}
          </div>
          ${editing?renderEditor(u,r):""}</div>`;
      }).join("") + (!list.length?`<div class="empty"><img src="assets/seal.svg" alt=""><h2>${i?"Add allied units":"Muster your army"}</h2><p>Use the + beside a unit to add it to your roster.</p><button data-force="${fid}">Browse ${esc(getFaction(fid).name)}</button></div>`:"");
  }).join("");
}

function showChecks(){
  let lastForce;
  const slots=checks.slots.map(({role,count,min,max,points,label,limitText,force=army.forces[0]},i)=>{
    const low=count<min, over=count>max;
    const heading=lastForce!==force&&army.forces.length>1?`<div class="detachment">${esc(getFaction(force).name)}</div>`:"";
    lastForce=force;
    const gauge=points||max>8;
    const ratio=Math.min(100,Math.max(0,100*count/Math.max(1,points?army.limit:max)));
    const marker=points?Math.min(100,100*(min||max)/army.limit):100;
    const bars=gauge?`<i class="filled" style="width:${ratio}%"></i><i class="boundary" style="left:${marker}%"></i>`:
      Array.from({length:max},(_,i)=>`<i class="${i<count?"taken":i<min?"required":""}"></i>`).join("");
    const amount=points?fmt(count)+" pts":Number.isFinite(max)?count+" / "+max:fmt(count);
    return heading+`<button type="button" class="slot${low||over?" flagged":""}" data-action="slot" data-slot="${esc(role)}" data-index="${i}">
      <strong>${esc(label||role)}${limitText?`<small>${esc(limitText)}</small>`:""}</strong>
      <span class="${gauge?"allocation":"pips"}" aria-hidden="true">${bars}</span><span>${amount}</span>${icon("next")}
    </button>`;
  }).join("");
  const rows=checks.issues.map((issue,i)=>{
    const u=getUnit(issue.key);
    const title=u?db.nodes[u.id].name+" · Unit "+(army.units.indexOf(u)+1):"";
    const body=`<span>${title?`<small>${esc(title)}</small>`:""}${esc(issue.message)}</span>`;
    return u||issue.role||issue.kind==="budget"?
      `<button type="button" class="menu-btn issue" data-action="issue" data-index="${i}">${body}${icon("next")}</button>`:
      `<div class="issue">${body}</div>`;
  }).join("");
  dialog("Army checks",`<p class="eyebrow">${esc(checks.label||getFaction(army.forces[0]).name)}</p>
    <p>${esc(checks.help)}</p>
    ${slots?`<div class="chart">${slots}</div>`:""}
    <div class="review-title">${icon(rows?"warning":"check")}${rows?"Review these selections":"No issues found"}</div>
    ${rows}<p class="check-footer">These checks are advisory. Confirm mission rules, allies and special exceptions with your opponent.</p>`);
}
function goToCheck(issue){
  modal.close();
  if(issue.kind==="budget"){settings("settings");return;}
  let u=getUnit(issue.key);
  if(issue.role&&!u){
    const fid=issue.force||army.forces[0];
    const slot=checks.slots.find(s=>s.role===issue.role&&(s.force||army.forces[0])===fid);
    if(slot&&slot.count>slot.max)u=army.units.findLast(x=>x.faction===fid&&db.nodes[x.id].role===slot.role);
    if(!u){
      faction=fid;resetCatalogue();
      if(catalogueGroups().some(([role])=>role===issue.role)){filter=issue.role;showFilter();}
      setPanel("catalogue");render();
      return;
    }
  }
  if(!u)return;
  selectUnit(u,true);
  if(issue.path){squadPath=issue.path;expanded.add(squadPath);}
  render();
  const card=$("#army .selected");
  const row=[...card.querySelectorAll("[data-squad-row]")].find(x=>x.dataset.squadRow===issue.path);
  (row||card).scrollIntoView({block:"start"});
}

function loadout(chosen){
  const parts=new Map();
  for(const {n,copies,depth} of chosen){
    if(!depth||n.kind==="group"||!n.cost&&!/^(Mortar|Flamer|Grenade Launcher|Sniper Rifle)$/.test(n.name))continue;
    if(/ with (special|heavy) weapon$/.test(n.name))continue;
    const label=n.name.replace(/ \((whole squad|dedicated transport)\)$/,"");
    parts.set(label,(parts.get(label)||0)+copies);
  }
  return [...parts].map(([name,n])=>(n>1?n+" × ":"")+name).join(", ");
}
function renderEditor(u,r) {
  function renderCopies(c,step,depth,copies){
    const squads=r.squads && !depth;
    const rows=Army.instances(c).map(part=>{
      const {path,index}=part,open=expanded.has(path);
      const s=squads&&r.squads.find(s=>s.path===path);
      const label=s?s.label:c.n.name+" "+(index+1);
      const details=s?s.report.chosen:r.chosen.filter(o=>o.path.startsWith(path+"/"));
      const kit=loadout(details);
      const data=`data-squad="${esc(path)}"`;
      return `<div class="individual${s&&squadPath===path?" current":""}" data-squad-row="${esc(path)}" data-path="${esc(path)}">
        <div class="opt-row">
          <button data-action="expand" aria-expanded="${open}">${icon(open?"up":"down")}
            <span class="opt-name">${esc(label)}
              ${s?`<small>${s.report.models} models · ${fmt(s.report.cost)} pts</small>`:""}
              ${kit?`<small class="kit">${esc(kit)}</small>`:""}
            </span></button>
          ${s?tools("squad","eye","View "+label+" profile",data)+tools("squad-menu","dots",label+" actions",data):""}
        </div>
        ${open?`<div class="children">${children(c.n,path,depth+1,copies)}</div>`:""}
      </div>`;
    }).join("");
    return `<div class="option copies">
      <div class="opt-row" data-path="${esc(c.path)}">
        <span class="opt-name">${esc(c.n.name)}<small>${Army.low(c.n)}–${Army.high(c.n)}${squads?" squads":""}</small></span>${step}
      </div>${rows}</div>`;
  }
  function children(parent,path,depth,copies) {
    if(depth>20 || !parent.children)return "";
    const opts=Army.options(db,parent,path,u.choices);
    const group=parent.kind==="group", single=group&&Army.high(parent)===1;
    const total=Army.countOptions(db,opts,u.choices);
    return opts.map(c=>{
      const {n,qty}=c, min=Army.low(n), max=Army.high(n);
      const isGroup=n.kind==="group", fixed=!isGroup&&min===max;
      const selected=(isGroup?Army.options(db,n,c.path,u.choices).filter(x=>x.qty&&x.n.kind!=="group"):[]);
      const open=expanded.has(c.path), nested=n.children?.length && qty;
      const unitCost=Army.price(n,r.chosen)*copies*(n.perModel?Math.max(1,r.models):1);
      const squad=r.squads?.find(s=>s.path===c.path);
      const conscripts=r.squads && n.name==="Conscripts";
      const needsOfficer=r.squads && n.name==="Send in the Next Wave" && !r.hasChenkov;
      let price=unitCost?`<small>${unitCost>0?"+":""}${fmt(unitCost)} pts${n.perModel?" ("+n.cost+"/model)":copies>1?" ("+Army.price(n,r.chosen)+" each)":""}</small>`:"";
      if(squad)price=`<small>${squad.report.models} models · ${fmt(squad.report.cost)} pts</small>`;
      else if(conscripts)price='<small>20–50 models · from 80 pts</small>';
      else if(r.squads && n.name==="Conscript")price=`<small>${min}–${max} models · ${n.cost} pts each</small>`;
      if(needsOfficer)price+='<small>Requires Commander Chenkov</small>';
      if(c.weight>1)price+="<small>Replaces two models</small>";
      const regular=opts.find(o=>o.regular && o!==c);
      const full=group && !single && total+c.weight>Army.high(parent)+(regular?.qty||0);
      const atMax=qty>=max || full;
      const step=`<div class="step">${tools("minus","minus","Remove one "+n.name,attr(qty<=min,"disabled"))}<input type="number" aria-label="${esc(n.name)} quantity" min="${min}" max="${max}" value="${qty}" data-qty>${tools("plus","plus","Add one "+n.name,attr(atMax,"disabled"))}</div>`;
      if(Army.separate(db,r.root,c) && (!depth&&r.squads || qty>1))return renderCopies(c,step,depth,copies);
      const places=isGroup&&min===max&&min>1?selected.reduce((s,x)=>s+x.qty*x.weight,0)+" / "+max+" · ":"";
      const label=`<span class="opt-name">${esc(squad?.label||n.name)}${isGroup?`<small>${places}${esc(selected.map(x=>(x.qty>1?x.qty+" × ":"")+x.n.name).join(", ")|| (min?"Choose "+min:"Optional"))}</small>`:price}</span>`;
      const canToggle=!isGroup&&!fixed&&(single||max<=1);
      return `<div class="option ${isGroup?"nested":""}" data-path="${esc(c.path)}">
        <div class="opt-row">
          ${canToggle?`<button data-action="toggle" class="pick" role="${single?"radio":"checkbox"}" aria-checked="${!!qty}"${attr((needsOfficer||full)&&!qty,"disabled")}><i>${qty?icon("check"):""}</i>${label}</button>`:
              nested?`<button data-action="expand">${icon(open?"up":"down")}${label}</button>`:label}
          ${canToggle&&nested?tools("expand",open?"up":"down","Configure "+n.name):""}
          ${squad?tools("squad","eye","View "+n.name+" profile",`data-squad="${esc(c.path)}"`):""}
          ${squad?tools("squad-menu","dots",squad.label+" actions",`data-squad="${esc(c.path)}"`):""}
          ${isGroup||canToggle?"":fixed?`<small>${qty>1?qty+"×":"Included"}</small>`:step}
        </div>
        ${open&&nested?`<div class="children">${children(n,c.path,depth+1,copies*qty)}</div>`:""}
      </div>`;
    }).join("");
  }
  return `<div class="editor"><div class="editor-label">Models &amp; equipment</div>
    ${r.warnings.map(w=>`<div class="warn">${icon("warning")}${esc(w)}</div>`).join("")}
    ${children(r.root,"",0,1)}
    ${u.extras.map((x,i)=>`<div class="opt-row"><span>${x.qty} × ${esc(x.name)}</span>${points(x.qty*x.cost)}${tools("remove-extra","trash","Remove adjustment",`data-index="${i}"`)}</div>`).join("")}
    <div class="edit-actions"><button data-action="extra">${icon("plus")}Custom item</button><button data-action="inspect">${icon("eye")}Details</button><button data-action="edit">Done ${icon("check")}</button></div></div>`;
}
const isStat=p=>["Model","Unit","Vehicle","Fortification","Knights and Titans","Walker Vehicle","Super-Heavy Walker","Super-Heavy Vehicle"].includes(p.type)&&Object.keys(p.stats).some(k=>/^(M|Move|WS|BS|A|HP|W|T|S|Ld|Armour|Front|Movement)$/i.test(k));
const definition=$("#definition");
let refs, trail=[];
function termButton(entry,fid,name=entry.item.name,style="term"){
  return `<button type="button" class="${style}" data-ref="${entry.num}" data-fid="${esc(fid)}" aria-haspopup="dialog">${esc(name)}</button>`;
}
function linked(text,owner,fid,field=""){
  const value=String(text||"").replaceAll("**","").replace(/\[\[([^\]]+)\]\]/g,"$1");
  let html="",end=0;
  for(const m of refs.links(value,{owner,force:getFaction(fid)?.name,field})){
    const name=value.slice(m.start,m.end);
    html+=esc(value.slice(end,m.start))+termButton(m.entry,fid,name);
    end=m.end;
  }
  return (html+esc(value.slice(end))).replace(/\n/g,"<br>");
}
function textBlock(value,item,fid,field){
  if(!value)return esc(window.Offline?.missing()||"This entry has no definition in the catalogue.");
  if(References.stub(value))return `<p class="unresolved">This supplement is missing a definition. The catalogue cites ${esc(value.replace(/^\(?see /i,"").replace(/[.)]+$/,""))}.</p>`;
  // Hide redundant trailing citations only when the explanation is present.
  let body=value;
  if(game==="hh"&&["Deep Strike","Outflank"].includes(item.name))body=body.replace(/ as described on page 31[01]\b/,"");
  if(game==="tow"&&["Detachment","Regimental Unit"].includes(item.name))body=body.replace(" (see page 282)","");
  const match=value.match(/\s+\((?:see )?(?:C:\s*\w+,?\s*p(?:g)?\.?\s*\d+|p\d+\s+C:\w+)\)\.?$/i);
  if(match&&item.origin)body=value.slice(0,match.index).trimEnd().replace(/([a-z\d"])$/i,"$1.");
  if(game!=="tow")return linked(body,item,fid,field);
  const [main,...see]=body.split(/\bRelated:\s*/);
  const html=References.blocks(main).map(part=>{
    if(part.text!==undefined)return linked(part.text.trim(),item,fid,field);
    const {head,rows}=part;
    const headings=head.map(h=>`<th scope="col">${esc(h.replaceAll("**","").replace(/([a-z])([A-Z])/g,"$1 $2"))}</th>`).join("");
    const contents=rows.map(row=>`<tr>${row.map((v,i)=>{
      const type=/special\s*rules/i.test(head[i])?"Special Rules":"";
      return i?`<td>${linked(v,item,fid,type)}</td>`:`<th scope="row">${linked(v,item,fid)}</th>`;
    }).join("")}</tr>`).join("");
    return `<div class="tablewrap rule-table" tabindex="0"><table>${headings?`<thead><tr>${headings}</tr></thead>`:""}<tbody>${contents}</tbody></table></div>`;
  }).join("");
  // A quoted rule name can contain a comma, e.g. “Look Out, Sir!”.
  const topics=see.flatMap(s=>s.match(/(?:"[^"\n]+"|[^,"\n]+)+/g)||[]).map(s=>s.trim()).filter(Boolean);
  return html+(topics.length?`<div class="related"><b>Related rules</b>${topics.map(s=>{
    const target=refs.resolve(s,{owner:item,force:getFaction(fid)?.name});
    return target&&target.item!==item?termButton(target,fid,s,"book-link"):`<span>${linked(s,item,fid)}</span>`;
  }).join("")}</div>`:"");
}
function cite(src,item){
  const origin=item?.origin;
  const label=origin?origin.book+" · p. "+origin.printed:src;
  if(!label)return "";
  const summary=item?.summary?"Play summary · ":"";
  const visible=label.replace(/\s*[,·]\s*p\..*$/i,"");
  return `<p class="source" title="${esc(label)}">${esc(summary+visible)}</p>`;
}
function infoRows(p,fid){
  return `<dl>${Object.entries(p.stats).filter(([,v])=>v||v===null).map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${textBlock(v,p,fid,k)}</dd></div>`).join("")}</dl>`+cite(p.source,p);
}
function description(item,fid){
  const targets=refs.related(item,getFaction(fid)?.name);
  const more=targets.length?`<div class="related">${targets.map(e=>termButton(e,fid,e.item.name,"book-link")).join("")}</div>`:"";
  if(item.stats)return (isStat(item)?statTables([item],fid):infoRows(item,fid))+more;
  const body=!item.text&&targets.length&&game==="hh"&&!window.Offline?.missing()?
    "The catalogue lists these related rules separately. The full entry is unavailable.":textBlock(item.text,item,fid);
  return body+more+cite(item.source,item);
}
function renderDefinition(){
  const {entry,fid,label,scroll}=trail.at(-1);
  const item=entry.item;
  $("#definition-label").textContent=item.order?"Imperial Guard order":item.type||"Rule reference";
  $('#definition [data-action="previous-rule"]').hidden=trail.length<2;
  const sheet=$("#definition .paper");
  const title=/\d/.test(label)&&!/\d/.test(item.name)?label:item.name;
  sheet.innerHTML=Quick.star({...entry,name:item.name})+`<h2 id="definition-title">${esc(title)}</h2><div class="full-text">${description(item,fid)}</div>${referenceLinks(item,fid)}`;
  sheet.scrollTop=scroll;
}
function showDefinition(button){
  const entry=refs.entries[+button.dataset.ref];
  if(!entry)return;
  if(!definition.open)trail=[];
  else trail.at(-1).scroll=$("#definition .paper").scrollTop;
  trail.push({entry,fid:button.dataset.fid,label:button.textContent,scroll:0});
  renderDefinition();
  if(!definition.open)definition.showModal();
  else $('#definition [data-action="previous-rule"]').focus({preventScroll:true});
}
definition.addEventListener("click",e=>{if(e.target===definition)definition.close();});
definition.addEventListener("close",()=>{trail=[];});
function statTables(profiles,fid) {
  const tables = new Map();
  for(const p of profiles) {
    const columns=Object.keys(p.stats).filter(k=>k.length<=6&&String(p.stats[k]).length<10);
    const key=JSON.stringify(columns);
    if(!tables.has(key))tables.set(key,[]);
    tables.get(key).push(p);
  }
  return [...tables].map(([k,ps])=>{
    const cols=JSON.parse(k);
    const other=ps.map(p=>Object.fromEntries(Object.entries(p.stats).filter(([k,v])=>v&&!cols.includes(k))));
    return (cols.length?`<div class="tablewrap"><table><thead><tr><th>Profile</th>${cols.map(c=>`<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>
      ${ps.map(p=>`<tr><th>${esc(p.name)}</th>${cols.map(c=>`<td>${esc(p.stats[c])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`:"")
      + [...new Set(other.map((stats,i)=>Object.entries(stats).map(([k,v])=>`<span><b>${esc(k)}</b> &nbsp;${linked(v,ps[i],fid,k)}</span>`).join(" ")))].filter(Boolean).map(s=>`<div class="traits">${s}</div>`).join("");
  }).join("");
}
function disclosure(title,html,cat,count=0){
  const key=cat+":"+title;
  return `<details data-rule="${esc(key)}"${attr(openRules.has(key),"open")}><summary>${count>1?`<b>${count}×</b>`:""}${esc(title)}${icon("plus")}</summary><div class="definition">${html}</div></details>`;
}
function referenceLinks(item,fid) {
  if(!Books.available())return "";
  if(item.book)return Books.link(item.book,item.page,item.name,"View original");
  const id=Books.anchor(item,fid),pin=Books.pinnedLink(id,item.name);
  if(pin)return pin;
  if(item.origin){
    const {book,printed}=item.origin;
    const page=Books.printedPage(book,printed);
    if(page)return Books.link(book,page,item.name,"View original",id);
  }
  if(item.text&&!item.origin){
    const key=References.key(item.name);
    const title=["rapid fire","assault","pistol","heavy","ordnance"].includes(key)?key+" weapons":key;
    const section=refs.sections.get(title)?.item;
    if(section)return Books.link(section.book,section.page,item.name,"View original",id);
  }
  return Books.searchLink(item,fid,id);
}
function platoonOverview(r,fid){
  const rows=r.squads.map(({path,label,report})=>{
    const kit=loadout(report.chosen);
    return `<section class="squad-card">
      <button data-action="squad" data-squad="${esc(path)}" aria-label="Inspect ${esc(label)}">
        <span>${esc(label)}
        <small>${report.models} models · ${fmt(report.cost)} pts</small>
        ${kit?`<small>${esc(kit)}</small>`:""}</span>
        ${icon("next")}</button>
      ${statTables(report.profiles.filter(isStat),fid)}
    </section>`;
  }).join("");
  const extras=preview||lookup?[]:getUnit(active)?.extras||[];
  return `<h3>${icon("shield")}Squad profiles</h3>
    <p class="squad-help">Select a squad for its equipment and rules.</p>${rows}
    ${extras.map(e=>`<div class="plain">${e.qty}× ${esc(e.name)} · ${points(e.qty*e.cost)}</div>`).join("")}`;
}
function unitSheet(r,fid,part=null) {
  const n=r.root;
  if(r.squads){
    const selected=r.squads.find(s=>s.path===(lookup?lookup.squadPath:squadPath));
    if(selected)return `<button class="back" data-action="platoon">${icon("back")}Back to ${esc(n.name)}</button>`+
      unitSheet(selected.report,fid,selected);
  }
  const role=part?.group || (part?part.label===n.name?"Platoon squad":n.name:n.role);
  const head=`<div class="sheet-heading">${art(n,fid)}<div class="eyebrow">${icon(roleIcon(role))}${esc(role)}</div>
    <h2>${esc(part?.label||n.name)}</h2><div class="meta">${r.squads?"Platoon total · ":""}${points(r.cost)}${part?.tracks?" · Starting strength "+part.max:r.models?" &nbsp;·&nbsp; "+r.models+" model"+(r.models===1?"":"s"):""}</div></div>
    ${preview&&!lookup&&!part?`<button class="add-sheet" data-action="add" data-id="${preview}">${icon("plus")}Add to roster</button>`:""}`;
  if(r.squads)return head+Books.codex(n,fid)+platoonOverview(r,fid)+cite(n.source);
  const stats=r.profiles.filter(isStat);
  const equipment=r.profiles.filter(p=>!isStat(p)&&!/^(Base|Unit|Model)$/.test(p.type));
  const meta=r.profiles.filter(p=>!stats.includes(p)&&!equipment.includes(p));
  const plain=new Map();
  for(const {n,copies} of r.chosen) {
    if(n.kind==="item" && !n.children?.length&&!n.profiles?.length&&!n.rules?.length&&!/^(none|no |default)/i.test(n.name))
      plain.set(n.name,(plain.get(n.name)||0)+copies);
  }
  const additions=part?.extras || getUnit(active)?.extras || [];
  const items=equipment.map(p=>disclosure(p.name,description(p,fid)+referenceLinks(p,fid),"gear",p.type==="Wargear Item"?0:p.count)).join("")+
    [...plain].map(([s,count])=>`<div class="plain">${count>1?count+"× ":""}${linked(s,n,fid,"gear")}</div>`).join("")+
    (part?.extras || !preview&&!lookup&&!part?additions.map(e=>`<div class="plain">${e.qty}× ${esc(e.name)} · ${points(e.qty*e.cost)}</div>`).join(""):"");
  return head+`
    ${part && n.name==="Conscripts"?'<p class="squad-help">20–50 Conscripts · 4 pts each</p>':""}
    <div class="sheet-links">${Books.codex(n,fid)}${items?`<button class="book-link" data-action="gear">${icon("swords")}${game==="tow"?"Equipment":"Wargear"}</button>`:""}</div>
    ${stats.length?statTables(stats,fid):""}
    ${part?.tracks?Battle.weaponTable(part):""}
    ${meta.map(p=>`<div class="traits">${Object.entries(p.stats).map(([k,v])=>`<span><b>${esc(k)}</b> ${linked(v,p,fid,k)}</span>`).join("")}</div>`).join("")}
    ${r.rules.length?`<h3>${icon("book")}Special rules</h3>${r.rules.map(p=>disclosure(p.name,description(p,fid)+referenceLinks(p,fid),"rule")).join("")}`:""}
    ${items?`<h3 id="gear-title">${icon("swords")}${part?.tracks?"Starting ":""}${game==="tow"?"Equipment":"Wargear"}</h3>${items}`:""}
    ${cite(n.source)}`;
}
function renderSheet(){
  const u=getUnit(active);
  let html="";
  if (lookup) {
    const {kind,id}=lookup;
    const item=kind==="section"?db.sections[id]:db[kind==="rule"?"rules":"profiles"][id];
    html=Quick.star(lookup)+`<button class="back" data-action="back">${icon("back")}Back to unit</button>`+
      (kind==="fielded"?unitSheet(lookup.entry.report,lookup.entry.fid,lookup.entry):
      kind==="unit"?unitSheet(baseline(id),lookup.force||faction):
        `<div class="eyebrow">${esc(lookup.info)}</div><h2>${esc(item.name)}</h2><div class="full-text">${description(item,faction)}</div>
        ${referenceLinks(item,faction)}`);
  } else if (Battle.active()) {
    html=Battle.sheet();
  } else if (preview || u) {
    html=unitSheet(preview?baseline(preview):evaluated.get(u.key),preview?faction:u.faction);
  } else html=`<div class="empty"><h2>Unit details</h2><p>Select a unit in the catalogue or roster to see its profile, equipment and rules.</p></div>`;
  $("#sheet").innerHTML=html;
}
function hideHits(){
  $("#hits").hidden=true;
  $("#look").setAttribute("aria-expanded","false");
  $("#look").removeAttribute("aria-activedescendant");
}
function suggest(){
  const all=Quick.scope()==="all";
  if(!db||all&&!$("#look").value.trim()){hideHits();return;}
  index??=Army.searchIndex(db,faction);
  const query=$("#look").value;
  hits=Quick.filter(index,query);
  const direct=all&&refs.resolve(query,{force:getFaction(faction)?.name,field:"Type"});
  if(direct&&hits[0]?.term!==Army.fold(query)){
    const hit=index.find(h=>h.kind===direct.kind&&h.id===direct.id);
    if(hit)hits=[hit,...hits.filter(h=>h!==hit)];
  }
  // Distinguish exact name collisions without obscuring the search terms.
  const variants=new Set(),seen=new Set();
  for(const h of hits){
    if(seen.has(h.term))variants.add(h.term);
    seen.add(h.term);
  }
  hits=hits.map(h=>{
    if(!variants.has(h.term)||!["rule","profile"].includes(h.kind))return h;
    const item=db[h.kind==="rule"?"rules":"profiles"][h.id];
    const source=item.source?.split(/ · |, p\. /)[0];
    let info=source||h.info;
    if(game==="fifth"&&h.term==="heavy"&&h.kind==="rule")info=source?.endsWith("Rulebook")?"Weapon type":"Vehicle type";
    return {...h,info};
  });
  if(all && Books.available() && query.trim().length>=3){
    const pages=Books.find(query,"",getFaction(faction)?.name,6);
    hits.push(...pages);
  }
  hit=0;
  const empty=query.trim()||all?"No matching references":Quick.scope()==="saved"?"Star a search result or linked rule to keep it here.":"Add a unit to search your army.";
  $("#hits").innerHTML=hits.map((x,i)=>`<button role="option" id="hit${i}" aria-selected="${!i}" data-hit="${i}">${icon(["rule","section","page"].includes(x.kind)?"book":["fielded","unit"].includes(x.kind)?"shield":"scroll")}<span>${esc(x.name)}</span><small>${esc(x.info)}</small></button>`).join("")||`<p>${empty}</p>`;
  $("#hits").hidden=false;$("#hits").scrollTop=0;
  $("#look").setAttribute("aria-expanded","true");
  if(hits.length)$("#look").setAttribute("aria-activedescendant","hit0");
}
function chooseHit(i){
  if(!hits[i])return;
  const chosen=hits[i];
  hideHits();$("#look").blur();
  if(chosen.kind==="fielded"){
    $("#look").value="";
    Quick.selectEntry(chosen.id);return;
  }
  if(chosen.kind==="page"){Books.open(chosen.book,chosen.page,$("#look").value);return;}
  lookup={...chosen};openRules.clear();
  $("#look").value=lookup.name;renderSheet();$("#sheet").scrollTop=0;
}

function dialog(title,body,submit,handler,showCancel=true) {
  modal.innerHTML=`<form><div class="bar"><h2>${esc(title)}</h2>${tools("cancel","close","Close dialog",'type="button"')}</div><div class="modal-body">${body}</div>
    ${submit?`<div class="footer">${showCancel?'<button type="button" data-action="cancel">Cancel</button>':""}<button class="primary" type="submit">${esc(submit)}</button></div>`:""}</form>`;
  modal.querySelector("form").onsubmit=e=>{
    e.preventDefault();
    if(handler)handler(Object.fromEntries(new FormData(e.target)));
  };
  if(!modal.open)modal.showModal();
}
const menuButton=(action,symbol,label,extra="")=>`<button type="button" class="menu-btn" data-action="${action}" ${extra}>${icon(symbol)}${esc(label)}</button>`;
function factionChoices(chosen,side,other) {
  const list=db.factions.filter(f=>f.id!==other);
  const preferred=list.filter(f=>f.side===side && !f.expansion);
  function group(label,items){
    return !items.length?"":`<optgroup label="${esc(label)}">${items.map(f=>`<option value="${f.id}"${attr(f.id===chosen)}>${esc(f.name)}</option>`).join("")}</optgroup>`;
  }
  return group(side,preferred)+group("Other armies",list.filter(f=>f.side!==side&&!f.expansion))+group("Imperial Armour",list.filter(f=>f.expansion));
}
function settings(mode){
  const fresh=mode==="new", ally=mode==="allies", slot=ally?1:0;
  const current=fresh?null:army.forces[slot], side=fresh?sides[game][0]:army.side;
  const other=fresh?null:army.forces[1-slot];
  const armySelect=`<label>${ally?"Allied army":game==="hh"?"Legion or army":"Army"}<select name="force" id="force">${factionChoices(current,side,other)}</select></label>`;
  dialog(fresh?"New roster":ally?"Allied detachment":"Roster settings",`<p class="eyebrow">${games[game]}</p>`+
    (ally?armySelect+(current?menuButton("remove-ally","trash","Remove allied detachment"):""):`
      <label>Roster name<input name="name" maxlength="70" placeholder="Name your army" value="${fresh?"":esc(army.name)}"></label>
      <div class="pair"><label>Allegiance<select name="side" id="side">${sides[game].map(s=>`<option${attr(side===s)}>${s}</option>`).join("")}</select></label>
      <label>Points limit<input type="number" name="limit" min="1" max="999999" required value="${fresh?(game==="hh"?3000:game==="fifth"?1500:2000):army.limit}"></label></div>
      ${armySelect}`)+
    `<p>All armies are available for narrative play. Check alliance and army composition restrictions against your books.</p>`,
    fresh?"Create roster":ally?"Set ally":"Save changes",data=>{
      if(fresh){
        const r=roster(data.name.trim()||getFaction(data.force).name,data.side,data.force,+data.limit);
        store.lists.push(r);modal.close();openRoster(r);return;
      }
      const apply=()=>{
        modal.close();
        change(()=>{
          if(!ally){army.name=data.name.trim()||getFaction(data.force).name;army.side=data.side;army.limit=+data.limit;}
          if(data.force!==current){
            army.units=army.units.filter(u=>u.faction!==current);
            army.forces[slot]=faction=data.force;resetCatalogue();clearSelection();
            preview=getFaction(faction).units[0];setPanel("catalogue");
          }
        });
      };
      if(current!==data.force&&army.units.some(u=>u.faction===current)){
        dialog("Replace detachment?",`<p>Changing to ${esc(getFaction(data.force).name)} will remove the ${esc(getFaction(current).name)} units in this roster. You can undo this change.</p>`,"Replace",apply);
      }else apply();
    });
  if(!ally)$("#side").onchange=e=>{
    $("#force").innerHTML=factionChoices(fresh?null:$("#force").value,e.target.value,other);
  };
}
function library(){
  dialog("My rosters",`<p>Saved automatically in this browser. Export a JSON file to move a roster between devices.</p>`+
  store.lists.map(r=>`<div class="saved"><button type="button" data-action="load" data-key="${r.key}"><strong>${esc(r.name)}</strong>
    <small>${games[r.game]} · ${r.units.length} units</small></button>
    ${r.key===army.key?icon("check"):tools("delete","trash","Delete roster",`type="button" data-key="${r.key}"`)}</div>`).join("")+
    menuButton("import","folder","Import roster JSON")+menuButton("new","plus","New roster"));
}
function exportText(){
  let text=army.name+" · "+games[game]+"\n"+army.side+" · "+[...evaluated.values()].reduce((a,b)=>a+b.cost,0)+" / "+army.limit+" pts\n";
  for(const fid of army.forces) {
    text+="\n"+getFaction(fid).name+"\n";
    for(const u of army.units.filter(u=>u.faction===fid)){
      const r=evaluated.get(u.key);
      text+="\n"+r.root.name+" ["+r.root.role+"] · "+r.cost+" pts\n";
      for(const {n,copies,depth,equipped,path,index,total} of r.chosen.filter(c=>c.depth && c.n.kind!=="group" && c.equipped!==0)){
        const squad=r.squads?.find(s=>s.path===path);
        if(squad)text+="  "+squad.label+(u.squadNames?.[path]?" ["+n.name+"]":"")+" · "+squad.report.cost+" pts\n";
        else text+="  ".repeat(depth)+(equipped??copies)+" × "+n.name+(total>1?" "+(index+1):"")+"\n";
      }
      for(const x of u.extras)text+="  "+x.qty+" × "+x.name+" ("+x.cost+" pts each)\n";
      for(const warning of r.warnings)text+="  ! "+warning+"\n";
    }
  }
  return text;
}
function download(ext,content,name=army.name){
  const url=URL.createObjectURL(new Blob([content],{type:"text/plain;charset=utf-8"}));
  const a=document.createElement("a");
  a.href=url;a.download=name.replace(/[^\w \-]/g,"_")+ext;
  a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
  modal.close();
}
async function importFile(file){
  if(!file)return;
  try{
    if(file.size>4_000_000)throw Error();
    const raw=JSON.parse(await file.text());
    if(raw.format!=="armies/v1" || !Object.hasOwn(games,raw.game))throw Error();
    if(raw.game!==game) await switchGame(raw.game);
    if(game!==raw.game||!sides[game].includes(raw.side)||!Array.isArray(raw.forces)||!raw.forces.length||
      raw.forces.length>2||raw.forces.some(fid=>!getFaction(fid))||new Set(raw.forces).size!==raw.forces.length||raw.units.length>1000)throw Error();
    const copy=roster(String(raw.name).slice(0,70)+" (imported)",raw.side,raw.forces[0],Army.number(raw.limit,1,999999));
    copy.forces=raw.forces;
    if(raw.codex)copy.codex=Codex.preferences(raw.codex);
    for(const item of raw.units) {
      if(!raw.forces.includes(item.faction)||!getFaction(item.faction).units.includes(item.id))throw Error();
      const u=unit(item.faction,item.id);
      if(item.inscriptions)u.inscriptions=Codex.inscriptions(item.inscriptions);
      if(item.loadoutVersion===2||item.loadoutVersion===3)u.loadoutVersion=item.loadoutVersion;
      else delete u.loadoutVersion;
      for(const [path,q] of Object.entries(item.choices)){
        if(!Number.isInteger(q)||!Army.validPath(db,u,path))throw Error();
        u.choices[path]=q;
      }
      if(item.squadNames){
        u.squadNames={};
        for(const [path,label] of Object.entries(item.squadNames)){
          if(!Army.validPath(db,u,path,true)||typeof label!=="string")throw Error();
          u.squadNames[path]=label.replace(/\s+/g," ").trim().slice(0,40);
        }
      }
      u.extras=item.extras.map(e=>({name:String(e.name).slice(0,100),qty:Army.number(e.qty,1,999),cost:Army.number(e.cost,-99999,99999)}));
      copy.units.push(u);
    }
    store.lists.push(copy);modal.close();openRoster(copy);
  }catch{modal.close();notice("Cannot import this file. Check the roster format and catalogue version.");}
  finally{$("#import").value="";}
}
function selectUnit(u,editing) {
  clearSelection();active=u.key;
  if(editing) {
    editor=u.key;
    const r=evaluated?.get(u.key)||Army.evaluate(db,u);
    for(const c of r.chosen)if(c.n.kind==="group" && c.n.children?.some(id=>db.nodes[id].kind==="model"))
      expanded.add(c.path);
  }
  setPanel("roster");$("#sheet").scrollTop=0;
}
function editQty(el,delta) {
  const path=el.closest("[data-path]").dataset.path;
  const u=getUnit(editor), p=path.slice(0,path.lastIndexOf("/"));
  const n=db.nodes[Army.nodeId(p)||u.id];
  const option=Army.options(db,n,p,u.choices).find(c=>c.path===path);
  const qty=option.qty;
  const value=delta==="toggle"?Number(!qty):delta?qty+delta:el.value;
  lookup=null;
  const platoon=evaluated.get(u.key).squads;
  change(()=>{
    Army.setQty(db,u,path,value);
    const count=u.choices[path]??qty;
    const added=Army.instancePath(path,count-1);
    if(count>qty && option.n.children?.length && (platoon || Army.separate(db,db.nodes[u.id],option)))
      expanded.add(Army.separate(db,db.nodes[u.id],option)?added:path);
    if(platoon){
      const top="/"+path.split("/")[1];
      const next=path===top?(count>qty?added:""):top;
      if(squadPath!==next){openRules.clear();$("#sheet").scrollTop=0;}
      squadPath=next;
    }
  });
}
function handle(action,b) {
  const u=getUnit(b.closest("[data-key]")?.dataset.key || active);
  switch(action) {
    case "cancel":modal.close();break;
    case "campaign":modal.close();Campaign.open();break;
    case "return-lobby":modal.close();Campaign.returnLobby();break;
    case "checks":showChecks();break;
    case "issue":goToCheck(checks.issues[+b.dataset.index]);break;
    case "slot":goToCheck(checks.slots[+b.dataset.index]);break;
    case "squad-menu":case "rename-squad":case "copy-squad":case "remove-squad":{
      const path=b.dataset.squad;
      const s=evaluated.get(u.key).squads.find(x=>x.path===path);
      const n=s.report.root;
      if(action==="squad-menu"){
        const data=`data-squad="${esc(path)}"`;
        dialog(s.label,menuButton("rename-squad","edit","Rename squad",data)+
          (s.total<Army.high(n)?menuButton("copy-squad","copy","Duplicate squad",data):"")+
          (s.total>Army.low(n)?menuButton("remove-squad","trash","Remove squad",data):""));
      }else if(action==="rename-squad"){
        dialog("Rename squad",`<label>Squad name<input name="label" maxlength="40" placeholder="${esc(n.name)}" value="${esc(u.squadNames?.[path]||"")}"></label>
          <p>Leave blank to restore the default name.</p>`,"Save name",data=>{
            modal.close();change(()=>{
              u.squadNames??={};
              if(data.label.trim())u.squadNames[path]=data.label.trim();
              else delete u.squadNames[path];
              squadPath=path;lookup=null;
            });
          });
          $('#modal input').focus();
      }else{
        modal.close();change(()=>{
          squadPath=Army.editSquad(db,u,s,action==="copy-squad")||"";
          lookup=null;openRules.clear();
          if(squadPath)expanded.add(squadPath);
        });
        if(squadPath)$$("[data-squad-row]").find(x=>x.dataset.squadRow===squadPath)?.scrollIntoView({block:"start"});
      }
      break;
    }
    case "new":case "settings":case "allies":settings(action);break;
    case "remove-ally":
      dialog("Remove ally?","<p>The allied detachment and its units will leave this roster.</p>","Remove",()=>{
        modal.close();change(()=>{
          army.forces.pop();faction=army.forces[0];army.units=army.units.filter(x=>x.faction===faction);clearSelection();resetCatalogue();
        });
      });break;
    case "library":library();break;
    case "load":modal.close();switchGame(store.lists.find(r=>r.key===b.dataset.key).game,b.dataset.key);break;
    case "delete":{
      const r=store.lists.find(x=>x.key===b.dataset.key);
      dialog("Delete roster?",`<p>Permanently remove ${esc(r.name)} and any saved battle for it from this browser?</p>`,"Delete",()=>{
        Battle.forget(r.key);
        store.lists=store.lists.filter(x=>x!==r);
        if(store.current[r.game]===r.key)delete store.current[r.game];
        save();library();
      });break;
    }
    case "more":dialog("Army roster",menuButton("campaign",game==="tow"?"castle":"orbit","Campaign mode")+menuButton("settings","edit","Roster settings")+menuButton("copy-list","copy","Duplicate roster")+menuButton("clear","trash","Clear units")+menuButton("about","info","Catalogue information"));break;
    case "about":dialog("Catalogue information",`<p>${games[game]} · ${db.factions.length} armies</p><p>Imported from ${game==="fifth"?"Pres323 / WH40K5E-ImperialGuard":game==="hh"?"ColeyD123 / horus-heresy-2nd-edition":"davyalders / Warhammer-The-Old-World"} · ${esc(db.revision.slice(0,8))}</p><p>Points include default selections. Check conditional upgrades, detachment limits, allegiance and allies against your books. Use a custom item to adjust a cost.</p><p>Unofficial fan tool. No affiliation with Games Workshop.</p>`);break;
    case "copy-list":{
      const copy=structuredClone(army);copy.key=uid();copy.name+=" (copy)";store.lists.push(copy);
      modal.close();openRoster(copy);break;
    }
    case "clear":dialog("Clear units?","<p>Remove all units from this roster? You can undo this change.</p>","Clear units",()=>{
      modal.close();change(()=>{clearSelection();army.units=[];setPanel("catalogue");});
    });break;
    case "export":dialog("Export roster",menuButton("codex","book","Personalised codex",attr(!army.units.length,"disabled"))+
      (!army.units.length?"<p>Add a unit to create your codex.</p>":"")+
      menuButton("json","share","Save roster JSON")+menuButton("text","scroll","Save plain text")+menuButton("print","print","Print simple roster"));break;
    case "codex":modal.close();Codex.open();break;
    case "json":download(".army.json",JSON.stringify({format:"armies/v1",...army},null,2));break;
    case "text":download(".txt",exportText());break;
    case "print":modal.close();$("#print").textContent=exportText();window.print();break;
    case "import":$("#import").click();break;
    case "undo":restore(undo,redo);break;
    case "redo":restore(redo,undo);break;
    case "filter":showFilter();break;
    case "clear-filter":filter="";$("#query").value="";$("#role-filter").innerHTML="";closed.clear();renderCatalogue();break;
    case "add":{
      const x=unit(faction,b.dataset.id);
      const root=db.nodes[x.id];
      change(()=>{army.units.push(x);selectUnit(x,true);Quick.revealOption(root);});
      const target=Quick.optionTarget(root);
      (target||$("#army .selected")).scrollIntoView({block:target?"center":"start"});
      if(target)notice("Added "+root.name+" with its starting equipment. Review the highlighted choice.");
      break;
    }
    case "select":case "edit":
      selectUnit(u,editor!==u.key);
      render();break;
    case "inspect":lookup=null;renderSheet();$("#sheet").scrollTop=0;setPanel("reference");break;
    case "squad":case "platoon":{
      const next=b.dataset.squad||"";
      if(lookup && b.closest("#sheet"))lookup.squadPath=next;
      else {lookup=null;squadPath=next;}
      openRules.clear();renderSheet();$("#sheet").scrollTop=0;setPanel("reference");break;
    }
    case "unit-menu":
      active=u.key;preview=lookup=null;editor=null;squadPath="";render();
      dialog(db.nodes[u.id].name,menuButton("edit-from-menu","edit","Edit models and equipment")+menuButton("see-unit","eye","View unit details")+menuButton("duplicate","copy","Duplicate unit")+menuButton("remove","trash","Remove unit"));break;
    case "edit-from-menu":modal.close();selectUnit(u,true);render();break;
    case "see-unit":modal.close();setPanel("reference");break;
    case "duplicate":{
      const copy=structuredClone(u);copy.key=uid();modal.close();
      change(()=>{army.units.splice(army.units.indexOf(u)+1,0,copy);selectUnit(copy,false);});
      $("#army .selected").scrollIntoView({block:"nearest"});break;
    }
    case "remove":modal.close();change(()=>{army.units=army.units.filter(x=>x!==u);clearSelection();active=army.units[0]?.key;});break;
    case "extra":dialog("Custom item",`<label>Item or adjustment<input required name="name" maxlength="100"></label>
      <div class="pair"><label>Quantity<input type="number" name="qty" value="1" min="1" max="999" required></label>
      <label>Points each<input type="number" name="cost" min="-99999" max="99999" value="0" required></label></div>`,"Add item",e=>{
        modal.close();change(()=>u.extras.push({name:e.name.trim(),cost:+e.cost,qty:+e.qty}));
      });break;
    case "remove-extra":change(()=>u.extras.splice(+b.dataset.index,1));break;
    case "expand":{
      const path=b.closest("[data-path]").dataset.path;
      if(expanded.has(path))expanded.delete(path);else expanded.add(path);
      if(expanded.has(path)&&evaluated.get(u.key).squads?.some(s=>s.path===path)){
        squadPath=path;lookup=null;openRules.clear();renderSheet();$("#sheet").scrollTop=0;
      }
      renderArmy();break;
    }
    case "toggle":case "minus":case "plus":editQty(b,action==="toggle"?action:action==="minus"?-1:1);break;
    case "books":Books.open();break;
    case "gear":$("#gear-title")?.scrollIntoView({block:"start"});break;
    case "previous-rule":
      if(trail.length>1){trail.pop();renderDefinition();}
      if(trail.length===1)$('#definition [data-action="close-rule"]').focus({preventScroll:true});
      break;
    case "close-rule":definition.close();break;
    case "back":lookup=null;$("#look").value="";renderSheet();$("#sheet").scrollTop=0;break;
  }
}

document.addEventListener("click",e=>{
  if(Codex.active()||Campaign.active()||e.target.closest("#cp-dialog,#campaign"))return;
  if(!e.target.closest("#lookup"))hideHits();
  const b=e.target.closest("button");if(!b)return;
  const d=b.dataset;
  if(d.favourite){Quick.toggle(b);return;}
  if(d.scope){
    Quick.setScope(d.scope);hideHits();$("#look").focus();return;
  }
  if(d.battle){Battle.handle(d.battle,b);return;}
  if(Battle.active() && (d.game||d.force||d.preview||d.role||d.action&&!["cancel","gear","books","back","platoon","squad","previous-rule","close-rule"].includes(d.action)))return;
  if(d.game){if(d.game!==game||document.body.classList.contains("loading"))switchGame(d.game);return;}
  if(!army||document.body.classList.contains("loading"))return;
  if(d.ref!==undefined){showDefinition(b);return;}
  if(d.book){Books.open(d.book,Number(d.page),d.query,d.pin);return;}
  if(d.find){
    const term=Army.fold(d.find);
    const section=db.sections?.find(s=>Army.fold(s.name)===term);
    const match=section||Books.find(d.find,"",getFaction(d.fid)?.name,1)[0];
    Books.open(match?.book||"",match?.page||0,d.find,d.pin);
    return;
  }
  if(d.panel)setPanel(d.panel);
  if(d.action)handle(d.action,b);
  if(d.force){
    faction=d.force;resetCatalogue();setPanel("catalogue");
    if(preview){preview=getFaction(faction).units[0];lookup=null;}
    render();
  }
  if(d.role){
    if(closed.has(d.role))closed.delete(d.role);else closed.add(d.role);
    renderCatalogue();
  }
  if(d.preview){
    clearSelection();preview=d.preview;setPanel("reference");render();$("#sheet").scrollTop=0;
  }
  if(d.hit!==undefined)chooseHit(+d.hit);
});
$("#query").oninput=()=>{closed.clear();renderCatalogue();$("#units").scrollTop=0;};
$("#look").oninput=suggest;
$("#look").onfocus=suggest;
$("#look").onkeydown=e=>{
  if($("#hits").hidden)return;
  if(e.key==="Escape"){e.preventDefault();hideHits();return;}
  if(!hits.length)return;
  if(e.key==="Enter"){e.preventDefault();chooseHit(hit);}
  if(["ArrowDown","ArrowUp"].includes(e.key)){
    e.preventDefault();
    $("#hit"+hit).setAttribute("aria-selected","false");
    hit=(hit+(e.key==="ArrowDown"?1:-1)+hits.length)%hits.length;
    $("#hit"+hit).setAttribute("aria-selected","true");
    $("#hit"+hit).scrollIntoView({block:"nearest"});
    $("#look").setAttribute("aria-activedescendant","hit"+hit);
  }
};
$("#import").onchange=e=>importFile(e.target.files[0]);
$("#sheet").addEventListener("toggle",e=>{
  if(!e.target.isConnected)return;
  const key=e.target.dataset.rule;
  if(e.target.open)openRules.add(key);else openRules.delete(key);
},true);
document.addEventListener("change",e=>{
  if(e.target.matches("[data-qty]"))editQty(e.target,0);
  if(e.target.id==="role"){filter=e.target.value;renderCatalogue();$("#units").scrollTop=0;}
});
document.addEventListener("keydown",e=>{
  if(Codex.active()||Campaign.active())return;
  if(modal.open||definition.open||$("#reader").open||!army||e.target.matches("input,select,textarea"))return;
  if(e.key==="/"){e.preventDefault();setPanel("reference");$("#look").focus();$("#look").select();}
  if((e.ctrlKey||e.metaKey)&&["z","y"].includes(e.key.toLowerCase())){
    if(Battle.active()){e.preventDefault();Battle.handle(e.key==="y"||e.shiftKey?"redo":"undo");return;}
    e.preventDefault();if(e.key==="y"||e.shiftKey)restore(redo,undo);else restore(undo,redo);
  }
});
const campaignGame=new URLSearchParams(location.search).get("campaign");
const launchCampaign=Object.hasOwn(games,campaignGame);
switchGame(launchCampaign?campaignGame:Object.hasOwn(games,store.game)?store.game:"hh",null,launchCampaign).then(()=>{
  if(!army)return;
  if(!launchCampaign){Campaign.reopen();return;}
  const scenario=new URLSearchParams(location.search).get("scenario");
  const opening=scenario==="vesper"||game==="tow"&&scenario==="greyford";
  try{
    const url=new URL(location.href);url.searchParams.delete("campaign");
    if(opening)url.searchParams.delete("scenario");
    history.replaceState(null,"",url);
  }catch{}
  Campaign.open(opening);
});
