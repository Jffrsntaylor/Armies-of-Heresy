"use strict";

// Choosing a seat, browsing lists and sending one confirmed army are
// separate actions. Keep private roster names and file contents in the picker.
const CampaignLobby=(()=>{
  function create({button,option,msg,team,actionBar,prompt,submit,problem}){
    const unitsLabel=n=>fmt(n)+(n===1?" unit":" units");
    const ready=(a,i)=>!!a.taken[i]&&!!a.ready[i]&&!a.invalid?.[i];
    const locked=a=>!a.online||a.sending;
    const build=busy=>button("build-roster","Build a roster","plus","","cl-build",busy);

    // Count the actual campaign units, including reserves. The host may
    // have left particular purchases out of the army in the scenario.
    function armyAt(s,i){
      const player=s.players[i],roster=player.roster;
      const cards=s.units.filter(u=>u.player===player.id&&!u.omitted);
      const factions=roster.forces.map(id=>db.factions.find(f=>f.id===id).name).join(" + ");
      const points=cards.reduce((sum,c)=>sum+c.points,0);
      return {roster,cards,factions,points,units:cards.length};
    }
    function instruction(a){
      if(!a.online)return "Reconnecting to the room. You can choose an army when the connection returns.";
      if(a.sending)return "Saving your choice…";
      if(a.invalid?.[a.seat])return "Your list could not deploy. Choose another army before the campaign starts.";
      if(a.owner){
        if(a.invalid?.some(Boolean))return "A player needs to choose another army. You can also free their seat.";
        if(a.taken.some((taken,i)=>taken&&!ready(a,i)))return "Wait for each player to confirm an army before starting.";
        return a.taken.every(Boolean)?"Everyone is ready. Starting the campaign locks the army lists.":
          "Invite friends to take the open seats. You command any armies left open when you start.";
      }
      if(a.seat<0)return a.taken.every(Boolean)?"All seats are taken. You can stay and watch.":
        "Claim a seat to choose your army, or stay here to watch. Claiming a seat keeps your lists private.";
      return ready(a,a.seat)?"Your army is ready. You can change it until the host starts the campaign.":
        "Confirm the offered army or bring your own. Use the browser with your saved rosters or open an army file.";
    }
    function seat(s,a,i){
      const p=s.players[i],mine=i===a.seat,host=i===a.host||mine&&a.owner;
      const taken=!!a.taken[i],confirmed=ready(a,i),invalid=!!a.invalid?.[i];
      const status=invalid?"Needs a list":confirmed?"Ready":taken?"Choosing":"Open";
      const symbol=invalid?"warning":confirmed?"check":taken?"scroll":"flag";
      const who=[mine?"You":"",host?"Host":""].filter(Boolean).join(" · ");
      const details=armyAt(s,i);
      const subtitle=[...new Set([details.roster.name,details.factions])].filter(x=>x&&x!==p.name).join(" · ");
      const actions=[],busy=locked(a);
      if(!taken&&a.seat<0)actions.push(button("claim","Claim seat","flag",i,"primary",busy));
      if(mine)actions.push(button("pick-army",confirmed?"Review army":"Choose army","shield","",confirmed?"":"primary",busy));
      if(!host&&taken&&(a.owner||mine))actions.push(button("release",mine?"Leave seat":"Free seat","",i,"cl-release",busy));
      return `<section class="cp-lobby-seat${mine?" cl-mine":""}" style="--team:${p.color}"
          data-seat="${i}" data-ready="${confirmed}" data-taken="${taken}" data-invalid="${invalid}">
        <div class="cl-meta"><span>Seat ${i+1}${who?" · "+who:""}</span>
          <span class="cl-status">${icon(symbol)}${status}</span></div>
        <h3>${team(p)}</h3>
        ${subtitle?"<small>"+esc(subtitle)+"</small>":""}
        <div class="cl-count"><b>${fmt(details.points)} pts</b> · ${unitsLabel(details.units)}</div>
        ${actionBar(...actions)}
      </section>`;
    }
    function panel(s,info){
      const watching=info.seat<0;
      // Put the player's command, or an open seat, within reach on phones.
      const priority=i=>i===info.seat?0:watching&&!info.taken[i]?1:2;
      const seats=s.players.map((_,i)=>i).sort((a,b)=>priority(a)-priority(b));
      return `<section class="cp-lobby" aria-labelledby="cl-title">
        <div class="cl-title"><h2 id="cl-title">Campaign lobby</h2>
          <span>${icon(info.owner?"crown":watching?"eye":"shield")}${info.owner?"Host":watching?"Watching":"Player"}</span>
        </div>
        <p class="cl-guidance" role="status">${esc(instruction(info))}</p>
        ${seats.map(i=>seat(s,info,i)).join("")}
        ${actionBar(watching?"":build(locked(info)),button("share-room","Invite friends","share"))}
      </section>`;
    }

    function preview({roster,cards,factions,points,units},heading){
      const models=cards.reduce((sum,c)=>sum+c.max,0);
      return `<div class="cl-meta"><span>${esc(heading)}</span><b>${fmt(points)} pts</b></div>
        <h3>${esc(roster.name)}</h3>
        <small>${esc(factions)} · ${esc(roster.side)}</small>
        <div class="cl-list-title">${unitsLabel(units)} · ${fmt(models)} ${models===1?"model":"models"}</div>
        <ul class="cl-units scroll" aria-label="Army units and points" tabindex="0">
          ${cards.map(c=>'<li><span>'+esc(c.name)+(c.reserve?' · Reserve':'')+'</span><b>'+fmt(c.points)+' pts</b></li>').join("")}
        </ul>`;
    }

    function pick(s,info){
      const i=info.seat;
      if(!s.players[i]||locked(info))return;
      const M=CampaignMuster,offered=armyAt(info.original||s,i),current=armyAt(s,i);
      // Submitting the same roster can restore units omitted from the host's setup.
      const changed=ready(info,i)&&(offered.units!==current.units||
        JSON.stringify(offered.roster)!==JSON.stringify(current.roster));
      const saved=store.lists.filter(r=>r.game===game&&r.units?.length);
      const options=(changed?option("current","Current · "+current.roster.name,"current"):"")+
        option("keep","Original · "+offered.roster.name,changed?"current":"keep")+
        (saved.length?'<optgroup label="My rosters">'+saved.map((r,n)=>option("saved-"+n,r.name,"")).join("")+"</optgroup>":"");
      let candidate=null,fileRoster=null,busy=false,ticket=0;
      prompt("Choose your army",`<section class="cl-picker" style="--team:${s.players[i].color}">
          <div class="cl-meta">${esc(games[game])}</div>
          <label>Army list<select id="cp-army-choice" name="army-choice">${options}</select></label>
          <div class="cl-sources">
            <label class="cl-file">${icon("folder")}Open file
              <input id="cp-army-file" type="file" accept=".json,application/json">
            </label>
            ${build(false)}
          </div>
          ${msg(saved.length?"Choose a roster saved in this browser for this edition or open an .army.json file.":"No saved rosters for this edition in this browser. Build one or open an .army.json file.")}
          <p class="cl-privacy">${icon("eye")}<span>The room sees your confirmed list, squad names and custom items. Other lists, codex notes and books stay private.</span></p>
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
        confirm.textContent=sending?"Sharing…":choice.value==="keep"&&changed?"Restore original":"Confirm army";
      }
      function clear(){
        candidate=null;error.textContent="";output.replaceChildren();confirm.disabled=true;
      }
      function show(){
        ticket++;clear();
        try{
          const key=choice.value;
          if(key!=="file"&&!fileRoster)choice.querySelector('[value="file"]')?.remove();
          if(key==="keep"){
            output.innerHTML=preview(offered,"Host’s original army");
            candidate={keep:true};
          }else if(key==="current"){
            output.innerHTML=preview(current,"Current room army");
            candidate={roster:M.prepare(db,game,current.roster)};
          }else{
            const roster=key==="file"?fileRoster:M.prepare(db,game,saved[Number(key.slice(6))]);
            if(!roster)throw Error("Choose a valid army file for this edition.");
            const details=M.describe(db,game,roster,true);
            output.innerHTML=preview({...details,roster},key==="file"?"From file":"From my rosters");
            candidate={roster};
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
    return {panel,pick};
  }
  return {create};
})();
