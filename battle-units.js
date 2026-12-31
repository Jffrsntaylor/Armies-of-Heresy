"use strict";

// Battle entries are derived views. A saved battle only needs their stable IDs
// and track indices. No roster edits or catalogue objects belong in its state.
const BattleUnits = (() => {
  const A = typeof module !== "undefined" ? require("./engine.js") : Army;
  const vehicle = p => /Vehicle$/.test(p.type) || p.type === "Knights and Titans" || p.type==="Fortification";
  const health = p => Math.max(1,parseInt(p?.stats?.W ?? p?.stats?.HP,10) || 1);
  const positive = n => Math.max(1,Math.trunc(n) || 1);
  const within = (child,parent) => child.path.startsWith(parent.path+"/");

  function freeze(o) {
    if(o && typeof o==="object" && !Object.isFrozen(o)){
      Object.freeze(o);
      for(const value of Object.values(o))freeze(value);
    }
    return o;
  }

  const weaponTypes=new Set(["Weapons","Weapon","Magic Weapons","Psychic Weapon"]);
  const ranged=p=>weaponTypes.has(p.type) && !!(p.stats.Range||p.stats.R||p.stats.S||p.stats.Strength);
  const range=p=>p.stats.Range??p.stats.R;
  const parentOf=(r,c)=>r.chosen.find(p=>p.path===c.path.slice(0,c.path.lastIndexOf("/")));
  // One catalogue selection can represent a pair of guns. Multi-mode attacks
  // and choices that already specify a quantity keep that original count.
  function weaponCopies(r,c){
    const count=c.equipped??c.copies;
    if(c.n.kind!=="item" || c.qty!==1 || c.n.profiles?.length!==1 ||
      /\(twin-linked\)/i.test(c.n.name))return count;
    const pair=/^(Two |2x )|sponsons \(pair\)$/i.test(c.n.name) ||
      /^(Side sponsons \(pair\)|Sponson Mounted Weapons|Sponson Weapons)$/i.test(parentOf(r,c)?.n.name);
    return pair?count*(/^Two racks of three/i.test(c.n.name)?6:2):count;
  }
  // Record indices into the evaluated profiles, including every firing mode.
  // The choice name can differ from the printed profile (e.g. Creed's pistols).
  function gunIndices(db,r,c){
    const guns=[];
    for(const id of c.n.profiles||[]){
      const p=db.profiles[id];
      if(!ranged(p))continue;
      const index=r.profiles.findIndex(x=>x.type===p.type && x.name===p.name && range(x)===range(p) &&
        x.stats.Type===p.stats.Type && x.stats.AP===p.stats.AP && x.stats.S===p.stats.S &&
        x.stats.Strength===p.stats.Strength && x.stats["Str."]===p.stats["Str."]);
      const match=index<0?r.profiles.findIndex(x=>ranged(x) && x.name===c.n.name):index;
      if(match>=0)guns.push(match);
    }
    return guns;
  }

  function equipment(db,r,c){
    const indices=gunIndices(db,r,c);
    const count=indices.length===1 && !/^(Two |2x )/i.test(r.profiles[indices[0]].name)
      ?weaponCopies(r,c):c.equipped??c.copies;
    return {indices,count};
  }

  function addMounts(entry,item,profiles){
    const mounts=[];
    if(item.n.kind==="item")mounts.push({name:item.n.name,indices:profiles});
    else for(const i of profiles){
      // Some fifth-edition tanks list several different guns directly on
      // the vehicle node. Match firing modes but keep duplicate guns separate.
      const name=entry.report.profiles[i].name.replace(/\s*\([^)]*\)$/,"");
      const same=mounts.find(m=>m.name===name && !m.indices.includes(i));
      if(same)same.indices.push(i);
      else mounts.push({name,indices:[i]});
    }
    for(const {name,indices} of mounts){
      let label=name;
      for(let j=2;entry.mounts.some(m=>m.label===label);j++)label=name+" "+j;
      entry.mounts.push({label,marker:"Disabled · "+label,profiles:indices});
    }
  }

  function tracksFor(db,r,isVehicle,legacy) {
    const tracks=[], owned=new Map();
    const add=(label,count,wounds,guns=[])=>{
      if(count<=0)return;
      const same=tracks.find(t=>t.label===label && t.wounds===wounds);
      if(same){
        same.count+=count;
        // A merged track can only remove equipment common to its members.
        owned.set(same,owned.get(same).filter(i=>guns.includes(i)));
      }else{
        const track={label,count,wounds};
        tracks.push(track);
        owned.set(track,guns);
      }
    };
    const stats=r.profiles.filter(p=>vehicle(p) || p.stats.W!=null);
    const models=r.chosen.filter(c=>c.n.kind==="model");
    let body=models.filter(c=>!models.some(m=>within(c,m)));
    if(!legacy && !body.length && r.models>1){
      // A few Heresy squads encode their soldiers as upgrade items.
      const soldiers=r.chosen.filter(c=>c.n.kind==="item" &&
        c.n.profiles?.some(i=>db.profiles[i].type==="Unit" && db.profiles[i].stats.W!=null));
      if(soldiers.reduce((sum,c)=>sum+c.copies,0)===r.models)body=soldiers;
    }
    // Old World champions replace a member of the regiment. The separate
    // command upgrade carries the champion's stat line and any extra kit.
    const champions=!legacy && body.length===1 && body[0].copies>1?r.chosen.filter(c=>
      c.n.kind==="item" && c.n.profiles?.some(i=>db.profiles[i].type==="Command" && db.profiles[i].name==="Champion") &&
      c.n.profiles.some(i=>db.profiles[i].type==="Model")):[];
    const promoted=new Set();
    // A squad upgrade may describe a gun for each of several identical models.
    const group=r.chosen.find(c=>c.depth===1 && /^(Heavy weapons \(one per team\)|Three Guardsmen must take one of)$/.test(c.n.name));
    let left=positive(r.models);
    for(const m of body){
      const profiles=(m.n.profiles||[]).map(id=>db.profiles[id]);
      const profile=m.modelStats?{stats:m.modelStats}:stats.find(p=>p.name===m.n.name) ||
        profiles.find(p=>vehicle(p) || p.stats.W!=null) || stats[0];
      let count=Math.min(left,m.copies);
      left-=count;
      const kit=r.chosen.filter(c=>(c===m || within(c,m)) && c.equipped!==0);
      const guns=kit.flatMap(c=>{
        const {indices,count}=equipment(db,r,c);
        return Array.from({length:Math.max(1,Math.floor(count/m.copies))},()=>indices).flat();
      });
      // Several character mounts express a modifier as "(+1)" in W. Other
      // mount profiles, chariot teams and crew aren't extra rider wounds.
      const bonus=legacy?0:kit.reduce((sum,c)=>sum+(c.n.profiles||[]).reduce((n,id)=>{
        const p=db.profiles[id];
        const match=p.type==="Model" && String(p.stats.W).match(/^\(?\+(\d+)\)?$/);
        return n+(match?Number(match[1]):0);
      },0),0);
      // Some fifth-edition lists record the specialist's exchanged rifle on
      // the rank-and-file model but place the new weapon at the squad root.
      // Split only a single unambiguous exchange pool of matching size.
      const swaps=legacy?[]:r.chosen.filter(c=>c.equipped<c.copies &&
        ["Boltgun","Bolt Pistol","Heavy Bolter"].includes(c.n.name));
      if(swaps.length===1 && within(swaps[0],m)){
        const old=swaps[0], lost=old.copies-old.equipped;
        const picks=r.chosen.filter(c=>{
          if(c.n.kind!=="item" || c.depth!==2)return false;
          const parent=parentOf(r,c);
          return parent?.n.kind==="group" && !parent.n.min &&
            new RegExp("replaces? (?:a )?"+old.n.name+"s?\\)","i").test(parent.n.name);
        });
        if(lost<=count && picks.reduce((n,c)=>n+c.copies,0)===lost){
          const traded=gunIndices(db,r,old);
          const retained=guns.filter(i=>!traded.includes(i));
          for(const gun of picks){
            add(m.n.name+" · "+gun.n.name,gun.copies,health(profile),[...retained,...gunIndices(db,r,gun)]);
            count-=gun.copies;
          }
        }
      }
      if(champions.length){
        const regular=stats.find(p=>p.type==="Model" && profiles.some(ref=>p.name===ref.name));
        for(const champion of champions){
          const ref=champion.n.profiles.map(i=>db.profiles[i]).find(p=>p.type==="Model");
          const n=Math.min(count,champion.copies);
          if(!n)continue;
          const extra=r.chosen.filter(c=>c===champion || within(c,champion)).flatMap(c=>gunIndices(db,r,c));
          add(ref.name,n,health(ref)+bonus,[...guns,...extra]);
          promoted.add(ref.name);
          count-=n;
          if(regular)regular.count=Math.max(0,regular.count-n);
        }
      }
      if(group && body.length===1){
        for(const gun of r.chosen.filter(c=>within(c,group) && c.depth===2 && c.n.kind==="item")){
          const n=Math.min(count,gun.copies);
          const swap=r.root.name==="Special Weapons Squad" && gun.n.name!=="Demolition Charge";
          const kept=swap?guns.filter(i=>r.profiles[i].name!=="Lasgun"):guns;
          add(m.n.name+" · "+gun.n.name,n,health(profile),[...kept,...gunIndices(db,r,gun)]);
          count-=n;
        }
      }
      let name=m.n.name;
      if(!legacy && m.total>1 && !/ with (special|heavy) weapon$/i.test(name)){
        const signature=x=>r.chosen.filter(c=>within(c,x)).map(c=>c.id+"="+c.qty).join("/");
        if(body.some(x=>x.id===m.id && x!==m && signature(x)!==signature(m)))
          name+=" "+(m.index+1);
      }
      if(/ with (special|heavy) weapon$/.test(name)){
        const gun=r.chosen.find(c=>within(c,m) && c.depth===m.depth+2 && c.n.kind==="item");
        if(gun)name=name.replace(/ with (special|heavy) weapon$/," · "+gun.n.name);
      }
      add(name,count,health(profile)+bonus,guns);
    }
    // Unaccompanied characters and several Heresy vehicles have a stat line
    // directly on the unit. Mounted Old World models use the rider's wounds.
    for(const p of stats){
      if(!left)break;
      if(vehicle(p)!==isVehicle || p.stats.W==="-")continue;
      const n=Math.min(left,p.count);
      add(p.name,n,health(p));
      left-=n;
    }
    if(left)add(r.root.name,left,health(stats[0]));
    const rank=t=>promoted.has(t.label)?4:/Commander|Captain|Creed|Straken|Al'rahem|Bastonne/i.test(t.label)?3:
      /Sergeant|Commissar|Kamir|Overseer|Custodian|Bone 'ead|Harker/i.test(t.label)?2:
      / with | · |Weapons Team|Bodyguard|Officer|Nork|Astropath|Master of Ordnance/i.test(t.label)?1:0;
    tracks.sort((a,b)=>rank(a)-rank(b) || b.count-a.count);
    return {tracks,gunsByTrack:tracks.map(t=>owned.get(t))};
  }

  function weapons(unit,state){
    const row=state?.units?.[unit.id];
    if(row?.status?.includes("Destroyed"))return [];
    const counts=unit.report.profiles.map((p,i)=>unit.weaponCounts?.[i]??p.count);
    for(const gun of unit.mounts||[]){
      if(row?.status?.includes(gun.marker))for(const i of gun.profiles)counts[i]--;
    }
    let index=0,remaining=unit.max;
    for(const [i,track] of unit.tracks.entries()){
      for(let n=0;n<track.count;n++,index++){
        if((row?.damage?.[index]||0)<track.wounds)continue;
        remaining--;
        for(const j of unit.gunsByTrack?.[i]||[])counts[j]--;
      }
    }
    if(!remaining)return [];
    return unit.report.profiles.flatMap((p,i)=>{
      if(!ranged(p)||counts[i]<=0)return [];
      const s=p.stats;
      return [{...p,count:counts[i],stats:{...s,Range:range(p)||"–",
        "Str.":s["Str."]||s.Strength||s.S||"–",AP:s.AP||"–",Type:s.Type||s["Special Rules"]||"–"}}];
    });
  }

  // Evaluate one selected vehicle at its original choice path. Copy squadron
  // equipment to this hull only, preserving its per-vehicle price and rules.
  function hullReport(db,u,side,r,hull){
    const shared=r.chosen.filter(c=>c.depth===1 && c.n.perModel && c.n.kind==="item");
    const choices={...u.choices};
    for(const c of shared)choices[hull.path+"/"+c.id]=c.qty;
    const rules=r.chosen.filter(c=>c===hull || within(hull,c)).flatMap(c=>c.n.rules||[]);
    const n={...hull.n,source:r.root.source,pages:hull.n.pages||r.root.pages,role:r.root.role,rules,
      children:[...(hull.n.children||[]),...shared.map(c=>c.id)]};
    return A.evaluate(db,{...u,choices},side,{...hull,n});
  }

  function transportsFor(db,r,legacy){
    const fifth=db.edition==="fifth";
    if(!fifth && legacy)return [];
    const result=[];
    for(const branch of r.chosen){
      if(!branch.depth || !(/dedicated transport/i.test(branch.n.name) ||
          !legacy && branch.n.name==="Chimera (transport)") ||
          (fifth && branch.depth!==1))continue;
      if(fifth){
        for(const c of r.chosen)if((c===branch || within(c,branch)) &&
          c.n.profiles?.some(i=>vehicle(db.profiles[i])))result.push({branch,c});
        continue;
      }
      // Heresy transports may be nested inside a repeated Tercio section or
      // store the vehicle profile on a descendant of the purchased option.
      if(branch.n.kind!=="group")continue;
      for(const c of r.chosen.filter(x=>x.depth===branch.depth+1 && within(x,branch))){
        if(r.chosen.some(x=>(x===c || within(x,c)) && x.n.profiles?.some(i=>vehicle(db.profiles[i])))){
          result.push({branch,c});
        }else if(c.n.name==="Drop Pod"){
          // The dedicated entry omits the shared stat line in this catalogue.
          const id=Object.keys(db.profiles).find(i=>db.profiles[i].type==="Vehicle" && db.profiles[i].name===c.n.name);
          if(id)result.push({branch,c:{...c,n:{...c.n,profiles:[...(c.n.profiles||[]),id]}}});
        }
      }
    }
    return result;
  }

  function independentHulls(db,r,legacy){
    const guard=db.edition==="fifth" && /^C:IG\b/.test(r.root.source);
    if(!guard && (legacy || r.models<=1))return [];
    const hulls=r.chosen.filter(c=>c.n.kind==="model" && c.n.profiles?.some(i=>vehicle(db.profiles[i])) &&
      !/dedicated transport/i.test(c.n.name));
    if(guard)return hulls.length===r.models?hulls:[];
    // Only separate squadrons where the catalogue unambiguously assigns all
    // models and equipment to hulls. Mixed crews stay with their purchase.
    if(!hulls.length || hulls.reduce((n,c)=>n+c.copies,0)!==r.models ||
      r.chosen.some(c=>!hulls.some(h=>c===h || within(c,h) || within(h,c))))return [];
    return hulls.flatMap(h=>Array.from({length:h.copies},()=>h));
  }

  function build(db,army,saved){
    // Old battles indexed damage against their original, combined cards.
    const legacy=!!saved && saved.layout!==2;
    const entries=[], labels=new Set(), groups=new Map();
    for(const original of army.units){
      const u={...original,choices:{...original.choices}};
      A.upgrade(db,u);
      const r=A.evaluate(db,u,army.side);
      const index=(groups.get(r.root.name)||0)+1;
      groups.set(r.root.name,index);
      const parent=r.root.name+" "+index;
      const add=(report,label,group,path)=>{
        const base=label;
        for(let i=2;labels.has(label);i++)label=base+" ("+i+")";
        labels.add(label);
        const isVehicle=report.profiles.some(vehicle) && !report.profiles.some(p=>Number(p.stats.W)>0);
        const {tracks,gunsByTrack}=tracksFor(db,report,isVehicle,legacy);
        const id="b"+(u.key+path).replace(/[^a-zA-Z0-9-]/g,c=>"_"+c.charCodeAt(0)+"_");
        const entry={id,key:u.key,slot:path,fid:u.faction,label,group,report,vehicle:isVehicle,
          max:tracks.reduce((sum,t)=>sum+t.count,0),tracks,gunsByTrack};
        // Each vehicle gun can have several firing modes. Losing the mount
        // removes all of them together without touching a matching hull.
        entry.weaponCounts=report.profiles.map(p=>p.count);
        if(isVehicle && entry.max===1 && (!legacy || db.edition==="fifth" && /^C:IG\b/.test(r.root.source)))
          entry.mounts=[];
        for(const item of report.chosen){
          const {indices:profiles,count}=equipment(db,report,item);
          if(!profiles.length || !count)continue;
          const copies=legacy?(item.equipped??item.copies):count;
          for(const i of profiles)entry.weaponCounts[i]+=copies-(item.equipped??item.copies);
          if(!entry.mounts)continue;
          for(let i=0;i<copies;i++)addMounts(entry,item,profiles);
        }
        entries.push(entry);
        return entry;
      };

      const start=entries.length;
      const hulls=independentHulls(db,r,legacy);
      if(hulls.length){
        for(const [i,hull] of hulls.entries()){
          const report=hullReport(db,u,army.side,r,hull);
          const label=report.profiles.find(vehicle)?.name || hull.n.name;
          const originalSlot=db.edition==="fifth" && /^C:IG\b/.test(r.root.source);
          const slot=originalSlot?hull.path:i?A.instancePath(hull.path,hulls.slice(0,i).filter(h=>h===hull).length):"";
          add(report,label,parent,slot);
        }
      }else for(const part of r.squads||[{path:"",report:r,label:r.root.name}]){
        const section=part.report;
        const transports=transportsFor(db,section,legacy);
        let report=section;
        if(transports.length){
          // Remove whole transport branches even when the transport is required.
          const choices={...u.choices};
          for(const {c} of transports)choices[c.path]=0;
          const children=section.root.children.filter(id=>!transports.some(t=>t.branch.depth===1 && t.branch.id===id));
          report=A.evaluate(db,{...u,choices},army.side,{...section.chosen[0],n:{...section.root,children}});
          if(!part.path)report.cost+=(u.extras||[]).reduce((sum,x)=>sum+x.qty*x.cost,0);
        }
        const entry=add(report,part.label,r.squads?parent:r.root.role,part.path);
        for(const {c} of transports)for(let i=0;i<(legacy?1:c.copies);i++){
          const vehicleReport=A.evaluate(db,u,army.side,c);
          const label=c.n.name.replace(/\s*\((?:dedicated )?transport\)/i,"");
          const transport=add(vehicleReport,label,entry.label,A.instancePath(c.path,i));
          transport.attachedTo=entry.id;
          if(vehicleReport.rules.some(rule=>rule.name==="Mobile Command Vehicle"))entry.commandVehicle=transport.id;
        }
      }
      // List-level custom adjustments belong to the purchase, once, even when
      // the purchase becomes several battlefield units.
      if(entries.length>start+1 || r.squads || hulls.length){
        const allocated=entries.slice(start).reduce((sum,e)=>sum+e.report.cost,0);
        if(entries[start])entries[start].report.cost+=r.cost-allocated;
      }
    }
    // Reports refer to live catalogue nodes, which must stay mutable for
    // rule lookups and book hydration. Freeze an independent snapshot.
    return freeze(structuredClone(entries));
  }
  return {build,weapons};
})();
if(typeof module!=="undefined")module.exports=BattleUnits;
