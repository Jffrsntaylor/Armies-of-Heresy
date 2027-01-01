"use strict";

// Dragging, tapping and the keyboard picker all lead to the same order.
// Only the campaign referee changes troops, spends AP or rolls an ambush.
const CampaignOrders=(()=>{
  const S=CampaignState,T=CampaignTerrain;
  const ship=(s,id)=>s.fleets.find(f=>f.id===id);
  const world=(s,id)=>s.worlds.find(w=>w.id===id);
  const unit=(s,id)=>s.units.find(u=>u.id===id);
  const origin=(s,u)=>u.world??ship(s,u.fleet)?.world;
  const active=u=>u.remaining&&!u.omitted&&!u.reserve;
  const attached=(s,f)=>s.units.filter(u=>u.fleet===f.id&&active(u));
  const force=(s,id)=>s.players.find(p=>p.id===id);
  function create({context,box,prompt,flag,button,check,select,choices,msg,help,apply,place,aim,hint}){
    const usable=(c,u)=>u&&c.side===u.player&&(!u.omitted||c.draft)&&
      (c.setup||active(u)&&(!u.fleet||ship(c.s,u.fleet)?.hull));
    function sources(c,from,id){
      const {s,side}=c;
      if(!s||!side)return [];
      if(id==="stack")return s.units.filter(u=>usable(c,u)&&active(u)&&origin(s,u)===from);
      if(id.startsWith("@")){
        const f=ship(s,id.slice(1));
        if(!f||f.player!==side||f.world!==from||!c.setup&&!f.hull)return [];
        return [{id,name:f.name,player:side,fleet:f.id,group:true}];
      }
      const u=unit(s,id);
      return usable(c,u)&&origin(s,u)===from?[u]:[];
    }
    function options(c,u,to){
      const {s,setup,side}=c,realm=s.game==="tow",f=ship(s,u.fleet);
      const at=origin(s,u),stay=at===to,group=realm?"warband":"fleet";
      const local=s.fleets.filter(x=>x.player===side&&x.world===(setup?to:at)&&x.id!==f?.id&&(setup||x.hull));
      const rows=[],add=(type,title,extra={})=>rows.push({type,title,...extra});
      if(setup){
        if(!c.zone.includes(to))return [];
        if(!u.group)add("place-unit",realm?"Garrison here":"Deploy on surface");
        if(f&&!stay&&!u.reserve&&!u.omitted)add("place-fleet","Move "+group);
        if(!u.group&&local.length)add("place-with","Join "+group,{targets:local});
        if(c.draft&&realm&&!u.group&&s.fleets.filter(x=>x.player===side).length<8)
          add("place-split","New warband",{name:true});
        return rows;
      }
      if(!stay&&!S.neighbors(s,at).includes(to))return [];
      if(!stay&&f)add("move",realm?"March together":"Move fleet");
      if(stay&&f&&!u.group)add("land",realm?"Garrison here":"Land troops",{pick:true});
      if(!f&&local.length)add(stay?"embark":"embark-move",stay?(realm?"Join warband":"Embark"):(realm?"Join & march":"Embark & move"),{targets:local,pick:true});
      if(f&&realm&&!u.group&&attached(s,f).length>1)add("split",stay?"Split warband":"Split & march",{pick:true,name:true});
      if(stay&&f&&local.length){
        if(!u.group)add("transfer","Change "+group,{targets:local,pick:true});
        if(realm)add("merge","Merge warbands",{targets:local});
      }
      return rows;
    }
    function build(s,u,to,row,ids,target,name){
      const type=row.type,a={type};
      if(type.startsWith("place-"))return {type,unit:u.id,fleet:u.fleet,to,target,name};
      if(type==="embark"||type==="embark-move")a.fleet=target;
      else a.fleet=u.fleet;
      if(type==="merge"||type==="transfer")a.target=target;
      if(type==="move"||type==="embark-move"||type==="split"&&origin(s,u)!==to)a.to=to;
      if(row.pick)a.units=ids;
      if(type==="split"&&name)a.name=name;
      return a;
    }
    function problem(c,u,a){
      if(!c.setup)return S.error(c.s,a);
      if(!c.zone.includes(a.to))return "Choose a starting area assigned to this army.";
      if(a.type==="place-unit"&&a.to===u.world&&!u.reserve&&!u.omitted)return "Already deployed here.";
      return "";
    }
    function plan(from,id){
      const c=context(),{s}=c,list=sources(c,from,id);
      if(!list.length)return null;
      const realm=s.game==="tow",targets=[];
      // A stack may contain several commanders. Never use the other side's
      // units to determine the available orders, colours or prices.
      const sample=[...new Map(list.map(u=>[u.fleet,u])).values()];
      for(const dest of c.setup?c.zone:[from,...S.neighbors(s,from)]){
        let best;
        for(const u of sample)for(const row of options(c,u,dest)){
          for(const target of row.targets||[null]){
            const a=build(s,u,dest,row,[u.id],target?.id);
            const cost=c.setup?0:S.orderCost(s,a),reason=problem(c,u,a),enabled=!reason;
            if(!best||enabled&&!best.enabled||enabled===best.enabled&&cost<best.cost){
              const title=c.setup?"Deploy":dest===from?"Orders":realm?"March":"Move";
              best={id:dest,cost,enabled,reason,label:title+(cost?" · "+cost+" AP":"")};
            }
          }
        }
        if(best)targets.push(best);
      }
      const empty=c.setup?"Choose another piece or starting area.":realm?
        "Bring a friendly warband here to pick up the garrison.":"Bring a friendly fleet here to embark these troops.";
      return {name:id==="stack"?"Choose a unit":list[0].name,color:force(s,c.side).color,targets,empty};
    }
    function describe(s,u,a){
      const f=ship(s,a.fleet),other=ship(s,a.target),realm=s.game==="tow",dest=world(s,a.to);
      const group=realm?"warband":"fleet";
      switch(a.type){
        case "place-unit":return u.name+" will start "+(realm?"in the settlement at ":"on the surface of ")+dest.name+".";
        case "place-with":return u.name+" will start with "+other.name+".";
        case "place-fleet":
        case "move":return f.name+" and all "+attached(s,f).length+" attached "+(realm?"regiments march":"units move")+" together.";
        case "place-split":return "Start a new warband with "+u.name+". You can add more regiments in Deploy.";
        case "split":return (dest?"Split for 1 AP, then march for "+T.march(s,dest).cost+" AP. ":"")+
          "The new warband gets "+Math.floor(f.hull/2)+"/"+Math.floor(f.max/2)+" cohesion. "+
          f.name+" keeps "+Math.ceil(f.hull/2)+"/"+Math.ceil(f.max/2)+". Both keep the same attack and armour.";
        case "merge":return f.name+" joins "+other.name+". Together they will have "+(f.hull+other.hull)+"/"+(f.max+other.max)+" cohesion.";
        case "transfer":return "Move the selected troops from "+f.name+" to "+other.name+". Both "+group+"s stay here.";
        case "embark-move":return "Join "+f.name+" for 1 AP, then "+(realm?"march":"move")+" with everyone in it for "+T.march(s,dest).cost+" AP.";
        case "embark":return "The selected troops join "+f.name+" here.";
        case "land":return "Leave "+f.name+" and "+(realm?"enter this settlement.":"deploy on this planet.");
      }
    }
    let pending;
    function drop(from,id,to,targetId,preferred){
      const c=context(),{s}=c;
      const list=sources(c,from,id);
      if(!list.length||!world(s,to))return hint("Select one of your own pieces to give an order.");
      if(c.setup&&!c.zone.includes(to))return hint("Choose a highlighted starting area for this army.");
      if(!c.setup&&from!==to&&!S.neighbors(s,from).includes(to))
        return hint(s.game==="tow"?"March one road at a time. Choose a neighbouring province.":"Move one route at a time. Choose a linked planet.");
      if(list.length>1){
        pending={s,from,to,targetId};
        prompt("Which unit?",flag(world(s,from).name+" → "+world(s,to).name,"aim")+
          list.map(u=>button("choose-piece",u.name+" · "+(ship(s,u.fleet)?.name||(s.game==="tow"?"Garrison":"Surface")),"shield",u.id,"cp-wide")).join(""));
        return;
      }
      const u=list[0],rows=options(c,u,to);
      if(!rows.length)return hint(c.setup?"Choose a different starting area.":s.game==="tow"?
        "Bring a friendly warband here first to pick up the garrison.":"Bring a friendly fleet here first to embark these troops.");
      const receiver=unit(s,targetId)?.fleet;
      const validTarget=(r,t)=>!problem(c,u,build(s,u,to,r,[u.id],t?.id));
      const choice=rows.find(r=>r.type===preferred)||rows.find(r=>r.targets?.some(t=>t.id===receiver))||
        rows.find(r=>(r.targets||[null]).some(t=>validTarget(r,t)))||rows[0];
      let row=choice;
      const realm=s.game==="tow",f=ship(s,u.fleet);
      const all=f?attached(s,f):s.units.filter(x=>x.world===from&&x.player===c.side&&active(x));
      const title=from===to?world(s,to).name:world(s,from).name+" → "+world(s,to).name;
      const modes=rows.map(r=>`<label><input type="radio" name="mapMode" value="${r.type}"${r===choice?" checked":""}><span>${r.title}</span></label>`).join("");
      const planHTML=`<div class="cp-order-plan">${flag(u.name,realm?"flag":"ship")}
        <div class="co-modes">${modes}</div><div class="co-recipient"></div>
        <label class="co-name">Warband name<input type="text" name="warbandName" maxlength="42" placeholder="Automatic if left blank"></label>
        <div class="co-choices"><b>Choose ${realm?"regiments":"units"}</b>
          ${all.map(x=>check(x.name+" · "+x.remaining+"/"+x.max,"squad",x.id,x.id===u.id)).join("")}</div>
        <div class="co-receipt" aria-live="polite"></div></div>`;
      prompt(title,planHTML,"Confirm",()=>{
        const current=context();
        if(current.s!==s||current.side!==c.side||current.setup!==c.setup)throw Error("The map changed. Review the order again.");
        const a=read();
        const reason=problem(current,u,a);
        if(reason)throw Error(reason);
        if(c.setup)place(a);
        else apply(a,from);
      });
      const form=box.querySelector("form"),get=q=>form.querySelector(q),buttonEl=get('[type="submit"]');
      function read(){
        const data=new FormData(form);
        return build(s,u,to,row,data.getAll("squad"),data.get("target"),data.get("warbandName").trim());
      }
      function render(change=false){
        const next=rows.find(r=>r.type===get('[name="mapMode"]:checked').value);
        if(change||next!==row){
          row=next;
          get(".co-name").hidden=!row.name;
          get(".co-choices").hidden=!row.pick;
          const recipient=row.targets?.find(t=>t.id===receiver)||row.targets?.find(t=>validTarget(row,t))||row.targets?.[0];
          get(".co-recipient").innerHTML=recipient?select(realm?"Receiving warband":"Receiving fleet","target",choices(row.targets,recipient.id)):"";
        }
        const a=read(),reason=problem(c,u,a),cost=c.setup?0:S.orderCost(s,a);
        let details=msg(describe(s,u,a));
        if(!c.setup&&a.to){
          const w=world(s,to),road=T.march(s,w);
          if(realm)details+=msg(CampaignData.terrain[w.type]+(road.reason?" · "+road.reason:"")+
            (w.type==="garden"?" · Ambush possible":"")+". "+T.effects(w.type));
          if(s.sight&&!s.sight.includes(to))details+=msg("Fog of war · Enemy positions are unknown.");
          if(f?.ambush&&a.type!=="split")details+=msg("Marching ends your ambush.");
        }
        get(".co-receipt").innerHTML=`<b>${c.setup?"Deployment · No AP cost":cost+" AP · "+s.ap+" available"+(cost<=s.ap?" · "+(s.ap-cost)+" left":"")}</b>`+
          details+(reason?help(reason):"");
        buttonEl.disabled=!!reason;
        buttonEl.textContent=c.setup?"Confirm deployment":row.title+" · "+cost+" AP";
      }
      form.oninput=()=>render();form.onchange=()=>render();render(true);
    }
    function choose(id){
      if(!pending||pending.s!==context().s)return;
      const {from,to,targetId}=pending;
      pending=null;drop(from,id,to,targetId);
    }
    function start(from,id){
      const proposed=plan(from,id);
      if(!proposed?.targets.length)return hint(proposed?.empty||"No destinations available for this piece.");
      aim({from,id,plan:proposed});
    }
    return {drop,plan,start,choose,hint};
  }
  // Handles in the list double as tap targets. Any incoming snapshot
  // invalidates the pending gesture before it can issue an order.
  function handles(root,commands,getMap,locate){
    let session,suppress;
    function reset(){
      if(session?.marker){
        session.marker.remove();session.map.preview(null);
      }
      session=null;
    }
    root.addEventListener("pointerdown",e=>{
      reset();suppress=null;
      const handle=e.target.closest("[data-grip]");
      if(!handle||handle.disabled||!e.isPrimary||e.button!==0)return;
      const id=handle.dataset.grip,from=locate(id),map=getMap();
      if(!map?.target||!from)return;
      handle.setPointerCapture(e.pointerId);
      session={pointer:e.pointerId,handle,id,from,map,x:e.clientX,y:e.clientY};
    });
    root.addEventListener("pointermove",e=>{
      const x=session;
      if(!x||x.pointer!==e.pointerId)return;
      if(!x.marker){
        if(Math.hypot(e.clientX-x.x,e.clientY-x.y)<8)return;
        const proposal=commands.plan(x.from,x.id);
        if(!proposal)return reset();
        x.map.preview(proposal);
        x.marker=document.createElement("div");x.marker.className="co-ghost";
        x.marker.textContent=proposal.name;
        x.marker.style.setProperty("--team",proposal.color);
        root.append(x.marker);
      }
      const b=x.marker;
      b.style.left=Math.max(2,Math.min(innerWidth-b.offsetWidth-3,e.clientX+12))+"px";
      b.style.top=Math.max(2,e.clientY-b.offsetHeight-14)+"px";
      x.map.target(e.clientX,e.clientY);
    });
    root.addEventListener("pointerup",e=>{
      const x=session;
      if(!x||x.pointer!==e.pointerId)return;
      if(!x.marker)return reset();
      const hit=x.map.target(e.clientX,e.clientY);
      suppress=x.handle;reset();
      if(hit)commands.drop(x.from,x.id,hit.id,hit.token);
    });
    root.addEventListener("click",e=>{
      if(e.detail&&suppress?.contains(e.target)){e.stopImmediatePropagation();e.preventDefault();}
      suppress=null;
    },true);
    for(const event of ["pointercancel","lostpointercapture"])root.addEventListener(event,reset);
    document.addEventListener("keydown",e=>{if(e.key==="Escape")reset();});
    window.addEventListener("blur",reset);
    return reset;
  }
  return {create,handles};
})();
