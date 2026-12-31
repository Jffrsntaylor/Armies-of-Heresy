"use strict";

// Choices are keyed by the entire path. The same weapon may appear in several
// different groups on a model, or on different models in the same unit.
const Army = (() => {
  const low = n => n.min ?? 0;
  const high = n => n.max ?? 1;
  const number = (n,min,max) => Math.max(min, Math.min(max, Math.trunc(Number(n) || 0)));
  const fold = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f’']/g, "").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();

  const platoon=(db,root)=>db.edition==="fifth" && root.role && / Platoon$/.test(root.name);
  const guard=(db,root)=>db.edition==="fifth" && /^C:IG\b/.test(root.source);
  const weaponGroup=p=>/^(Heavy weapons \(one per team\)|Three Guardsmen must take one of)$/.test(p.name) && low(p)===3;
  const nodeId=path=>path.split("/").pop().split("~")[0];
  const instancePath=(path,index)=>index?path+"~"+index:path;
  function separateV2(db,root,c) {
    return high(c.n)>1 && ((platoon(db,root) && c.path.lastIndexOf("/")===0) ||
      (guard(db,root) && c.n.kind==="model" && c.n.children?.length &&
        (/ with (special|heavy) weapon$/.test(c.n.name) || c.n.profiles?.some(i=>/Vehicle$/.test(db.profiles[i].type)))));
  }
  function separate(db,root,c) {
    if(separateV2(db,root,c))return true;
    const n=c.n;
    if(n.kind!=="model" || high(n)<2 || high(n)>8 || !n.children?.length || guard(db,root))return false;
    // Only open a row per model for small, individually equipped selections.
    // Army-wide and squadron-wide purchases remain on their original parent.
    const children=n.children.map(i=>db.nodes[i]);
    if(!children.some(x=>x.kind==="group"?x.children?.length>1 || !low(x):high(x)>low(x)) ||
       children.some(x=>/entire unit|whole squad|all models|must all/i.test(x.name)))return false;
    if(n.profiles?.some(i=>db.profiles[i].type==="Model"))return n.name==="Gyrocopter";
    return n.profiles?.some(i=>{
      const p=db.profiles[i];
      return /Vehicle$|^Knights and Titans$/.test(p.type) ||
        /^(Dreadnought|Automata|Armiger)\b/.test(p.stats["Unit Type"]);
    }) || /\b(gunners?|specialists?|speeders?|sentinels?|apothecary|techmarine|medicae|attack bike|long fang|thanatar|shas'ui)\b|(?:with |w\/\s*)(?:heavy|special)\b/i.test(n.name);
  }
  function instances(c){
    return Array.from({length:c.qty},(_,index)=>({...c,path:instancePath(c.path,index),index,total:c.qty,qty:1}));
  }
  function options(db, parent, path, choices, legacy=false) {
    const triple=db.edition==="fifth" && weaponGroup(parent) && !legacy;
    const ranks=db.edition==="fifth" && /^(Veterans|Guardsmen)$/.test(parent.name);
    const list = (parent.children || []).map(id => {
      const n = triple ? {...db.nodes[id],max:3} : db.nodes[id];
      const weight=ranks && /^(Veteran|Heavy) Weapons Team$/.test(n.name)?2:1;
      const regular=ranks && /^(Veteran|Guardsman)$/.test(n.name);
      return {id,n,weight,regular,path:path+"/"+id,qty:n.kind==="group"?1:(n.default??low(n))};
    });
    if (parent.kind === "group") {
      if(!legacy && db.edition==="fifth" && parent.name==="Leman Russ tanks"){
        const tank=list.find(c=>c.n.name==="Leman Russ Battle Tank");
        if(tank)tank.qty=1;
      }
      let need = low(parent) - list.reduce((s,c)=>s+(c.n.kind==="group"?0:c.qty*c.weight),0);
      for (const c of list) {
        if (need <= 0) break;
        if (c.n.kind === "group") continue;
        const extra = Math.min(Math.floor(need/c.weight), Math.max(0,high(c.n)-c.qty));
        c.qty += extra;
        need -= extra*c.weight;
      }
    }
    for (const c of list) {
      if (c.n.kind !== "group" && Object.hasOwn(choices,c.path))
        c.qty = number(choices[c.path],low(c.n),high(c.n));
    }
    return list;
  }

  function countOptions(db,list,choices,depth=0) {
    if(depth>20)return 0;
    return list.reduce((sum,c)=>sum+(c.n.kind==="group"
      ?countOptions(db,options(db,c.n,c.path,choices),choices,depth+1)
      :c.qty*c.weight),0);
  }

  // Older rosters stored one set of choices for every copy. Materialise the
  // old defaults first, then fan out the selected subtrees exactly once.
  function upgradeGuard(db,unit){
    const root=db.nodes[unit.id];
    if(db.edition!=="fifth" || unit.loadoutVersion>=2 || !(platoon(db,root)||guard(db,root)||
        root.children?.some(i=>weaponGroup(db.nodes[i])||db.nodes[i].name==="Leman Russ tanks")))return;
    const original=unit.choices||{};
    unit.choices={...original};
    function visit(parent,path,dest,depth){
      if(!parent.children||depth>24)return;
      const pin=weaponGroup(parent)||parent.name==="Leman Russ tanks";
      for(const c of options(db,parent,path,original,true)){
        const to=dest+"/"+c.id;
        if(pin || Object.hasOwn(original,c.path))unit.choices[to]=c.qty;
        if(!c.qty)continue;
        const count=separateV2(db,root,c)?c.qty:1;
        for(let i=0;i<count;i++)visit(c.n,c.path,instancePath(to,i),depth+1);
      }
    }
    visit(root,"","",0);
    unit.loadoutVersion=2;
  }

  function upgrade(db,unit){
    if(unit.loadoutVersion>=3)return;
    upgradeGuard(db,unit);
    const root=db.nodes[unit.id];
    unit.choices={...unit.choices};
    // Version 2 already assigned individual paths to Guard squads, their
    // gunners and tanks. Never copy the first loadout over those paths.
    function visit(parent,path,depth){
      if(!parent.children || depth>24)return;
      for(const c of options(db,parent,path,unit.choices)){
        if(!c.qty || !c.n.children?.length)continue;
        const parts=separate(db,root,c)?instances(c):[c];
        if(parts.length>1 && !separateV2(db,root,c)){
          const shared=Object.entries(unit.choices).filter(([k])=>k.startsWith(c.path+"/"));
          for(const {path:to} of parts.slice(1)){
            if(Object.keys(unit.choices).some(k=>k.startsWith(to+"/")))continue;
            for(const [k,v] of shared)unit.choices[to+k.slice(c.path.length)]=v;
          }
        }
        for(const part of parts)visit(c.n,part.path,depth+1);
      }
    }
    if(!guard(db,root) && Object.keys(unit.choices).length)visit(root,"",0);
    unit.loadoutVersion=3;
  }

  function validPath(db,unit,path,label=false){
    if(!path.startsWith("/"))return false;
    const root=db.nodes[unit.id], parts=path.slice(1).split("/");
    let n=root,p="";
    for(const [i,part] of parts.entries()){
      const id=nodeId(part);
      if(!n.children?.includes(id))return false;
      n=db.nodes[id];
      const indexed=part!==id;
      if(indexed && (!/^~[1-9]\d*$/.test(part.slice(id.length)) || +part.split("~")[1]>=high(n) ||
         !separate(db,root,{n,path:p+"/"+id}) || (i===parts.length-1&&!label)))return false;
      p+="/"+part;
    }
    return !label || (parts.length===1 && platoon(db,root));
  }

  // Match a complete path component so changing squad 1 never touches 10.
  function replaceInstance(unit,to,from){
    for(const map of [unit.choices,unit.squadNames,unit.inscriptions]){
      if(!map)continue;
      const within=(key,path)=>key.startsWith(path+"/") || (map!==unit.choices&&key===path);
      for(const key of Object.keys(map))if(within(key,to))delete map[key];
      if(from)for(const key of Object.keys(map))if(within(key,from))map[to+key.slice(from.length)]=structuredClone(map[key]);
    }
  }
  function editSquad(db,unit,part,duplicate){
    const path="/"+nodeId(part.path),n=db.nodes[nodeId(path)];
    if(duplicate){
      if(part.total>=high(n))return;
      const to=instancePath(path,part.total);
      replaceInstance(unit,to,part.path);
      if(unit.squadNames?.[to])unit.squadNames[to]=(unit.squadNames[to].slice(0,33)+" (copy)");
      unit.choices[path]=part.total+1;
      return to;
    }
    if(part.total<=low(n))return;
    for(let i=part.index;i<part.total-1;i++)replaceInstance(unit,instancePath(path,i),instancePath(path,i+1));
    setQty(db,unit,path,part.total-1);
    return "";
  }

  function price(n,chosen) {
    return n.without && !chosen.some(c=>c.n.name===n.without[0]) ? n.without[1] : n.cost || 0;
  }

  // The catalogue charges these upgrades once for the entire squad. Show
  // the resulting equipment and saves without multiplying the purchase.
  function guardEquipment(root,chosen,profiles,models){
    const has=name=>chosen.some(c=>c.n.name===name);
    const distribute=(name,count=models)=>{
      const profile=[...profiles.values()].find(p=>p.name===name);
      if(profile)profile.count=count;
    };
    if(has("Krak Grenades (whole squad)"))distribute("Krak Grenades");
    if(has("Camo Netting (whole squadron)"))distribute("Camo Netting");
    if(has("Smoke Launchers (whole squadron)"))distribute("Smoke Launchers");
    const company=root.name==="Company Command Squad";
    const veteran=root.name==="Veteran Squad";
    const purchased=name=>chosen.some(c=>c.n.name===name&&c.n.cost);
    if(company&&purchased("Krak Grenades"))distribute("Krak Grenades");
    if(company&&purchased("Camo Cloaks") || veteran&&has("Forward Sentries"))distribute("Camo Cloak");
    if(veteran&&has("Demolitions"))distribute("Melta Bomb");
    if(company&&purchased("Carapace Armour") || veteran&&has("Grenadiers")){
      for(const [key,p] of profiles){
        if(p.name==="Flak Armour")profiles.delete(key);
        if(p.type==="Unit"&&p.stats.Sv==="5+")p.stats.Sv="4+";
      }
      for(const c of chosen)if(c.n.name==="Flak Armour")c.equipped=0;
      distribute("Carapace Armour");
    }
  }

  // Some 5e catalogues put specialist swaps alongside the entire squad.
  // Keep the purchase paths intact while removing the traded-in equipment
  // from the reference sheet and the plain text roster.
  function exchanges(root,chosen,profiles,models,warnings) {
    const remove=(name,amount)=>{
      if(!amount)return;
      const items=chosen.filter(c=>c.n.kind==="item"&&c.n.name===name&&!c.n.cost);
      const p=[...profiles.values()].find(p=>p.name===name);
      if(!p)return;
      if(p.count<amount)warnings.add("Too many replacements for "+name+".");
      p.count=Math.max(0,p.count-amount);
      for(const item of items) {
        const have=item.equipped??item.copies;
        item.equipped=Math.max(0,have-amount);
        amount-=have-item.equipped;
        if(!amount)break;
      }
    };
    let heavy=0;
    for(const group of chosen.filter(c=>c.n.kind==="group"&&low(c.n)===0)){
      const label=group.n.name;
      const picks=chosen.filter(c=>c.depth===group.depth+1&&c.path.startsWith(group.path+"/")&&c.n.kind!=="group");
      const count=picks.reduce((s,c)=>s+c.copies,0);
      if(!count)continue;
      if(/\(ten models[;)]/i.test(label)&&models<10)warnings.add("This weapon requires ten squad members.");
      if(/replaces? (a )?boltguns?\)/i.test(label))remove("Boltgun",count);
      if(/replaces? (a )?bolt pistols?\)/i.test(label))remove("Bolt Pistol",count);
      if(/replaces? heavy bolters?\)/i.test(label))remove("Heavy Bolter",count);
      if(/replace power fists\)/i.test(label))remove("Power Fist",count);
      if(/replace lightning claws\)/i.test(label))remove("Lightning Claws (pair)",count);
      if(root.name==="Terminator Squad"&&/^(second )?heavy weapon/i.test(label)){
        remove("Storm Bolter",picks.filter(c=>c.n.name!=="Cyclone Missile Launcher").reduce((s,c)=>s+c.copies,0));
      }
      if(root.name==="Chaos Terminators"){
        if(/twin-linked bolter/i.test(label))remove("Twin-linked Bolter",count);
        if(label==="Replace power weapons")remove("Power Weapon",count);
        if(/^Heavy weapon/.test(label))heavy+=count;
        for(const c of picks)if(/replace both weapons/i.test(c.n.name))remove("Power Weapon",c.copies);
      }
    }
    if(root.name==="Special Weapons Squad"){
      const swaps=chosen.filter(c=>c.depth===2 && c.n.kind==="item" && c.n.name!=="Demolition Charge" &&
        chosen.some(g=>weaponGroup(g.n)&&c.path.startsWith(g.path+"/")));
      remove("Lasgun",swaps.reduce((s,c)=>s+c.copies,0));
    }
    if(root.name==="Chaos Terminators"){
      if(models<3||models>10)warnings.add("Choose 3–10 Terminators, including champions.");
      if(heavy>1&&models<10)warnings.add("Two heavy weapons require ten Terminators.");
    }
    if(root.name==="Tactical Squad"&&root.source==="Blood Angels"&&models<10&&
       chosen.some(c=>/^Marine (Heavy )?Gunner$/.test(c.n.name)))warnings.add("Special and heavy weapons require ten squad members.");
    for(const [id,p] of profiles)if(p.count===0)profiles.delete(id);
  }

  function evaluate(db, unit, side, squad=null) {
    const chosen = [], profiles = new Map(), rules = new Map(), warnings = new Set();
    const localProfiles=new Map(), sharedIds=new Set();
    let base = 0, perModel = 0, models = 0;
    const choices = unit.choices || {};
    const root = squad ? squad.n : db.nodes[unit.id];
    function walk(c, copies, depth, ancestors, inModel, local=null) {
      if (!c.qty || depth > 28 || ancestors.has(c.id)) return;
      const {id,n,path,qty} = c;
      copies *= qty;
      if (n.kind === "model" && !inModel) models += copies;
      if (n.side && side && n.side !== side) warnings.add(n.name + " requires " + n.side + " allegiance.");
      const selected={...c,copies,depth};
      chosen.push(selected);
      if(c.total>1 && n.kind==="model" && db.edition!=="fifth")
        local={ids:new Set(),model:selected};
      const ids=local?.ids||sharedIds;
      ids.add(id);
      if(n.target)ids.add(n.target);
      const pask=guard(db,root) && n.children?.some(i=>db.nodes[i].name==="Knight Commander Pask" && choices[path+"/"+i]>0);
      for (const ref of n.profiles || []) {
        let p = db.profiles[ref];
        if(pask&&p.type==="Vehicle")p={...p,name:p.name+" · Pask",stats:{...p.stats,BS:"4"}};
        if(n.name==="Two hot-shot laspistols (twin-linked)"&&p.name==="Hot-shot Laspistol")
          p={...p,name:n.name,stats:{...p.stats,Type:"Pistol, Twin-linked"}};
        const isolated=local && p.changes?.length;
        const key = p.name + p.type + JSON.stringify(p.stats)+(isolated?local.model.path:"");
        if (!profiles.has(key)) profiles.set(key,{...p,stats:{...p.stats},count:0});
        if(isolated)localProfiles.set(profiles.get(key),local);
        profiles.get(key).count += copies;
      }
      for (const ref of n.rules || []) {
        const rule = db.rules[ref];
        rules.set(rule.name + rule.text,rule);
      }
      if (!n.children?.length) return;
      const list = options(db,n,path,choices);
      if (n.kind === "group") {
        const sum = countOptions(db,list,choices);
        if (sum < low(n) || sum > high(n))
          warnings.add(n.name + " · choose " + low(n) + (high(n) === low(n) ? "" : "–" + high(n)) + " (" + sum + " selected).");
      }
      ancestors.add(id);
      for (const child of list) {
        const parts=separate(db,db.nodes[unit.id],child)?instances(child):[child];
        for(const part of parts)walk(part,copies,depth+1,ancestors,inModel || n.kind==="model",local);
      }
      ancestors.delete(id);
    }
    walk({n:root,id:squad?.id??unit.id,path:squad?.path??"",qty:1},1,0,new Set(),false);
    // Some Heresy vehicles and teams are upgrades with a stat line, without
    // a separate model node. Use profile counts only when no model is given.
    if(!models)for(const p of profiles.values()){
      if(["Vehicle","Knights and Titans","Unit","Walker Vehicle"].includes(p.type) && ("BS" in p.stats || "HP" in p.stats))
        models+=p.count;
    }
    if(db.edition==="fifth") {
      const transport=chosen.filter(c=>c.n.kind==="model" && c.n.profiles?.some(id=>db.profiles[id].type==="Vehicle")
        && (/dedicated transport/i.test(c.n.name) || chosen.some(g=>g.n.kind==="group" && /dedicated transport/i.test(g.n.name) && c.path.startsWith(g.path+"/"))));
      if(models>transport.length)models-=transport.length;
      exchanges(root,chosen,profiles,models,warnings);
      if(guard(db,db.nodes[unit.id]))guardEquipment(root,chosen,profiles,models);
    }
    const selectedIds=new Set();
    for (const c of chosen) {
      selectedIds.add(c.id);
      if(c.n.target)selectedIds.add(c.n.target);
      if(c.n.perModel)perModel+=price(c.n,chosen)*c.copies;
      else base+=price(c.n,chosen)*c.copies;
    }
    for (const p of profiles.values()) for (const [id,key,op,val] of p.changes||[]) {
      const local=localProfiles.get(p);
      const active=local ? local.ids.has(id)||sharedIds.has(id) : selectedIds.has(id);
      if(!active)continue;
      if(op==="set")p.stats[key]=val;
      if(op==="append")p.stats[key]+=" "+val;
      if(op==="increment" && Number.isFinite(+p.stats[key]))p.stats[key]=String(+p.stats[key]+Number(val));
    }
    // Apply an individual model's armour and other stat modifiers before
    // merging equal rows. A second Apothecary need not wear the first's kit.
    if(localProfiles.size){
      const rows=[...profiles.values()];
      profiles.clear();
      for(const p of rows){
        const scoped=localProfiles.get(p);
        if(scoped && p.stats.W!=null)scoped.model.modelStats=p.stats;
        const key=p.name+p.type+JSON.stringify(p.stats);
        if(profiles.has(key))profiles.get(key).count+=p.count;
        else profiles.set(key,p);
      }
    }
    const extra = squad ? 0 : (unit.extras || []).reduce((s,e)=>s + e.qty*e.cost,0);
    const cost = base + perModel*Math.max(1,models) + extra;
    const result={root,chosen,models,cost,profiles:[...profiles.values()],rules:[...rules.values()],warnings:[...warnings]};
    if(!squad && platoon(db,root)){
      result.squads=chosen.filter(c=>c.depth===1).map(c=>{
        const {path,index=0,total=1}=c;
        const label=unit.squadNames?.[path] || c.n.name+(high(c.n)>1?" "+(index+1):"");
        return {path,index,total,label,qty:1,report:evaluate(db,unit,side,c)};
      });
      result.models=result.squads.reduce((s,c)=>s+c.report.models,0);
      result.cost=result.squads.reduce((s,c)=>s+c.report.cost,extra+(root.cost||0));
      // Replacements and profile adjustments belong to their own squad.
      result.chosen=[chosen[0],...result.squads.flatMap(s=>s.report.chosen.map((c,i)=>
        i?{...c,depth:c.depth+1}:{...c,depth:1,index:s.index,total:s.total}))];
      const merged=new Map();
      for(const {report} of result.squads)for(const p of report.profiles){
        const key=p.name+p.type+JSON.stringify(p.stats);
        if(!merged.has(key))merged.set(key,{...p,count:0});
        merged.get(key).count+=p.count;
      }
      result.profiles=[...merged.values()];
    }
    return result;
  }

  function setQty(db, unit, path, value) {
    const parentPath = path.slice(0,path.lastIndexOf("/"));
    const p = db.nodes[nodeId(parentPath) || unit.id];
    const opts = options(db,p,parentPath,unit.choices);
    const c = opts.find(o=>o.path===path);
    if (!c) return;
    let qty = number(value,low(c.n),high(c.n));
    if (p.kind === "group") {
      const others = opts.filter(o=>o!==c && o.n.kind!=="group");
      if (high(p) === 1 && qty) {
        for (const o of others) unit.choices[o.path] = 0;
      } else {
        const regular=others.find(o=>o.regular);
        const used=others.reduce((s,o)=>s+o.qty*o.weight,0);
        if(qty>c.qty){
          const room=high(p)-used+(regular?.qty||0);
          qty=Math.max(c.qty,Math.min(qty,Math.floor(room/c.weight)));
        }
        // Selecting a specialist exchanges the appropriate line troops.
        if(regular && qty!==c.qty)
          unit.choices[regular.path]=number(high(p)-used+regular.qty-qty*c.weight,low(regular.n),high(regular.n));
      }
      if (high(p)===1 && low(p) && !qty && c.qty) return;
    }
    if(separate(db,db.nodes[unit.id],c))
      for(let i=qty;i<c.qty;i++)replaceInstance(unit,instancePath(path,i));
    unit.choices[path] = qty;
  }

  function searchIndex(db,preferred) {
    const seen = new Set(), index = [];
    function entry(kind,id,ref,info,detail="",force) {
      const key = kind + ref.name + detail + (db.edition==="fifth" && force ? force : "");
      if (seen.has(key)) return;
      seen.add(key);
      index.push({kind,id,name:ref.name,term:fold(ref.name),info,detail:fold(detail),force});
    }
    const armies=[...db.factions].sort((a,b)=>Number(b.id===preferred)-Number(a.id===preferred));
    for(const [i,r] of (db.sections||[]).entries())entry("section",i,r,"Rulebook",r.text);
    function ordered(table){
      const priority=p=>p.source===armies[0]?.name?0:1;
      const list=Object.entries(table);
      return db.edition==="fifth"?list.sort((a,b)=>priority(a[1])-priority(b[1])):list;
    }
    for (const [id,r] of ordered(db.rules)) entry("rule",id,r,"Rule",r.text);
    for (const f of armies) for (const id of f.units) {
      const n=db.nodes[id];
      entry("unit",id,n,db.edition==="fifth"?f.name:n.role,n.role,f.id);
    }
    for (const [id,p] of ordered(db.profiles)) entry("profile",id,p,p.type,Object.values(p.stats).join(" "));
    return index;
  }

  function search(index, text, limit=35) {
    const q=fold(text);
    if (!q) return [];
    const words=q.split(" ");
    const scored=[];
    for(const x of index) {
      const score=x.term===q?0:x.term.startsWith(q)?1:x.term.includes(q)?2:
        words.every(w=>x.term.includes(w))?3:x.detail.includes(q)?4:5;
      if(score<5) scored.push({score,x});
    }
    return scored.sort((a,b)=> a.score-b.score || a.x.term.length-b.x.term.length ||
      a.x.name.localeCompare(b.x.name)).slice(0,limit).map(r=>r.x);
  }

  return { evaluate, options, countOptions, price, setQty, fold, searchIndex, search, low, high, number,
    upgrade, nodeId, separate, instances, instancePath, editSquad, validPath };
})();
if (typeof module !== "undefined") module.exports = Army;
