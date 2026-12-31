"use strict";

// Keep bookmarks per game, outside saved armies. Only identities are stored.
// Searches in Battle Mode always use the force that entered the battle.
const Quick=(()=>{
  let scope="all",rosterIndex,bookmarks;
  const options=new WeakMap(),matches=new Map();
  // A character or weapon can be nested several choices deep. Keep the
  // shortest path to it, without buying optional upgrades for the player.
  function optionIndex(root){
    if(options.has(root))return options.get(root);
    const list=[],seen=new Set(),queue=[{n:root,path:""}];
    for(const {n,path} of queue){
      for(const id of n.children||[]){
        if(seen.has(id))continue;
        seen.add(id);
        const child=db.nodes[id],next=path+"/"+id;
        if(child.kind!=="group")list.push({name:child.name,term:Army.fold(child.name),path:next});
        if(child.children?.length)queue.push({n:child,path:next});
      }
    }
    options.set(root,list);
    return list;
  }
  function matchOption(root,term){
    matches.delete(root);
    if(term.length<3)return false;
    const entries=optionIndex(root);
    const found=entries.find(e=>e.term===term)||entries.find(e=>e.term.includes(term));
    if(found)matches.set(root,found);
    return !!found;
  }
  function revealOption(root){
    const path=matches.get(root)?.path;
    if(!path)return;
    const parts=path.split("/").slice(1,-1);
    let ancestor="";
    for(const id of parts){ancestor+="/"+id;expanded.add(ancestor);}
  }
  function optionTarget(root){
    const match=matches.get(root);
    if(!match)return;
    const nodes=Array.from(document.querySelectorAll("#army .selected [data-path]"));
    let path=match.path;
    while(path){
      const row=nodes.find(n=>n.dataset.path===path);
      if(row){
        const target=row.querySelector(".opt-row")||row;
        target.classList.add("option-match");
        return target;
      }
      path=path.slice(0,path.lastIndexOf("/"));
    }
  }
  const identity=entry=>JSON.stringify([entry.kind,String(entry.id),entry.name]);
  const key=()=>"armies-of-heresy.favourites.v1."+game;
  const isReference=e=>e&&["rule","profile","unit"].includes(e.kind);
  function favourites(){
    if(!bookmarks){
      try{bookmarks=new Set(JSON.parse(localStorage.getItem(key())));}
      catch{bookmarks=new Set();}
    }
    return bookmarks;
  }
  function star(entry){
    if(!isReference(entry))return "";
    const id=identity(entry),selected=favourites().has(id);
    const label=selected?"Remove from favourites":"Add to favourites";
    return `<button class="favourite" data-favourite="${esc(id)}" aria-pressed="${selected}" title="${label}" aria-label="${label}">${icon("star")}</button>`;
  }
  function toggle(button){
    const saved=favourites(),id=button.dataset.favourite;
    if(saved.has(id))saved.delete(id);else saved.add(id);
    try{localStorage.setItem(key(),JSON.stringify([...saved]));}
    catch{notice("Favourites are available for this session only.");}
    const on=saved.has(id),label=on?"Remove from favourites":"Add to favourites";
    for(const b of document.querySelectorAll("[data-favourite]"))if(b.dataset.favourite===id){
      b.setAttribute("aria-pressed",String(on));b.setAttribute("aria-label",label);b.title=label;
    }
  }
  function invalidate(){rosterIndex=null;}
  function reset(){
    invalidate();bookmarks=null;matches.clear();setScope("all");
  }
  function setScope(name){
    scope=scope===name?"all":name;
    for(const b of document.querySelectorAll("[data-scope]"))b.setAttribute("aria-pressed",String(b.dataset.scope===scope));
    $("#look").placeholder=scope==="roster"?"Search this army…":scope==="saved"?"Find a favourite…":
      Books.available()?"Search rules, units, book pages…":"Search rules, units, equipment…";
    $("#look").value="";
    $("#look").setAttribute("aria-label",scope==="roster"?"Search this army":scope==="saved"?"Find a favourite":"Search all references");
  }
  function armyEntries(){
    const list=Battle.deployed()||BattleUnits.build(db,army);
    const registry=CodexRules.build(db,list,refs);
    const result=[],wanted=new Set(),seen=new Set();
    // Match exact definitions and equipment. The catalogue can contain
    // several factions with different rules under the same heading.
    const signature=item=>JSON.stringify([item.name,item.source,item.type,item.stats||item.text]);
    for(const item of registry.items.values())wanted.add(signature(item));
    for(const u of list){
      const r=u.report;
      for(const p of r.profiles)wanted.add(signature(p));
      const details=[r.root.name,u.group,...r.profiles.map(p=>p.name),...r.rules.map(x=>x.name)];
      result.push({kind:"fielded",id:u.id,force:u.fid,name:u.label,term:Army.fold(u.label),
        detail:Army.fold(details.join(" ")),info:fmt(r.cost)+" pts · "+getFaction(u.fid).name});
    }
    for(const e of refs.entries){
      if(!isReference(e))continue;
      const id=signature(e.item);
      if(!wanted.has(id)||seen.has(id))continue;
      seen.add(id);
      const item=e.item;
      result.push({kind:e.kind,id:e.id,name:item.name,term:Army.fold(item.name),
        detail:Army.fold(item.stats?Object.values(item.stats).join(" "):item.text),
        info:item.type|| (item.order?"Order":"Rule")});
    }
    return result;
  }
  function filter(all,query){
    if(scope==="all")return Army.search(all,query);
    let list;
    if(scope==="roster"){
      rosterIndex??=armyEntries();
      list=rosterIndex;
    }else{
      list=all.filter(e=>isReference(e)&&favourites().has(identity(e)));
    }
    return query.trim()?Army.search(list,query):list;
  }
  function selectEntry(id){
    if(Battle.active()){Battle.inspect(id);return;}
    const entries=BattleUnits.build(db,army);
    const entry=entries.find(u=>u.id===id);
    if(!entry)return;
    const unit=getUnit(entry.key);
    selectUnit(unit,false);
    const squad=evaluated.get(unit.key).squads?.find(s=>s.path===entry.slot);
    if(squad)squadPath=squad.path;
    renderArmy();
    $("#army .selected")?.scrollIntoView({block:"nearest"});
    // A transport or a single tank may be only part of the purchase.
    if(entries.some(other=>other.key===entry.key&&other.id!==id&&(!squad||other.attachedTo===id)) ||
        (entry.slot&&!squad))lookup={kind:"fielded",id,entry};
    renderSheet();setPanel("reference");
    $("#sheet").scrollTop=0;
  }
  return {star,toggle,reset,invalidate,setScope,filter,selectEntry,scope:()=>scope,
    matches,matchOption,revealOption,optionTarget};
})();
