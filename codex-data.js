"use strict";

// Prepare printable records from the same isolated loadouts used at the table.
// Keep the complete frozen report for the appendix and print only the fields
// needed at a glance on the unit card.
const CodexData=(()=>{
  const Battle=typeof module!=="undefined"?require("./battle-units.js"):BattleUnits;
  const bodies=new Set(["Unit","Model","Vehicle","Walker Vehicle","Fortification",
    "Knights and Titans","Super-Heavy Walker","Super-Heavy Vehicle"]);
  const attacks=new Set(["Weapon","Weapons","Magic Weapons","Psychic Weapon"]);
  const compact=new Set(["M","WS","BS","S","T","W","I","A","Ld","Sv","Str","F","R",
    "Front","Side","Rear","HP","SP","Armour"]);
  const short={Move:"M",Movement:"M",Save:"Sv",STR:"Str","Structure Points":"SP"};
  const clean=text=>String(text??"").replace(/<\/?[a-z][^>]*>/gi,"").replace(/\*\*/g,"")
    .replace(/\[\[([^\]]+)\]\]/g,"$1").replace(/\s+/g," ").trim();
  const key=text=>clean(text).toLowerCase().replace(/[’']/g,"").replace(/[\s-]+/g," ");
  const profile=(p,stats)=>({name:clean(p.name),type:p.type,count:p.count,stats});

  function characteristics(p){
    const values={};
    for(const [field,value] of Object.entries(p.stats)){
      const heading=short[field]||field;
      if(compact.has(heading))values[heading]=clean(value)||"–";
    }
    return Object.values(values).some(v=>!/^[–—-]+$/.test(v))?profile(p,values):null;
  }

  function weapon(p){
    const s=p.stats;
    const cols=[s.Range??s.R,s.Strength??s["Str."]??s.S,s.AP,s.Type??s["Special Rules"]].map(clean);
    if(!cols.some(Boolean))return null;
    const [Range,S,AP,Type]=cols.map(value=>value||"–");
    return profile(p,{Range,S,AP,Type});
  }

  // Some catalogue nodes represent a complete pair or a whole model group.
  // Reconcile just those labelled bundles. The original reports stay intact.
  function bundledCounts(db,r,stats,weapons){
    const byPath=new Map(r.chosen.map(c=>[c.path,c]));
    for(const c of r.chosen){
      if(c.equipped===0 || !c.n.profiles?.length)continue;
      const refs=c.n.profiles.map(i=>db.profiles[i]);
      if(c.n.kind==="group"){
        const models=r.chosen.filter(m=>m.depth===c.depth+1 && m.n.kind==="model" &&
          m.path.startsWith(c.path+"/") && !m.n.profiles?.length);
        const row=stats.find(p=>refs.some(ref=>p.name===ref.name && p.type===ref.type));
        if(row && models.length)row.count=models.reduce((n,m)=>n+m.copies,0);
      }
      if(c.n.kind!=="item" || c.qty!==1 || refs.length!==1)continue;
      const parent=byPath.get(c.path.slice(0,c.path.lastIndexOf("/")));
      const p=refs[0];
      if(!attacks.has(p.type) || /^(Two |2x )/i.test(p.name) || /\(twin-linked\)/i.test(c.n.name))continue;
      const pair=/^(Two |2x )|sponsons \(pair\)$/i.test(c.n.name) ||
        /^(Side sponsons \(pair\)|Sponson Mounted Weapons|Sponson Weapons)$/i.test(parent?.n.name);
      if(!pair)continue;
      const row=weapons.find(w=>w.name===clean(p.name) && w.type===p.type);
      if(row)row.count+=(/^Two racks of three/i.test(c.n.name)?5:1)*(c.equipped??c.copies);
    }
  }

  function equipment(db,r,shown){
    const gear=new Map();
    const spells=new Set();
    const remember=(name,count,model)=>{
      const id=key(name);
      if(!id || shown.has(id))return;
      const entry=gear.get(id)||{name:clean(name),count:0};
      entry.count+=count;
      if(model)entry.model=entry.model && entry.model!==model?"":model;
      gear.set(id,entry);
    };
    // Evaluated quantities include Guard whole-squad upgrades and exchanges.
    // Heresy squad-level wargear can also appear on a sergeant, so a profile
    // count there need not be the number of individual pieces of equipment.
    for(const p of r.profiles){
      if(bodies.has(p.type)||p.type==="Base"||p.type==="Transport")continue;
      if(p.type==="Spell"){spells.add(clean(p.name));continue;}
      const count=p.type==="Wargear Item" && r.chosen.some(c=>c.depth===1 && key(c.n.name)===key(p.name))?1:p.count;
      remember(p.name,count);
    }
    const choices=r.chosen.filter(c=>c.equipped!==0);
    const models=choices.filter(c=>c.n.kind==="model");
    for(const c of choices){
      const {n}=c;
      if(!c.depth || n.kind!=="item")continue;
      const name=clean(n.name),id=key(name);
      if(!id || /^(?:no |none\b|default\b|not selected|choose |select |may replace |one wolf guard pack may )/i.test(name))continue;
      const owner=n.cost && r.models>1 && models.find(m=>c.path.startsWith(m.path+"/"));
      const linked=(n.profiles||[]).map(ref=>db.profiles[ref]);
      if(linked.length){
        const kit=gear.get(id);
        if(kit && owner && kit.count===1 && !key(owner.n.name).includes(id))kit.model=owner.n.name;
        // A mount can list armour on itself and again as a mandatory child.
        if(kit && linked.some(p=>p.type==="Armour") && choices.some(parent=>
          c.depth===parent.depth+1 && c.path.startsWith(parent.path+"/") &&
          parent.n.profiles?.some(i=>key(db.profiles[i].name)===id)))
          kit.count=Math.max(c.copies,kit.count-c.copies);
        // Keep the selected lore or discipline alongside its available spells.
        if(linked.some(p=>p.type==="Spell"||p.type==="Psychic Power") && !kit)
          remember(name,c.copies);
        continue;
      }
      // Nested choice containers frequently repeat a weapon or armour name.
      // Retain genuine paid options such as doctrines, and named choices with
      // no profiles such as a general, a wizard level, a trait or a tank ace.
      if(n.children?.length && ((!n.cost && !n.rules?.length) ||
        choices.some(x=>x.path.startsWith(c.path+"/") && key(x.n.name)===id)))continue;
      if(/\(whole squad(?:ron)?\)$/i.test(name) && gear.has(key(name.replace(/\s*\(whole squad(?:ron)?\)$/i,""))))continue;
      if(n.rules?.length && !n.cost && n.min && n.rules.some(i=>key(db.rules[i].name)===id) &&
         !/^(General|Warlord|Battle Standard Bearer|.*Vow)$/i.test(name))continue;
      remember(name,c.equipped??c.copies,owner?.n?.name);
    }
    const items=[...gear.values()].map(({name,count,model})=>
      (count>1?count+"× ":"")+name+(model && count===1?" ("+clean(model)+")":""));
    if(spells.size)items.push("Available spells — "+[...spells].join(", "));
    return items;
  }

  function build(db,army){
    const factions=new Map(db.factions.map(f=>[f.id,f.name]));
    const source=new Map(army.units.map(u=>[u.key,u]));
    const used=new Set();
    const units=Battle.build(db,army).map(entry=>{
      const original=source.get(entry.key);
      const r=entry.report;
      const stats=[],weapons=[];
      for(const p of r.profiles){
        if(bodies.has(p.type)){
          const row=characteristics(p);
          if(row)stats.push(row);
        }else if(attacks.has(p.type)){
          const row=weapon(p);
          if(row)weapons.push(row);
        }
      }
      bundledCounts(db,r,stats,weapons);
      const shown=new Set([...stats,...weapons].map(p=>key(p.name)));
      const gear=equipment(db,r,shown);
      const extras=used.has(entry.key)?[]:(original.extras||[]).map(x=>({...x}));
      used.add(entry.key);
      return {...entry,faction:factions.get(entry.fid),role:entry.attachedTo?"Dedicated transport":
        (r.root.role||db.nodes[original.id].role),cost:r.cost,stats,weapons,gear,extras};
    });
    return {units,total:units.reduce((sum,u)=>sum+u.cost,0)};
  }

  return {build};
})();
if(typeof module!=="undefined")module.exports=CodexData;
