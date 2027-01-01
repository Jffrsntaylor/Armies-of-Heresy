"use strict";

// Use the same heraldry in the chart, orders and standings. The paths use
// a 24-unit square so the canvas and inline SVG can share them at any scale.
const CampaignAtlas=(()=>{
  const symbols={
    probe:"M21.5 9A10 10 0 1 1 15 2.5M17.8 10.5A6 6 0 1 1 13.5 6.2M12 12l8-8M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0",
    history:"M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20ZM12 6v6l4 3",
    fog:"M2 3l20 18M8 6a10 10 0 0 1 4-1q6 0 11 7a20 20 0 0 1-4 4M5 8a19 19 0 0 0-4 4q5 7 11 7a11 11 0 0 0 4-1M9 10a4 4 0 0 0 5 5",
    depot:"M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10M8 4l9 5v4",
    forge:"M2 7h20l-2 5h-4l-2 3 4 4v2H6v-2l4-4-2-3H6ZM11 2v2m5-1 1-1m-11 1-1-1",
    bastion:"M3 3h4v4h3V3h4v4h3V3h4v7l-2 2v9h-5v-5a2 2 0 0 0-4 0v5H5v-9l-2-2ZM5 11h14",
    relay:"M5 8a7 7 0 0 1 14 0m-10 0a3 3 0 0 1 6 0m-3 0L6 21m6-13 6 13M8 18h8",
    shrine:"M3 21h18M5 21V11q0-5 7-10 7 5 7 10v10M9 21v-7q0-3 3-5 3 2 3 5v7",
    none:"M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0ZM6 18 18 6",
    strike:"M21 2 11 16l-3-1-1-3ZM3 6l2 2m-4 6 3 1m-1 6 3-3m4 4 1-3m5 1-1-3",
    convoy:"M2 6l6 6-6 6m7-12 6 6-6 6m7-12 6 6-6 6",
    relic:"M12 2l6 10-6 10-6-10Zm0 8v4M2 12h1m18 0h1M4 4l2 2m12 0 2-2M4 20l2-2m12 0 2 2"
  };
  const paths=new Map();
  const shape=key=>Object.hasOwn(symbols,key)?symbols[key]:symbols.none;
  const icon=key=>`<svg class="icon ca-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${shape(key)}"/></svg>`;
  function draw(ctx,key,x,y,size,color,inactive=false){
    if(!paths.has(key))paths.set(key,new Path2D(shape(key)));
    ctx.save();ctx.translate(x-size/2,y-size/2);ctx.scale(size/24,size/24);
    ctx.lineJoin=ctx.lineCap="round";ctx.lineWidth=size<16?2.35:2.1;
    ctx.strokeStyle=color;ctx.stroke(paths.get(key));
    if(inactive){
      ctx.beginPath();ctx.moveTo(2,22);ctx.lineTo(22,2);
      ctx.strokeStyle="#0c1016";ctx.lineWidth=5;ctx.stroke();
      ctx.strokeStyle=color;ctx.lineWidth=2;ctx.stroke();
    }
    ctx.restore();
  }

  // The label and its accessible equivalent use the same state. A draft
  // world's optional relic name is not a marker until a relic is present.
  function markers(w){
    const marks=[];
    if(w.fog){
      marks.push({key:"fog",color:"#acd9fa",text:"Fog of war · Forces hidden"});
      // Only use the dated report. Current counters and ownership tell
      // us nothing about the enemy's last observed strength.
      const r=w.lastSeen;
      if(r&&[r.round,r.turn,r.fleets,r.units].every(Number.isSafeInteger)&&r.round>0&&r.turn>0&&
          r.fleets>=0&&r.units>=0&&r.fleets+r.units>0&&typeof r.commander==="string"&&r.commander.trim()){
        marks.push({key:"history",color:"#ffc26d",n:`R${r.round}·T${r.turn}`,
          text:`Last seen · Round ${r.round} · Turn ${r.turn} · ${r.commander} · `+
            `${r.fleets} ${r.fleets===1?"fleet":"fleets"} · ${r.units} ${r.units===1?"unit":"units"}`});
      }
      const scan=w.scan;
      if(scan&&!scan.fleets&&!scan.ground&&!scan.embarked){
        marks.push({key:"probe",color:"#8eddd8",n:"R"+scan.round,
          text:"Probe · Round "+scan.round+" · No enemy forces detected at launch"});
      }
      return marks;
    }
    if(typeof w.active!=="boolean")return marks;
    if(w.site&&w.site!=="none"){
      const name=CampaignSupport.sites[w.site].name;
      marks.push({key:w.site,color:w.active?"#88e7bd":"#bdb8ae",inactive:!w.active,
        text:name+(w.active?" active":" inactive")});
    }
    if(w.relic===true)marks.push({key:"relic",color:"#ffd16e",text:"Holy relic present"});
    if(w.strike)marks.push({key:"strike",color:"#ff8c71",text:"Orbital strike active"});
    if(w.convoys)marks.push({key:"convoy",color:"#88d6ff",n:w.convoys,
      text:w.convoys+(w.convoys===1?" inbound convoy":" inbound convoys")});
    return marks;
  }

  function ledger(s){
    if(!s.operations)return "";
    const L=CampaignLogistics,H=CampaignSupport;
    const projected=s.fog===true&&Array.isArray(s.sight);
    const escape=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
    const index=items=>new Map(items.map(item=>[item.id,item]));
    const worlds=index(s.worlds),units=index(s.units),fleets=index(s.fleets),players=index(s.players);
    const dot=p=>p&&/^#[0-9a-f]{6}$/i.test(p.color)?`<i class="cp-dot" style="--team:${p.color}"></i>`:"";
    const team=p=>p?dot(p)+escape(p.name):"Neutral";
    const heading=(key,title,total)=>`<h3 class="cp-kicker">${icon(key)}${title}<span>${total}</span></h3>`;
    const empty=text=>`<small class="ca-empty">${text}</small>`;
    function entry(world,key,tone,title,status,info,detail=""){
      return `<button type="button" class="cp-unit ca-entry ca-${tone}" data-cp="go" data-v="${escape(world)}">
        <span class="ca-stamp">${icon(key)}</span>
        <span><span class="ca-row"><strong>${escape(title)}</strong><b>${escape(status)}</b></span>
        <span class="ca-meta">${info}</span>${detail?"<small>"+escape(detail)+"</small>":""}</span>
        <span aria-hidden="true" class="ca-next">›</span></button>`;
    }
    const income=s.players.filter(p=>!projected||p.id===s.viewer).map(p=>`<tr${p.id===s.turn?' class="ca-current"':""}>
      <th scope="row">${team(p)}</th><td>${p.rp}</td>${s.winner?"":"<td>+"+L.income(s,p.id)+"</td>"}</tr>`).join("");
    let html='<section class="cp-ledger" aria-label="Campaign operations">';
    if(income)html+=`<h3 class="cp-kicker">${icon("depot")}${projected?"Your reinforcement points":"Reinforcement points"}</h3>
      <table aria-label="Reinforcement points by commander"><thead><tr>
      <th scope="col">Commander</th><th scope="col">RP</th>${s.winner?"":'<th scope="col">Next turn</th>'}
      </tr></thead><tbody>${income}</tbody></table>`;

    if(s.strikes?.length){
      html+=heading("strike","Orbital strikes",s.strikes.length);
      for(const a of s.strikes){
        const aim=a.kind==="precision"?"Precision strike":"Salvo · rolled "+a.die;
        html+=entry(a.world,"strike","strike",worlds.get(a.world).name,"+"+a.bonus+" ground VP",
          team(players.get(a.player))+" · "+escape(fleets.get(a.fleet).name),
          aim+" against "+players.get(a.enemy).name+" this turn. Maintain orbital control.");
      }
    }
    const convoys=[...s.convoys].sort((a,b)=>a.arrival-b.arrival);
    if(!projected||s.viewer){
      html+=heading("convoy",projected?"Your convoys":"Inbound convoys",convoys.length);
      if(!convoys.length)html+=empty("No reinforcements in transit.");
    }
    for(const c of convoys){
      const u=units.get(c.unit),p=players.get(u.player);
      const blocked=L.blocker(s,c,p.id);
      const passed=c.arrival<s.round||c.arrival===s.round&&s.players.indexOf(p)<=s.players.indexOf(players.get(s.turn));
      const due=passed?(s.round<s.roundLimit?"Next turn":"No turns left"):"Round "+c.arrival;
      const status=blocked&&c.arrival<=s.round?"Held":due;
      const dest=worlds.get(c.world).name+" · "+(c.fleet?fleets.get(c.fleet).name:"Surface");
      html+=entry(c.world,"convoy",blocked?"strike":"convoy",u.name,status,
        team(p)+" · "+escape(dest),c.cost+" RP"+(blocked?" · "+blocked:""));
    }
    const relics=H.relics(s);
    if(relics.length){
      html+=heading("relic",projected?"Known relics":"Holy relics",relics.length);
      for(const r of relics){
        const u=units.get(r.unit),planet=worlds.get(r.world).name;
        const at=planet+(u?.fleet?" · Aboard "+fleets.get(u.fleet).name:" · Surface");
        html+=entry(r.world,"relic","relic",r.name,u?"+1 Ld":"Unclaimed",escape(at),
          u?u.name+" · "+players.get(u.player).name+" · Morale tests only":"");
      }
    }
    const sites=s.worlds.filter(w=>w.site&&w.site!=="none");
    const observed=w=>!projected||s.viewer&&w.owner===s.viewer||s.sight.includes(w.id);
    const active=new Set(sites.filter(w=>observed(w)&&L.active(s,w.id)).map(w=>w.id));
    html+=heading("bastion","Installations",projected?sites.length:active.size+" / "+sites.length+" active");
    if(!sites.length)html+=empty("This system has no installations.");
    for(const w of sites){
      const site=H.sites[w.site],operating=active.has(w.id);
      if(!observed(w)){
        html+=entry(w.id,w.site,"idle",w.name,"Unobserved",escape(site.name)+" · "+team(players.get(w.owner)),site.description);
        continue;
      }
      const relic=w.site==="shrine"&&relics.find(r=>r.id==="r-"+w.id);
      const detail=relic?.unit?relic.name+" is with "+units.get(relic.unit).name+" at "+worlds.get(relic.world).name+".":
        relic&&relic.world!==w.id?relic.name+" is now at "+worlds.get(relic.world).name+".":site.description;
      html+=entry(w.id,w.site,operating?"active":"idle",w.name,operating?"Active":"Inactive",
        escape(site.name)+" · "+team(players.get(w.owner)),detail);
    }
    return html+"</section>";
  }
  return {icon,markers,draw,ledger};
})();
