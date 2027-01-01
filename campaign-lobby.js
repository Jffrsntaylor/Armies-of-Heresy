"use strict";

// Choosing a seat, browsing lists and sending one confirmed army are
// separate actions. Keep private roster names and file contents in the picker.
const CampaignLobby=(()=>{
  function create({button,option,msg,team,actionBar,prompt,submit,problem}){
    const M=CampaignMuster;
    const tow=s=>s.game==="tow";
    const count=(n,name)=>fmt(n)+" "+name+(n===1?"":"s");
    const unitsLabel=(s,n)=>count(n,tow(s)?"regiment":"unit");
    const fleetsLabel=(s,n)=>count(n,tow(s)?"warband":"fleet");
    const ready=(a,i)=>!!a.taken[i]&&!!a.ready[i]&&!a.invalid?.[i];
    const chosen=(a,i)=>!!a.chosen?.[i]&&!a.invalid?.[i];
    // Legacy rooms share their positions throughout setup and can still edit
    // before launch. Only a private lobby has a final, locked reveal.
    const concealed=a=>!!a.blind&&!a.revealed;
    const revealed=a=>!!a.blind&&!!a.revealed;
    const locked=a=>!a.online||a.sending||revealed(a);
    const build=busy=>button("build-roster","Build a roster","plus","","cl-build",busy);
    const limit=s=>s.pointsLimit?fmt(s.pointsLimit)+" pts per army":"No points limit";
    const excess=(s,points)=>s.pointsLimit?Math.max(0,points-s.pointsLimit):0;
    function budget(s,points){
      const over=excess(s,points);
      if(over)return `<b class="cl-over">${fmt(over)} ${over===1?"point":"points"} over the limit</b>`;
      if(!s.pointsLimit)return "No points limit";
      return points===s.pointsLimit?"At limit":fmt(s.pointsLimit-points)+" pts left";
    }

    // Count the actual campaign units, including reserves. The host may
    // have left particular purchases out of the army in the scenario.
    function armyAt(s,i){
      const player=s.players[i],roster=player.roster;
      const cards=s.units.filter(u=>u.player===player.id&&!u.omitted);
      const factions=roster.forces.map(id=>db.factions.find(f=>f.id===id).name).join(" + ");
      const points=M.points(s,i);
      return {roster,cards,factions,points,units:cards.length};
    }
    function instruction(s,a){
      if(s.fog&&revealed(a))return "Orders are locked. "+(s.viewer?
        (tow(s)?"You see enemy forces only where you have a garrison or a warband in the field.":"You see enemy forces only where you have troops on the surface or a fleet in orbit."):
        (tow(s)?"Spectators see who controls each province. Forces stay hidden.":"Spectators can see planets and control, but no forces."))+
        (a.owner?" Begin the campaign when ready.":"");
      if(revealed(a))return a.owner?"All armies and deployments are locked. Review each command, then begin the campaign.":
        "All armies and deployments are locked. Review each command while the host prepares to begin.";
      if(!a.online)return "Reconnecting to the room. You can choose an army when the connection returns.";
      if(a.sending)return "Saving your choice…";
      if(a.invalid?.[a.seat])return "Your list could not deploy. Choose another army before the campaign starts.";
      if(a.seat>=0&&!ready(a,a.seat)){
        if(excess(s,M.points(s,a.seat)))return "Choose an army within the points limit before deploying.";
        if(chosen(a,a.seat))return M.problem(s,a.seat)||"Check your deployment, then mark yourself ready.";
        return "Choose an army or deploy the one shown. Mark yourself ready once your "+(tow(s)?"regiments and warbands":"units and fleets")+" are in position.";
      }
      if(concealed(a)){
        const open=a.taken.some(t=>!t);
        if(s.fog&&a.seat<0)return open?"Claim a seat to command an army. Spectators see only the map and public scores.":
          "All seats are taken. Spectators see only the map and public scores.";
        if(a.seat<0)return open?"Claim a seat to choose your army or stay to watch the reveal.":"All seats are taken. You can watch the reveal here.";
        if(a.taken.some((taken,i)=>taken&&!ready(a,i)))return "Waiting for the other players. Select Unready to change your orders before they lock.";
        if(open&&a.owner&&a.taken.some((t,i)=>!t&&excess(s,M.points(s,i))))
          return "An open army exceeds the limit. Ask a friend to claim that seat and choose a smaller army.";
        if(open)return a.owner?(s.fog?"Wait for friends, or cover open seats to lock all orders. Fog of war stays active.":
          "Wait for friends, or select Cover open seats to command the remaining armies and reveal all deployments."):
          "Waiting for the remaining seats to be claimed or covered by the host.";
        return s.fog?"Everyone is ready. Checking for contacts…":"Everyone is ready. Revealing deployments…";
      }
      if(a.owner){
        if(a.invalid?.some(Boolean))return "A player needs to choose another army. You can also free their seat.";
        if(a.taken.some((taken,i)=>taken&&!ready(a,i)))return "Wait for the other players to finish deploying and mark themselves ready.";
        if(a.taken.some((taken,i)=>!taken&&M.problem(s,i)))return "An open seat needs another player to fix its army before you start.";
        return a.taken.every(Boolean)?"Everyone is ready. Starting the campaign locks the army lists.":
          "Invite friends to take the open seats. You command any armies left open when you start.";
      }
      if(a.seat<0)return a.taken.every(Boolean)?"All seats are taken. You can stay and watch.":
        "Claim a seat to choose your army, or stay here to watch. Claiming a seat keeps your lists private.";
      return "Your army is ready. Select Unready to change your list or deployment before the host starts.";
    }
    function manifest(s,fleets,units,contact){
      const reserves=units.filter(u=>u.reserve);
      const active=units.filter(u=>!u.reserve);
      const list=group=>`<ul>${group.map(u=>`<li data-unit="${esc(u.id)}"><span>${esc(u.name)}</span><b>${fmt(u.points)} pts</b></li>`).join("")}</ul>`;
      const occupied=s.worlds.map(w=>{
        const orbit=fleets.filter(f=>f.world===w.id);
        const ground=active.filter(u=>u.world===w.id);
        if(!orbit.length&&!ground.length)return "";
        const vessels=orbit.map(f=>{
          const aboard=active.filter(u=>u.fleet===f.id);
          return `<div data-fleet="${esc(f.id)}"><b>${icon(tow(s)?"swords":"ship")} ${esc(f.name)}</b>
            ${aboard.length?list(aboard):tow(s)?"<small>Outriders only</small>":"<small>No units aboard</small>"}</div>`;
        }).join("");
        return `<section data-world="${esc(w.id)}"><h4>${icon(tow(s)?"flag":"orbit")} ${esc(w.name)}</h4>
          ${ground.length?'<div class="cl-ground"><b>'+icon(tow(s)?"shield":"flag")+(tow(s)?' Garrison':' Surface')+'</b>'+list(ground)+'</div>':""}
          ${vessels}</section>`;
      }).filter(Boolean);
      return `<details class="cl-manifest">
        <summary>${contact?'Contacts':'Deployment'} · ${count(occupied.length,tow(s)?"province":"planet")}${icon("plus")}</summary>
        ${occupied.join("")}
        ${reserves.length?'<section class="cl-reserves"><h4>'+icon("shield")+' Reserves</h4>'+list(reserves)+'</section>':""}
      </details>`;
    }
    function seat(s,a,i){
      const p=s.players[i],mine=i===a.seat,host=i===a.host||mine&&a.owner;
      const final=revealed(a),partial=final&&s.fog===true&&p.id!==s.viewer;
      // A contact report never reads a partial roster as a whole army.
      const visible=id=>!!s.viewer&&s.sight?.includes(id);
      const fleets=final?s.fleets.filter(f=>f.player===p.id&&(!partial||f.hull&&visible(f.world))):[];
      const contacts=partial?s.units.filter(u=>u.player===p.id&&u.remaining&&!u.reserve&&
        (u.fleet?fleets.some(f=>f.id===u.fleet):visible(u.world))):[];
      const contact=partial&&!!(contacts.length||fleets.length);
      const hidden=concealed(a)&&!mine||partial&&!contact;
      const taken=!!a.taken[i],confirmed=ready(a,i),invalid=!hidden&&!!a.invalid?.[i];
      // Masked plans are deliberately synthetic. Don't infer counts, costs
      // or warnings from them, even for the host and open seats.
      const details=hidden||partial?null:armyAt(s,i);
      const over=!!details&&!!excess(s,details.points);
      const status=final&&!taken?"Host command":invalid?"Needs a list":over?"Over limit":confirmed?"Ready":!taken?"Open":chosen(a,i)?"Deploying":"Choosing";
      const symbol=invalid||over?"warning":confirmed?"check":taken?"scroll":"flag";
      const who=[mine?"You":"",host?"Host":""].filter(Boolean).join(" · ");
      const subtitle=!details?"":[...new Set([details.roster.name,details.factions])].filter(x=>x&&x!==p.name).join(" · ");
      // By default the builder copies the list name into the commander
      // field. Show only independently named commanders before the reveal.
      const original=a.original?.players[i];
      const publicName=original?.name&&original.name!==original.roster?.name?.trim().slice(0,160)?
        original.name:"Commander "+(i+1);
      const actions=[],busy=locked(a);
      if(!final&&!taken&&a.seat<0)actions.push(button("claim","Claim seat","flag",i,"primary",busy));
      if(!final&&mine&&!confirmed){
        actions.push(button("pick-army",chosen(a,i)?"Change army":"Choose army","shield","","",busy));
        actions.push(button("deploy-army","Deploy","flag","","primary",busy||invalid||over));
      }
      if(!final&&!host&&taken&&(a.owner||mine))actions.push(button("release",mine?"Leave seat":"Free seat","",i,"cl-release",busy));
      return `<section class="cp-lobby-seat${mine?" cl-mine":""}" style="--team:${p.color}"
          data-seat="${i}" data-ready="${confirmed}" data-taken="${taken}" data-invalid="${invalid}"
          data-chosen="${chosen(a,i)}" data-hidden="${hidden}" data-contact="${contact}"${!details?"":` data-over="${over}"`}>
        <div class="cl-meta"><span>Seat ${i+1}${who?" · "+who:""}</span>
          <span class="cl-status">${icon(symbol)}${status}</span></div>
        <h3>${team(hidden&&!final?{name:publicName,color:p.color}:p)}</h3>
        ${subtitle?"<small>"+esc(subtitle)+"</small>":""}
        ${hidden?'<small class="cl-secret">'+(partial?"Fog of war · No contact":"Army and deployment hidden")+'</small>':
          contact?'<small class="cl-contact">'+icon("eye")+' In sight · '+fleetsLabel(s,fleets.length)+' · '+unitsLabel(s,contacts.length)+'</small>':
          `<div class="cl-count"><b>${fmt(details.points)} pts</b> · ${unitsLabel(s,details.units)}${over?" · "+budget(s,details.points):""}</div>`}
        ${final&&!hidden?manifest(s,fleets,partial?contacts:details.cards,contact):""}
        ${actionBar(...actions)}
      </section>`;
    }
    function panel(s,info){
      const watching=info.seat<0;
      // Put the player's command, or an open seat, within reach on phones.
      const priority=i=>i===info.seat?0:watching&&!info.taken[i]?1:2;
      const seats=s.players.map((_,i)=>i).sort((a,b)=>priority(a)-priority(b));
      return `<section class="cp-lobby" data-fog="${!!s.fog}" data-revealed="${revealed(info)}" aria-labelledby="cl-title">
        <div class="cl-title"><h2 id="cl-title">${revealed(info)?(s.fog?"Fog of war":"Orders revealed"):"Campaign lobby"}</h2>
          <span>${icon(info.owner?"crown":watching?"eye":"shield")}${info.owner?"Host":watching?"Watching":"Player"}</span>
        </div>
        <div class="cl-limit">${icon("shield")}${limit(s)}</div>
        ${concealed(info)?'<div class="cl-veil">'+icon("shield")+'<span>'+(s.fog?
          (tow(s)?"Fog of war · Orders lock when everyone is ready. Only provinces with your garrisons or warbands reveal enemy forces.":"Fog of war · Orders lock when everyone is ready. Only planets with your troops or fleets reveal enemy forces."):
          "Positions and list changes stay private until everyone is ready. The reveal locks all orders.")+'</span></div>':""}
        <p class="cl-guidance" role="status">${esc(instruction(s,info))}</p>
        ${seats.map(i=>seat(s,info,i)).join("")}
        ${actionBar(watching||ready(info,info.seat)||revealed(info)?"":build(locked(info)),button("share-room",revealed(info)?"Invite spectators":"Invite friends","share"))}
      </section>`;
    }

    function preview(s,{roster,cards,factions,points,units},heading){
      const models=cards.reduce((sum,c)=>sum+c.max,0);
      return `<div class="cl-meta"><span>${esc(heading)}</span><b>${fmt(points)} pts</b></div>
        ${s.pointsLimit?'<div class="cl-balance">'+budget(s,points)+'</div>':""}
        <h3>${esc(roster.name)}</h3>
        <small>${esc(factions)} · ${esc(roster.side)}</small>
        <div class="cl-list-title">${unitsLabel(s,units)} · ${fmt(models)} ${models===1?"model":"models"}</div>
        <ul class="cl-units scroll" aria-label="${tow(s)?"Regiments":"Army units"} and points" tabindex="0">
          ${cards.map(c=>'<li><span>'+esc(c.name)+(c.reserve?' · Reserve':'')+'</span><b>'+fmt(c.points)+' pts</b></li>').join("")}
        </ul>`;
    }

    function pick(s,info){
      const i=info.seat;
      if(!s.players[i]||!info.taken[i]||locked(info)||ready(info,i))return;
      const offered=armyAt(info.original||s,i),current=armyAt(s,i);
      // Submitting the same roster can restore units omitted from the host's setup.
      const changed=chosen(info,i)&&(info.choice?.roster||offered.units!==current.units||
        JSON.stringify(offered.roster)!==JSON.stringify(current.roster));
      const saved=store.lists.filter(r=>r.game===game&&r.units?.length);
      const options=(changed?option("current","Current · "+current.roster.name,"current"):"")+
        option("keep","Original · "+offered.roster.name,changed?"current":"keep")+
        (saved.length?'<optgroup label="My rosters">'+saved.map((r,n)=>option("saved-"+n,r.name,"")).join("")+"</optgroup>":"");
      let candidate=null,fileRoster=null,busy=false,ticket=0;
      prompt("Choose your army",`<section class="cl-picker" style="--team:${s.players[i].color}">
          <div class="cl-meta">${esc(games[game])}</div>
          <div class="cl-limit">${limit(s)} · Deploy next</div>
          <label>Army list<select id="cp-army-choice" name="army-choice">${options}</select></label>
          <div class="cl-sources">
            <label class="cl-file">${icon("folder")}Open file
              <input id="cp-army-file" type="file" accept=".json,application/json">
            </label>
            ${build(false)}
          </div>
          ${msg(saved.length?"Choose a roster saved in this browser for this edition or open an .army.json file.":"No saved rosters for this edition in this browser. Build one or open an .army.json file.")}
          <p class="cl-privacy">${icon("eye")}<span>${s.fog?"Players see units in contact, including ":
            (concealed(info)?"At the reveal, everyone":"The room")+" sees your confirmed list, "}${tow(s)?"regiment":"squad"} names and custom items. Other lists, ${tow(s)?"army":"codex"} notes and books stay private.</span></p>
          <section id="cp-army-preview" aria-live="polite" aria-label="Selected army"></section>
        </section>`,"Confirm army",async()=>{
          if(!candidate||busy||!present())return;
          busy=true;controls(true);
          try{await submit(candidate);}
          catch(e){if(present())problem(e);}
          finally{busy=false;if(present())controls(false);}
        });
      const dialog=document.getElementById("cp-dialog");
      const choice=dialog.querySelector("#cp-army-choice"),input=dialog.querySelector("#cp-army-file");
      const output=dialog.querySelector("#cp-army-preview"),error=dialog.querySelector("#cp-error");
      const confirm=dialog.querySelector("[type=submit]");
      const present=()=>dialog.open&&choice.isConnected;
      function controls(sending){
        confirm.disabled=sending||!candidate;
        choice.disabled=input.disabled=dialog.querySelector(".cl-build").disabled=sending;
        confirm.textContent=sending?"Saving…":choice.value==="keep"&&changed?"Restore original":"Confirm army";
      }
      function clear(){
        candidate=null;error.textContent="";output.replaceChildren();delete output.dataset.over;confirm.disabled=true;
      }
      function review(details,heading,selection){
        const over=!!excess(s,details.points);
        output.dataset.over=String(over);
        output.innerHTML=preview(s,details,heading);
        if(!over)candidate=selection;
      }
      function show(){
        ticket++;clear();
        try{
          const key=choice.value;
          if(key!=="file"&&!fileRoster)choice.querySelector('[value="file"]')?.remove();
          if(key==="keep"){
            review(offered,"Host’s original army",{keep:true});
          }else if(key==="current"){
            review(current,"Current room army",{roster:M.prepare(db,game,current.roster)});
          }else{
            const roster=key==="file"?fileRoster:M.prepare(db,game,saved[Number(key.slice(6))]);
            if(!roster)throw Error("Choose a valid army file for this edition.");
            const details=M.describe(db,game,roster,true);
            review({...details,roster},key==="file"?"From file":"From my rosters",{roster});
          }
        }catch(e){problem(e);}
        controls(false);
      }
      choice.onchange=show;
      input.onchange=async()=>{
        const file=input.files?.[0];
        if(!file||busy)return;
        input.value="";clear();
        const sequence=++ticket;
        fileRoster=null;
        let item=choice.querySelector('[value="file"]');
        if(!item){item=new Option("","file");choice.add(item);}
        item.textContent="Reading file…";choice.value="file";
        try{
          if(file.size>4_000_000)throw Error("Choose an army file under 4 MB.");
          const text=await file.text();
          if(sequence!==ticket||!present())return;
          let raw;
          try{raw=JSON.parse(text);}catch{throw Error("Open a roster exported as an .army.json file.");}
          fileRoster=M.file(db,game,raw);
          item.textContent="File · "+fileRoster.name;show();
        }catch(e){
          if(sequence!==ticket||!present())return;
          item.textContent="File unavailable";problem(e);
        }
      };
      show();
    }
    function deployable(s,a){
      const i=a.seat;
      return !revealed(a)&&s.players[i]&&a.taken[i]&&!ready(a,i)&&!a.invalid?.[i]&&!excess(s,M.points(s,i));
    }
    const carries=(s,id)=>s.relics?.some(r=>r.unit===id);
    // A select sends an explicit destination. A button sends its piece to
    // the selected planet. Construct a complete order only for this seat.
    function move(s,a,selected,action,key,value){
      if(locked(a)||!deployable(s,a))throw Error("You cannot edit this deployment.");
      const d=M.deployment(s,a.seat),here="world/"+selected;
      const zone=M.allowed(s,a.seat),world=id=>zone.some(w=>w.id===id);
      const targets=zone.map(w=>"world/"+w.id).concat(Object.keys(d.fleets).map(id=>"fleet/"+id));
      if(action==="place-fleet"&&Object.hasOwn(d.fleets,key)&&world(value??selected)){
        d.fleets[key]=value??selected;
      }else if(action==="place-unit"&&Object.hasOwn(d.units,key)&&
          (targets.includes(value??here)||value==="reserve"&&s.operations&&!carries(s,key))){
        d.units[key]=value??here;
      }else if(action==="place-active"&&targets.includes(value)){
        for(const id of Object.keys(d.units))if(d.units[id]!=="reserve")d.units[id]=value;
      }else if(action==="place-fleets"&&world(selected)){
        for(const id of Object.keys(d.fleets))d.fleets[id]=selected;
      }else throw Error("Choose one of your "+(tow(s)?"regiments or warbands":"units or fleets")+" and a valid destination.");
      return d;
    }
    function deploy(s,a,selected){
      if(!deployable(s,a))return panel(s,a);
      const i=a.seat,p=s.players[i],d=M.deployment(s,i),details=armyAt(s,i);
      const w=s.worlds.find(w=>w.id===selected),busy=locked(a);
      const zone=M.allowed(s,i),legal=zone.some(x=>x.id===selected);
      const fleets=s.fleets.filter(f=>f.player===p.id),units=details.cards;
      const active=units.filter(u=>!u.reserve),warning=M.problem(s,i);
      const aboard=id=>active.filter(u=>u.fleet===id).length;
      const inOrbit=fleets.filter(f=>f.world===selected).length;
      const ships=current=>zone.map(x=>option(x.id,x.name,current)).join("");
      const targets=current=>'<optgroup label="'+(tow(s)?"Join warband":"Aboard fleet")+'">'+
        fleets.map(f=>option("fleet/"+f.id,f.name+" · "+s.worlds.find(x=>x.id===f.world)?.name,current)).join("")+
        '</optgroup><optgroup label="'+(tow(s)?"Garrison":"Surface")+'">'+zone.map(x=>option("world/"+x.id,x.name,current)).join("")+"</optgroup>";
      function piece(x,isFleet){
        const action=isFleet?"place-fleet":"place-unit";
        const at=isFleet?d.fleets[x.id]:d.units[x.id];
        const here=w&&at===(isFleet?selected:"world/"+selected);
        const reserve=!isFleet&&s.operations&&!carries(s,x.id);
        const places=isFleet?ships(at):targets(at)+(reserve?option("reserve","Reserve",at):"");
        const stat=isFleet?(tow(s)&&!aboard(x.id)?"Outriders only":unitsLabel(s,aboard(x.id))+(tow(s)?" attached":" aboard")):fmt(x.points)+" pts";
        const target=!legal?"Outside your deployment zone":esc(tow(s)?
          (isFleet?`March ${x.name} to ${w.name}`:`Garrison ${w.name} with ${x.name}`):
          (isFleet?`Move ${x.name} into orbit above ${w.name}`:`Land ${x.name} on ${w.name}`));
        const placed=tow(s)?(isFleet?"In field":"Garrison"):(isFleet?"In orbit":"Landed");
        return `<div class="cl-piece" data-id="${esc(x.id)}" data-here="${!!here}">
          <div><button type="button" class="co-place" data-grip="${isFleet?"@":""}${esc(x.id)}" data-v="${isFleet?"@":""}${esc(x.id)}" data-cp="aim-piece"${busy?" disabled":""}>${icon("aim")}<b>${esc(x.name)}${!isFleet&&carries(s,x.id)?" · Relic":""}</b></button><small>${stat}</small></div>
          <div><select name="${action}" data-v="${esc(x.id)}" aria-label="${esc(x.name)} · ${isFleet?(tow(s)?"Province":"Orbit"):"Deployment"}"${busy?" disabled":""}>${places}</select>
            ${w?`<button type="button" data-cp="${action}" data-v="${esc(x.id)}"${busy||here||!legal?" disabled":""}
              ${here?"":`title="${target}" aria-label="${target}"`}>${icon(here?"check":"aim")}
              <span>${here?placed:esc(w.name)}</span></button>`:""}</div>
        </div>`;
      }
      const status=!a.online?"Reconnecting…":a.sending?"Saving…":s.fog?
        "Fog of war · Orders lock when everyone is ready. Only forces in contact are revealed.":concealed(a)?
        "Orders save privately. When everyone is ready, all deployments are revealed and locked.":"Changes sync automatically.";
      const zoneButtons=zone.map(x=>button("zone-focus",x.name,x.id===selected?"aim":"",x.id,x.id===selected?"cl-current":"")).join("");
      return `<section class="cp-lobby cp-deployment" data-selected="${esc(selected)}" data-allowed="${legal}">
        <div class="cl-title"><h2>Deployment</h2><span>${fmt(details.points)} pts</span></div>
        <div class="cl-limit">${team(p)} · ${limit(s)}</div>
        <p class="cl-guidance" role="status">${status} Drag a token onto the map or tap a name below, then choose a highlighted location. Select Ready when finished.</p>
        ${warning?'<p class="cp-callout">'+esc(warning)+'</p>':""}
        <div class="cl-list-title">${icon(tow(s)?"flag":"orbit")} Your deployment zone</div>
        ${w&&!legal?`<p class="cl-outside" role="status">${icon("warning")} ${esc(w.name)} is outside your deployment zone. Choose a ${tow(s)?"province":"planet"} below.</p>`:""}
        <div class="cl-zone">${zoneButtons}</div>
        ${legal?`<div class="cl-destination"><b>${icon("aim")} ${esc(w.name)}</b><small>${fleetsLabel(s,inOrbit)} ${tow(s)?"in the field":"in orbit"} · ${unitsLabel(s,active.filter(u=>u.world===selected).length)} ${tow(s)?"in garrison":"on the surface"}</small></div>`:""}
        <div class="cl-list-title">${icon(tow(s)?"swords":"ship")} ${tow(s)?"Warbands":"Fleets"} · ${fleets.length}</div>
        ${w&&fleets.length>1?button("place-fleets",tow(s)?"March all warbands here":"Orbit here with all fleets","aim","","cp-wide",busy||!legal||fleets.every(f=>f.world===selected)):""}
        ${fleets.map(f=>piece(f,true)).join("")}
        <div class="cl-list-title">${icon("shield")} ${unitsLabel(s,units.length)}${s.operations?" · "+(units.length-active.length)+" in reserve":""}</div>
        ${active.length>1?`<label>Move all active ${tow(s)?"regiments":"units"}<select name="place-active" data-v=""${busy?" disabled":""}>${option("","Choose destination…","")+targets("")}</select></label>`:""}
        ${units.map(u=>piece(u,false)).join("")}
      </section>`;
    }
    return {panel,pick,deploy,move};
  }
  return {create};
})();
