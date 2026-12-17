"use strict";

// Choices are keyed by the entire path. The same weapon may appear in several
// different groups on a model, or on different models in the same unit.
const Army = (() => {
  const low = n => n.min ?? 0;
  const high = n => n.max ?? 1;
  const number = (n,min,max) => Math.max(min, Math.min(max, Math.trunc(Number(n) || 0)));
  const fold = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f’']/g, "").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();

  function options(db, parent, path, choices) {
    const list = (parent.children || []).map(id => {
      const n = db.nodes[id];
      return {id, n, path: path + "/" + id, qty: n.kind === "group" ? 1 : (n.default ?? low(n))};
    });
    if (parent.kind === "group") {
      let need = low(parent) - list.reduce((s,c)=>s+(c.n.kind==="group"?0:c.qty),0);
      for (const c of list) {
        if (need <= 0) break;
        if (c.n.kind === "group") continue;
        const extra = Math.min(need, Math.max(0,high(c.n)-c.qty));
        c.qty += extra;
        need -= extra;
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
      :c.qty),0);
  }

  function price(n,chosen) {
    return n.without && !chosen.some(c=>c.n.name===n.without[0]) ? n.without[1] : n.cost || 0;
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
    let base = 0, perModel = 0, models = 0;
    const choices = unit.choices || {};
    const root = squad ? squad.n : db.nodes[unit.id];
    function walk(c, copies, depth, ancestors, inModel) {
      if (!c.qty || depth > 28 || ancestors.has(c.id)) return;
      const {id,n,path,qty} = c;
      copies *= qty;
      if (n.kind === "model" && !inModel) models += copies;
      if (n.side && side && n.side !== side) warnings.add(n.name + " requires " + n.side + " allegiance.");
      chosen.push({...c,copies,depth});
      for (const ref of n.profiles || []) {
        const p = db.profiles[ref];
        const key = p.name + p.type + JSON.stringify(p.stats);
        if (!profiles.has(key)) profiles.set(key,{...p,stats:{...p.stats},count:0});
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
      for (const child of list) walk(child,copies,depth+1,ancestors,inModel || n.kind === "model");
      ancestors.delete(id);
    }
    // A platoon can contain several identical squads. Keep the original choice
    // paths but evaluate a single copy for its stat line and equipment counts.
    walk({n:root,id:squad?.id??unit.id,path:squad?.path??"",qty:1},1,0,new Set(),false);
    // Some Heresy vehicles and teams are upgrades with a stat line, without
    // a separate model node. Use profile counts only when no model is given.
    if(!models)for(const p of profiles.values()){
      if(["Vehicle","Knights and Titans","Unit","Walker Vehicle"].includes(p.type) && ("BS" in p.stats || "HP" in p.stats))
        models+=p.count;
    }
    if(db.edition==="fifth") {
      const transport=chosen.filter(c=>c.n.kind==="model" && c.n.profiles?.some(id=>db.profiles[id].type==="Vehicle")
        && chosen.some(g=>g.n.kind==="group" && /dedicated transport/i.test(g.n.name) && c.path.startsWith(g.path+"/")));
      if(models>transport.length)models-=transport.length;
      exchanges(root,chosen,profiles,models,warnings);
    }
    const selectedIds=new Set();
    for (const c of chosen) {
      selectedIds.add(c.id);
      if(c.n.target)selectedIds.add(c.n.target);
      if(c.n.perModel)perModel+=price(c.n,chosen)*c.copies;
      else base+=price(c.n,chosen)*c.copies;
    }
    for (const p of profiles.values()) for (const [id,key,op,val] of p.changes||[]) {
      if(!selectedIds.has(id))continue;
      if(op==="set")p.stats[key]=val;
      if(op==="append")p.stats[key]+=" "+val;
      if(op==="increment" && Number.isFinite(+p.stats[key]))p.stats[key]=String(+p.stats[key]+Number(val));
    }
    const extra = squad ? 0 : (unit.extras || []).reduce((s,e)=>s + e.qty*e.cost,0);
    const cost = base + perModel*Math.max(1,models) + extra;
    const result={root,chosen,models,cost,profiles:[...profiles.values()],rules:[...rules.values()],warnings:[...warnings]};
    if(!squad && db.edition==="fifth" && root.role && / Platoon$/.test(root.name)){
      result.squads=chosen.filter(c=>c.depth===1).map(c=>({
        path:c.path,qty:c.qty,report:evaluate(db,unit,side,c)
      }));
    }
    return result;
  }

  function setQty(db, unit, path, value) {
    const parentPath = path.slice(0,path.lastIndexOf("/"));
    const p = db.nodes[parentPath.split("/").pop() || unit.id];
    const opts = options(db,p,parentPath,unit.choices);
    const c = opts.find(o=>o.path===path);
    if (!c) return;
    let qty = number(value,low(c.n),high(c.n));
    if (p.kind === "group") {
      const others = opts.filter(o=>o!==c && o.n.kind!=="group");
      if (high(p) === 1 && qty) {
        for (const o of others) unit.choices[o.path] = 0;
      } else if (qty>c.qty) {
        qty = Math.max(c.qty, Math.min(qty, high(p)-others.reduce((s,o)=>s+o.qty,0)));
      }
      if (high(p)===1 && low(p) && !qty && c.qty) return;
    }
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

  return { evaluate, options, countOptions, price, setQty, fold, searchIndex, search, low, high, number };
})();
if (typeof module !== "undefined") module.exports = Army;
