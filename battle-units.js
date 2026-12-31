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

  const ranged=p=>p.type==="Weapons" && !!p.stats.Range;
  // Record indices into the evaluated profiles, including every firing mode.
  // The choice name can differ from the printed profile (e.g. Creed's pistols).
  function gunIndices(db,r,c){
    const guns=[];
    for(const id of c.n.profiles||[]){
      const p=db.profiles[id];
      if(!ranged(p))continue;
      const index=r.profiles.findIndex(x=>ranged(x) && x.name===p.name && x.stats.Range===p.stats.Range);
      const match=index<0?r.profiles.findIndex(x=>ranged(x) && x.name===c.n.name):index;
      if(match>=0)guns.push(match);
    }
    return guns;
  }

  function tracksFor(db,r,isVehicle) {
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
    const body=models.filter(c=>!models.some(m=>within(c,m)));
    // A squad upgrade may describe a gun for each of several identical models.
    const group=r.chosen.find(c=>c.depth===1 && /^(Heavy weapons \(one per team\)|Three Guardsmen must take one of)$/.test(c.n.name));
    let left=positive(r.models);
    for(const m of body){
      const profiles=(m.n.profiles||[]).map(id=>db.profiles[id]);
      const profile=stats.find(p=>p.name===m.n.name) ||
        profiles.find(p=>vehicle(p) || p.stats.W!=null) || stats[0];
      let count=Math.min(left,m.copies);
      left-=count;
      const guns=db.edition==="fifth"?r.chosen.filter(c=>(c===m || within(c,m)) && c.equipped!==0)
        .flatMap(c=>gunIndices(db,r,c)):[];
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
      if(/ with (special|heavy) weapon$/.test(name)){
        const gun=r.chosen.find(c=>within(c,m) && c.depth===m.depth+2 && c.n.kind==="item");
        if(gun)name=name.replace(/ with (special|heavy) weapon$/," · "+gun.n.name);
      }
      add(name,count,health(profile),guns);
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
    const rank=t=>/Commander|Captain|Creed|Straken|Al'rahem|Bastonne/i.test(t.label)?3:
      /Sergeant|Commissar|Kamir|Overseer|Custodian|Bone 'ead|Harker/i.test(t.label)?2:
      / with | · |Weapons Team|Bodyguard|Officer|Nork|Astropath|Master of Ordnance/i.test(t.label)?1:0;
    tracks.sort((a,b)=>rank(a)-rank(b) || b.count-a.count);
    return {tracks,gunsByTrack:tracks.map(t=>owned.get(t))};
  }

  function weapons(unit,state){
    const row=state?.units?.[unit.id];
    if(row?.status?.includes("Destroyed"))return [];
    const counts=unit.report.profiles.map(p=>p.count);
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
    return unit.report.profiles.flatMap((p,i)=>ranged(p) && counts[i]>0?[{...p,count:counts[i]}]:[]);
  }

  // Evaluate one selected vehicle at its original choice path. Copy squadron
  // equipment to this hull only, preserving its per-vehicle price and rules.
  function hullReport(db,u,side,r,hull){
    const shared=r.chosen.filter(c=>c.depth===1 && c.n.perModel && c.n.kind==="item");
    const choices={...u.choices};
    for(const c of shared)choices[hull.path+"/"+c.id]=c.qty;
    const n={...hull.n,source:r.root.source,pages:hull.n.pages||r.root.pages,role:r.root.role,
      children:[...(hull.n.children||[]),...shared.map(c=>c.id)]};
    return A.evaluate(db,{...u,choices},side,{...hull,n});
  }

  function build(db,army){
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
        const {tracks,gunsByTrack}=tracksFor(db,report,isVehicle);
        const id="b"+(u.key+path).replace(/[^a-zA-Z0-9-]/g,c=>"_"+c.charCodeAt(0)+"_");
        const entry={id,key:u.key,slot:path,fid:u.faction,label,group,report,vehicle:isVehicle,
          max:tracks.reduce((sum,t)=>sum+t.count,0),tracks,gunsByTrack};
        // Each vehicle gun can have several firing modes. Losing the mount
        // removes all of them together without touching a matching hull.
        if(isVehicle&&db.edition==="fifth"&&/^C:IG\b/.test(r.root.source)){
          entry.mounts=[];
          for(const item of report.chosen){
            const profiles=gunIndices(db,report,item);
            if(!profiles.length)continue;
            for(let i=0;i<item.copies;i++){
              const base=item.n.name;
              let name=base;
              for(let j=2;entry.mounts.some(m=>m.label===name);j++)name=base+" "+j;
              entry.mounts.push({label:name,marker:"Disabled · "+name,profiles});
            }
          }
        }
        entries.push(entry);
        return entry;
      };

      const start=entries.length;
      const hulls=db.edition==="fifth" && /^C:IG\b/.test(r.root.source) ?
        r.chosen.filter(c=>c.n.kind==="model" && c.n.profiles?.some(i=>vehicle(db.profiles[i])) &&
          !/dedicated transport/i.test(c.n.name)):[];
      if(hulls.length && hulls.length===r.models){
        for(const hull of hulls){
          const report=hullReport(db,u,army.side,r,hull);
          const label=report.profiles.find(vehicle)?.name || hull.n.name;
          add(report,label,parent,hull.path);
        }
      }else for(const part of r.squads||[{path:"",report:r,label:r.root.name}]){
        const section=part.report;
        const branches=db.edition==="fifth"?section.chosen.filter(c=>
          c.depth===1 && /dedicated transport/i.test(c.n.name)):[];
        const transports=section.chosen.filter(c=>branches.some(b=>b===c || within(c,b)) &&
          c.n.profiles?.some(i=>vehicle(db.profiles[i])));
        let report=section;
        if(transports.length){
          // Remove whole transport branches even when the transport is required.
          const children=section.root.children.filter(id=>!branches.some(b=>b.id===id));
          report=A.evaluate(db,u,army.side,{...section.chosen[0],n:{...section.root,children}});
          if(!part.path)report.cost+=(u.extras||[]).reduce((sum,x)=>sum+x.qty*x.cost,0);
        }
        const entry=add(report,part.label,r.squads?parent:r.root.role,part.path);
        for(const c of transports){
          const vehicleReport=A.evaluate(db,u,army.side,c);
          const label=c.n.name.replace(/\s*\(dedicated transport\)/i,"");
          const transport=add(vehicleReport,label,entry.label,c.path);
          transport.attachedTo=entry.id;
          if(vehicleReport.rules.some(rule=>rule.name==="Mobile Command Vehicle"))entry.commandVehicle=transport.id;
        }
      }
      // List-level custom adjustments belong to the purchase, once, even when
      // the purchase becomes several battlefield units.
      if(r.squads || hulls.length){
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
