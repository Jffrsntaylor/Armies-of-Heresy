"use strict";

// Campaign sessions share only a catalogue with the builder. Save the
// scenario, armies and counters, never resolved profiles or book content.
const Campaign=(()=>{
  const S=CampaignState,D=CampaignData,F=CampaignFog,T=CampaignTerrain;
  // Only a trusted local pass-and-play device ever keeps a full fog board.
  let localBoard=null,resolving=false;
  const fogged=()=>s?.fog===true&&Array.isArray(s.sight);
  const inSight=id=>!fogged()||s.sight.includes(id);
  // Edition-specific language is chosen before inserting commanders’ names.
  const realm=()=>game==="tow";
  const label=(fantasy,space)=>realm()?fantasy:space;
  const regionIcon=()=>label("castle","orbit");
  const forceIcon=()=>label("flag","ship");
  const startingAreas=()=>label("Starting provinces","Starting planets");
  const fogRule=()=>realm()?"Fog of war · A warband in the field or troops in the settlement reveal enemy forces in that province. Ownership alone gives no sight.":"Fog of war · Only living troops on the surface or an operational fleet in orbit reveal enemies at a planet. Ownership alone gives no sight.";
  const probeRisk=()=>realm()?"Enemy warbands in the field share one automatic D6 roll. On "+F.interceptOn+"+ their patrols catch your scouts before they can report.":"If enemy fleets are operational in orbit, they roll one D6 together. On "+F.interceptOn+"+ they shoot down the probe before it can report.";
  const fogSetting=(state,key)=>check("Fog of war",key,"1",!!state.fog)+
    msg(realm()?"After Ready, see enemies only in provinces where you have a warband or garrison. Spectators see no forces.":"After Ready, see enemies only where you have troops on the ground or a fleet in orbit. Spectators see no forces.");
  const root=document.querySelector("#campaign"),box=document.querySelector("#cp-dialog");
  const prefix="armies-of-heresy.campaign.v1.",format="campaign/v1",activeKey=prefix+"open";
  const active=()=>!root.hidden;
  const memory=new Map();
  let s,id,selected,encounter,map,draft,page,past,future,commander,layout,routes,unitFilter,plot;
  const world=key=>s.worlds.find(w=>w.id===key);
  const player=key=>s.players.find(p=>p.id===key);
  const fleet=key=>s.fleets.find(f=>f.id===key);
  const squad=key=>s.units.find(u=>u.id===key);
  const onWorld=w=>s.fleets.filter(f=>f.world===w);
  const located=u=>u.world||fleet(u.fleet).world;
  const sum=units=>fmt(units.reduce((n,u)=>n+u.points,0))+" pts";
  const cap=str=>str[0].toUpperCase()+str.slice(1);
  const dot=p=>p?`<i class="cp-dot" style="--team:${p.color}"></i>`:"";
  const team=p=>p?dot(p)+esc(p.name):"Neutral";
  const flag=(label,symbol="flag")=>`<div class="cp-kicker">${icon(symbol)}${esc(label)}</div>`;
  const button=(action,text,symbol="",value="",cls="",reason="")=>`<button type="button" data-cp="${action}" data-v="${esc(value)}" class="${cls}"${attr(!!reason,"disabled")}${reason&&typeof reason==="string"?' title="'+esc(reason)+'"':""}>${symbol?icon(symbol):""}${esc(text)}</button>`;
  const tool=(action,name,symbol,value="",disabled=false)=>`<button type="button" data-cp="${action}" data-v="${esc(value)}" title="${esc(name)}" aria-label="${esc(name)}"${attr(disabled,"disabled")}>${icon(symbol)}</button>`;
  const option=(v,label,current)=>`<option value="${esc(v)}"${attr(String(v)===String(current))}>${esc(label)}</option>`;
  const choices=(list,v)=>list.map(x=>option(x.id,x.name,v)).join("");
  const select=(label,key,opts)=>`<label>${label}<select name="${key}">${opts}</select></label>`;
  const menu=(label,key,values,v)=>select(label,key,values.map(x=>option(x,cap(x),v)).join(""));
  const namedMenu=(title,key,names,value)=>select(title,key,Object.entries(names).map(([k,name])=>option(k,name,value)).join(""));
  const field=(label,key,value,max=68)=>`<label>${label}<input name="${key}" maxlength="${max}" value="${esc(value)}" required></label>`;
  const num=(label,key,v,min,max)=>`<label>${label}<input type="number" inputmode="numeric" min="${min}" max="${max}" name="${key}" value="${v}" required></label>`;
  const pair=(...items)=>'<div class="cp-pair">'+items.join("")+'</div>';
  const msg=t=>'<p class="cp-muted">'+esc(t)+'</p>';
  const primary="primary cp-wide";
  const actionBar=(...items)=>'<div class="cp-row">'+items.join("")+'</div>';
  const help=t=>'<p class="cp-callout">'+esc(t)+'</p>';
  const check=(label,name,value,on)=>`<label class="cp-check"><input type="checkbox" name="${name}" value="${esc(value)}"${attr(on,"checked")}>${esc(label)}</label>`;
  const fail=t=>{throw Error(t);};
  const M=CampaignModes.create({flag,button,option,choices,select,num,pair,msg,help,team,check,sum,prompt,applyOrder,launch:e=>{requireTurn();encounter=e;launchBattle();}});
  const conquest=()=>!s.mode||s.mode==="conquest";
  const L=CampaignLogistics,H=CampaignSupport;
  const ops=CampaignOperations.create({button,option,choices,select,field,num,pair,msg,help,check,flag,prompt,applyOrder,actionBar});
  let aiming=null;
  const orders=CampaignOrders.create({context:orderContext,box,prompt,flag,button,check,select,choices,msg,help,
    apply:(a,from)=>{selected=from;root.classList.remove("cp-full");applyOrder(a);},
    place:placePiece,aim:aimPiece,hint:text=>notice(text)});
  const cancelDrag=CampaignOrders.handles(root,orders,()=>map,pieceLocation);
  const editable=()=>!draft&&!encounter&&!s.winner&&canEdit();

  function prompt(title,body,label,submit){
    box.innerHTML=`<form><div class="bar"><h2 id="cp-dialog-title">${esc(title)}</h2>${tool("dismiss","Close","close")}</div>
      <div class="cp-content">${body}<div id="cp-error" role="alert"></div></div>
      ${label?`<div class="footer">${button("dismiss","Cancel")}<button class="primary" type="submit">${esc(label)}</button></div>`:""}</form>`;
    box.querySelector("form").onsubmit=e=>{
      e.preventDefault();
      if(!submit)return;
      const data=new FormData(e.target);
      try{submit(Object.fromEntries(data),data);}catch(err){problem(err);}
    };
    if(!box.open)box.showModal();
    box.scrollTop=0;
  }
  function problem(err){
    if(box.open){
      $("#cp-error").textContent=err.message;$("#cp-error").scrollIntoView({block:"nearest"});
    }else notice(err.message);
  }
  function allSaves(allEditions=false){
    const all=new Map();
    try{
      for(let i=0;i<localStorage.length;i++){
        const k=localStorage.key(i);
        if(!k.startsWith(prefix))continue;
        try{
          const data=JSON.parse(localStorage.getItem(k));
          if(data?.format===format&&Object.hasOwn(games,data.state?.game)&&
            (allEditions||data.state.game===game))all.set(k.slice(prefix.length),data);
        }catch{}
      }
    }catch{}
    for(const [k,v] of memory)if(allEditions||v.state.game===game)all.set(k,v);
    return [...all].sort((a,b)=>b[1].at-a[1].at);
  }
  function pack(){
    return {format,state:localBoard||s,encounter,selected,at:Date.now()};
  }
  function session(on){
    try{
      if(on)sessionStorage.setItem(activeKey,game);
      else sessionStorage.removeItem(activeKey);
      if(on&&!draft)sessionStorage.setItem(activeKey+".id",home?"home":id);
      else sessionStorage.removeItem(activeKey+".id");
    }catch{}
  }
  function saveCampaign(){
    if(home)return;
    if(draft){
      try{sessionStorage.setItem(prefix+"setup."+game,JSON.stringify({s,layout,routes,selected,commander,page}));}catch{}
      return;
    }
    const data=pack();
    if(live){
      const info=live.info();
      data.membership={seat:info.seat,owner:info.owner,lobby:info.lobby,fog:!!info.fog,concealed:info.blind&&!info.revealed};
    }
    try{localStorage.setItem(prefix+id,JSON.stringify(data));memory.delete(id);}
    catch{
      memory.set(id,structuredClone(data));
      notice(s.fog?"Campaign held in memory only. Check your device storage.":"Campaign held in memory only. Export a copy before closing the tab.");
    }
  }
  function clearDraft(){
    try{sessionStorage.removeItem(prefix+"setup."+game);}catch{}
  }
  function setup(hot=true){
    localBoard=null;
    home=false;
    const initial=example();
    const basic=army.name===initial.name&&army.units.length===initial.units.length&&army.forces.length===1&&
      army.units.every((u,i)=>u.id===initial.units[i].id&&!Object.keys(u.choices).length&&!u.extras.length&&!u.inscriptions);
    try{s=D.preset(db,game,basic?null:army,hot);}catch{
      s=D.preset(db,game,null,hot);notice("This roster could not deploy. Starter armies selected.");
    }
    selected=hot?"w1":"w0";layout="spiral";routes="web";commander="p0";
    H.defaults(s);
    id=null;draft=true;page=0;encounter=null;past=[];future=[];
    saveCampaign();
  }
  function validate(data,allowView=false){
    if(data?.format!==format||data.state?.game!==game)fail("Open a campaign file for "+games[game]+".");
    const candidate=data.state;
    const view=allowView&&candidate.fog&&Array.isArray(candidate.sight);
    if(view)F.validateView(candidate);
    else S.validate(candidate);
    for(const p of candidate.players){
      const contact=view&&p.id!==candidate.viewer;
      if(contact&&!p.roster.units.length)continue;
      const roster=D.cleanRoster(db,game,p.roster);
      if(!sides[game].includes(roster.side))fail("Unknown allegiance.");
      p.roster=roster;
      const available=new Map(BattleUnits.build(db,roster).filter(u=>u.max>0).map(u=>[u.id,u]));
      if(p.omitted!==undefined&&(!Array.isArray(p.omitted)||!p.omitted.every(source=>available.delete(source))))
        fail("Invalid list of excluded units.");
      for(const u of candidate.units.filter(u=>u.player===p.id)){
        if(![u.battles??0,u.wins??0].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=10000))fail("Invalid service record.");
        const entry=available.get(u.source);
        if(!entry||entry.max!==u.max||entry.report.cost!==u.points||!Battle.validDamage(entry,u.damage,u.remaining+(u.stragglers||0)))
          fail("Unit data does not match the campaign roster.");
        available.delete(u.source);
      }
      if(!contact&&available.size)fail("The campaign is missing units.");
    }
    const e=data.encounter;
    if(e?.type==="board"){
      if(!M.valid(candidate,e))fail(label("Cannot restore this camp raid.","Cannot restore this boarding action."));
    }else if(e){
      if(!candidate.worlds.some(w=>w.id===e.world)||!candidate.players.some(p=>p.id===e.enemy)||
        S.error(candidate,{type:"ground",world:e.world,enemy:e.enemy})||!Battle.validCampaign(battleOptions(candidate,e)))
        fail("Cannot restore this engagement.");
    }
  }
  // A room uses a separate device binding. Neither invitations nor seat
  // credentials belong in the campaign, its export, or its journal.
  let live=null,connecting=false,receiving=false,home=false,changing=false,deploying=false;
  const lobby=()=>!!live?.info().lobby;
  const concealed=()=>lobby()&&live.info().blind&&!live.info().revealed;
  const rosterRoom=CampaignLobby.create({button,option,select,msg,help,flag,team,actionBar,prompt,submit:submitArmy,problem});
  const currentSeat=()=>s.players.findIndex(p=>p.id===s.turn);
  function canEdit(){
    if(!live)return true;
    const a=live.info(),i=currentSeat();
    return !a.lobby&&a.online&&a.write&&(a.seat===i||a.owner&&!a.taken[i]);
  }
  function requireTurn(){
    if(!canEdit())fail(live.info().online?"Wait for your turn to issue orders.":"Reconnect to issue orders.");
  }
  function commit(){
    saveCampaign();
    if(live&&!receiving)live.publish(pack());
  }
  function stopLive(){
    live?.stop();live=null;deploying=false;
  }
  function beforeSwitch(){
    if(live&&(resolving||live.info().sending))fail("Wait for this order to reach the room.");
  }
  window.addEventListener("beforeunload",e=>{
    if(live?.info().sending){e.preventDefault();e.returnValue=true;}
  });
  function roomStatus(){
    const bar=$("#cp-live");
    if(!bar)return;
    bar.hidden=!live;
    if(!live)return;
    const a=live.info(),mine=s.players[a.seat];
    const status=!a.online?"Reconnecting…":a.sending?"Saving…":"Live";
    const phase=a.blind&&a.revealed?a.fog?"Contacts locked":"Orders revealed":a.ready?.[a.seat]?"Ready":deploying?"Deploying":"Army setup";
    const next=a.lobby?phase:s.winner?"Campaign complete":canEdit()?(mine?.id===s.turn?"Your turn":"Covering "+player(s.turn).name):player(s.turn).name+" in command";
    bar.dataset.online=String(a.online);
    bar.textContent=[status,mine?(a.owner?"Host · ":"")+mine.name:"Watching",next,...(s.fog?["Fog of war"]:[])].join("  ·  ");
  }
  function refreshAccess(){
    if(!canEdit())plot=null;
    if(live.info().online&&!canEdit())leaveDisplacedBattle();
    if(active()){saveCampaign();paint();}
    if(box.open&&$("#cp-invite"))showRoom();
  }
  function leaveDisplacedBattle(){
    // A seat can be handed over by the host while an old tab is asleep.
    // Leave its battle without re-submitting the displaced counters.
    if(!Battle.active())return;
    receiving=true;
    try{modal.close();Battle.handle("leave");}finally{receiving=false;}
  }
  function receive(data){
    const previous=s;
    const starting=root.classList.contains("cp-mustering")&&!lobby();
    const reveal=lobby()&&live.info().blind&&live.info().revealed&&root.classList.contains("cp-concealed");
    // A private note or battle counter can advance the room revision while
    // this commander sees exactly the same map. Keep their open report.
    if(fogged()&&!starting&&!lobby()&&!encounter&&!data.encounter&&
        JSON.stringify(previous)===JSON.stringify(data.state)){
      refreshAccess();
      return;
    }
    leaveDisplacedBattle();
    const sharing=box.open&&$("#cp-invite")&&!starting;
    const picking=lobby()&&live.info().seat>=0&&!live.info().ready[live.info().seat]&&$("#cp-army-choice");
    if(Array.isArray(data.state.sight)&&!sharing){
      box.close();box.replaceChildren();
    }else if(starting||reveal||box.open&&!sharing&&!picking&&box.querySelector("button[type=submit]"))box.close();
    s=data.state;encounter=data.encounter||null;plot=null;past=[];future=[];
    if(fogged()&&previous.viewer!==s.viewer){
      unitFilter="all";page=0;
      selected=world(data.selected)?.id||player(s.turn).home;
      $("#toast").hidden=true;
    }
    if(starting){deploying=false;page=0;selected=world(data.selected)?.id||player(s.turn).home;notice("Campaign started. "+player(s.turn).name+" has command.");}
    if(reveal||!world(selected)||previous.turn!==s.turn&&canEdit())
      selected=world(data.selected)?.id||player(s.turn).home;
    saveCampaign();paint(starting||reveal);
    if(reveal){
      $("#cp-panel").scrollTop=0;$("#cp-layout").scrollTop=0;
      notice(fogged()?"Deployments locked. Only local contacts are visible.":"All deployments revealed. Orders are locked.");
      return;
    }
    if(sharing)showRoom();
    if(lobby()||fogged())return;
    const moved=s.fleets.find(f=>previous.fleets.some(old=>old.id===f.id&&f.world!==old.world));
    if(moved)map?.travel?.(previous.fleets.find(f=>f.id===moved.id).world,moved.world,player(moved.player).color);
  }
  function closedRoom(message){
    const hidden=concealed()||fogged();
    if(hidden)leaveDisplacedBattle();
    stopLive();
    try{CampaignLive.bind(id,null);}catch{}
    if(hidden){
      const wasFog=fogged();
      // A partial board must never be offered as a playable offline copy.
      try{localStorage.removeItem(prefix+id);}catch{}
      memory.delete(id);home=true;showHome();
      prompt("Live play ended",msg(wasFog?"The room has closed. Your army lists are still in the builder.":"The room closed before deployment was revealed. Your saved army lists are still in the builder.")+button("dismiss","Return to campaigns","back","",primary));
      return;
    }
    if(Battle.active()){modal.close();Battle.handle("leave");}
    box.close();saveCampaign();paint();
    prompt("Live play ended",help(message)+msg("Your copy is now local. Continue here or export a backup.")+button("dismiss","Return to map","back","",primary));
  }
  const limitField=(state,key)=>num("Points limit per player",key,state.pointsLimit||0,0,999999)+
    msg("0 means unlimited. Equipment and reserves count toward the limit. "+label("Warbands","Fleets")+" have no points cost.");
  const limitLabel=state=>state.pointsLimit?fmt(state.pointsLimit)+" pts per player":"No points limit";
  // Scenarios such as The Vesper Run open on the map without a Forces tab.
  function roomZones(state){
    return flag(startingAreas(),regionIcon())+msg(realm()?"Choose where each army may muster. Warbands and regiments outside the area move to an allowed province.":"Expand a player to change their starting planets. Fleets and troops outside the area move to an allowed world.")+
      state.players.map((p,i)=>{
        const worlds=CampaignMuster.allowed(state,i);
        return `<details class="cp-room-zone"><summary>${team(p)} · <span>${worlds.length===state.worlds.length?label("All provinces","All worlds"):worlds.map(w=>esc(w.name)).join(", ")}</span></summary>
          ${state.worlds.map(w=>state.mode==="defence"&&state.defender===p.id&&state.capital===w.id?
            `<input type="hidden" name="area-${i}" value="${esc(w.id)}">${msg(w.name+" · Required capital")}`:
            check(w.name,"area-"+i,w.id,worlds.includes(w))).join("")}
        </details>`;
      }).join("");
  }
  function startSharing(){
    if(live){showRoom();return;}
    if(localBoard)fail("Invite friends from a new campaign setup.");
    const initial=draft?{format,state:initialState(),selected,at:Date.now(),encounter:null}:pack();
    const setupRoom=!encounter&&CampaignMuster.fresh(initial.state);
    prompt("Invite friends",flag("Live campaign","share")+
      help(setupRoom?"Deployments stay private until everyone is ready. The final Ready locks all forces. Select fog below to limit enemy visibility during play.":
        "Play is underway. Friends can take command of the armies on this map. To bring new lists, create a new campaign.")+
      (setupRoom?limitField(initial.state,"roomLimit")+fogSetting(initial.state,"roomFog")+
        msg("For fog games the room service processes positions, orders and journals. Equipment and Battle Mode counters stay encrypted. Reconnect to play. Full-map exports are disabled."):"")+
      (setupRoom?roomZones(initial.state):"")+
      msg("Anyone with this link can watch and take an open army. Share it only with people you trust.")+
      flag("Lists shared with the room","shield")+
      initial.state.players.map((p,i)=>`<div class="cp-line"><b>${team(p)}</b><span>${esc(p.roster.name)} · ${fmt(CampaignMuster.points(initial.state,i))} pts</span></div>`).join("")+
      (setupRoom?msg("Armies above the limit must be replaced before play, including those in open seats."):"")+
      select("Your army","seat",s.players.map((p,i)=>option(i,p.name,draft?0:currentSeat())).join(""))+
      msg("Only this campaign is shared. Your books stay on this device. Rooms expire after 30 days without a saved change."),
      setupRoom?"Create lobby":"Create live room",(v,form)=>{
        const data=structuredClone(initial);
        if(setupRoom){
          data.state.pointsLimit=Number(v.roomLimit);
          data.state.fog=!!v.roomFog;
          for(const [i,p] of data.state.players.entries()){
            const ids=form.getAll("area-"+i);
            if(!ids.length)fail("Choose at least one starting "+label("province","planet")+" for "+p.name+".");
            if(ids.length===data.state.worlds.length)delete p.deployWorlds;
            else p.deployWorlds=ids;
            CampaignMuster.restrict(data.state,i);
          }
        }
        validate(data);
        connectRoom(CampaignLive.invite(),+v.seat,data,setupRoom);
      });
    box.querySelectorAll(".cp-room-zone").forEach((area,i)=>{
      area.onchange=()=>{
        const ids=new FormData(box.querySelector("form")).getAll("area-"+i);
        area.querySelector("summary span").textContent=ids.length===s.worlds.length?label("All provinces","All worlds"):
          ids.map(id=>world(id).name).join(", ")||label("Select a province","Select a planet");
      };
    });
  }
  async function connectRoom(code,seat,initial,setupRoom=false){
    if(connecting)return;
    beforeSwitch();
    const creating=seat!==undefined;
    connecting=true;
    prompt(creating?"Creating room":"Joining room",msg("Connecting to the live campaign…"));
    box.querySelector("button").hidden=true;
    let connection;
    try{
      connection=CampaignLive.connect(code,{validate,receive,muster:(base,choices)=>CampaignMuster.apply(db,base,choices),
        access:refreshAccess,status:roomStatus,warn:notice,closed:closedRoom});
      const data=await connection.start(initial,seat,setupRoom);
      // A concealed lobby is an incomplete board. Keep an existing local
      // scenario intact if the host later closes the room before reveal.
      const key=creating?(setupRoom?uid():id||uid()):CampaignLive.local(code)||uid();
      CampaignLive.bind(key,code);
      stopLive();live=connection;
      const fromDraft=creating&&draft;
      restore(data,key,true,true);
      if(fromDraft)clearDraft();
      past=[];future=[];
      home=false;
      $("#toast").hidden=true;
      saveCampaign();hideHits();mount();
      if(creating||!lobby()&&live.info().seat<0)showRoom();
    }catch(err){
      connection?.stop();
      if(live===connection)live=null;
      const key=CampaignLive.valid(code)&&CampaignLive.local(code);
      const copy=key&&allSaves().find(([k,d])=>k===key&&!d.membership?.concealed&&!d.membership?.fog);
      if(err.kind==="closed"&&key)try{
        CampaignLive.bind(key,null);
        if(!copy){localStorage.removeItem(prefix+key);memory.delete(key);if(home)showHome();}
      }catch{}
      prompt("Room unavailable",help(err.message)+
        (copy?button("local-copy","Open a separate local copy","folder",key,"cp-wide"):"")+
        button("dismiss","Go back"),err.kind==="network"?"Retry":"",()=>connectRoom(code,seat,initial,setupRoom));
    }finally{connecting=false;}
  }
  box.addEventListener("cancel",e=>{if(connecting||root.classList.contains("cp-pass"))e.preventDefault();});
  function showRoom(){
    if(!live)return;
    const a=live.info(),link=CampaignLive.link(game,a.code);
    const seats=s.players.map((p,i)=>{
      const mine=a.seat===i,taken=a.taken[i],locked=!!encounter&&currentSeat()===i;
      let act="";
      if(taken&&mine!==a.owner)act=button("release",mine?"Leave army":"Free seat","",i);
      if(!taken&&a.seat<0&&!locked)act=button("claim","Command","flag",i,"primary");
      const state=mine?a.owner?"You · Host":"You":taken?"Taken":locked?"In battle":"Open";
      return `<div class="cp-line cp-seat"><div><b>${team(p)}</b><small>${state}</small></div>${act}</div>`;
    }).join("");
    prompt(a.lobby?"Invite friends":"Live room",flag(s.name,regionIcon())+
      `<label>Private invitation<input id="cp-invite" value="${esc(link)}" readonly></label>`+
      actionBar(button("copy-invite","Copy link","copy","","primary"),navigator.share?button("send-invite","Share…","share"):"")+
      msg("Anyone with this link can watch and claim an open army. Your seat stays in this browser.")+
      (s.fog?help(fogRule())+msg("The room service resolves orders. Your device receives only your contacts. Watchers see no forces."):"")+
      (a.lobby?help(limitLabel(s)+". "+(a.blind?(a.revealed?"Orders are locked. New arrivals can watch until launch.":
        "Deployments stay private until the last Ready. The host can cover open seats once all seated players are ready."):
        "This earlier lobby uses shared deployment. Start a new campaign to deploy privately.")):
        seats+help(a.owner?"You can play for unclaimed armies. Free a seat to hand it to another device.":a.seat<0?"Choose an open army or watch the battle.":"You issue orders on your turn. Leave your army to switch devices."))+
      button("dismiss",a.lobby?"Return to lobby":a.seat<0?"Watch campaign":"Return to map","back","",primary)+
      (a.owner?button("close-room","Close room for everyone","","","cp-wide"):"")+
      msg("Rooms expire after 30 days without an update. "+(s.fog?"Fog rooms require a connection. Keep the invitation to rejoin.":concealed()?"Offline copies become available after reveal.":"Export a campaign file for an offline backup.")));
    $("#cp-invite").onclick=e=>e.target.select();
  }
  async function shareLink(native){
    const input=$("#cp-invite");
    try{
      if(native)await navigator.share({title:s.name,url:input.value});
      else{
        await navigator.clipboard.writeText(input.value);
        $("#cp-error").textContent="Link copied. Send it to your players.";
      }
    }catch(e){
      if(e.name==="AbortError")return;
      input.focus();input.select();problem(Error("Copy the selected invitation link."));
    }
  }
  async function manageRoom(op,key){
    const room=live;
    if(!room)return;
    try{await room.manage(op,+key);}
    catch(err){if(live===room)problem(err);}
  }
  async function submitArmy(selection){
    if(!lobby())fail("This campaign has already started.");
    const room=live,a=room.info();
    if(!a.online||a.seat<0)fail("Reconnect and claim an army first.");
    if(a.ready[a.seat])fail("Select Unready before changing your army.");
    // Enforce the same sharing boundary for saved and imported lists.
    const pick=selection.keep?{keep:true}:{roster:CampaignMuster.prepare(db,game,selection.roster)};
    // Reviewing the current list should not reset a commander's positions.
    if(a.choice?.deployment&&((pick.keep&&a.choice.keep)||
      (pick.roster&&JSON.stringify(pick.roster)===JSON.stringify(a.choice.roster))))pick.deployment=a.choice.deployment;
    await room.manage("muster",a.seat,{...pick,ready:false});
    if(room!==live||!lobby())return;
    if(live.info().invalid[a.seat])fail("Your army could not deploy. Choose a different list.");
    box.close();showDeployment(true);
  }
  function showDeployment(on){
    const a=live?.info();
    if(!a?.lobby||a.seat<0||on&&(a.ready[a.seat]||a.invalid[a.seat]))return;
    deploying=on;
    paint(true);
    $("#cp-panel").scrollTop=0;$("#cp-layout").scrollTop=0;
  }
  async function deploymentAction(action,key,value){
    const room=live,a=room?.info();
    if(!a?.lobby||a.seat<0||a.sending)return;
    const i=a.seat;
    try{
      if(!a.online)fail("Reconnect to arrange your deployment.");
      if(a.ready[i]!== (action==="unready"))fail("Your readiness changed. Review your deployment.");
      const next={...(a.choice||{keep:true}),ready:action==="ready"};
      if(next.ready){
        const reason=CampaignMuster.problem(s,i);
        if(reason)fail(reason);
      }else if(action!=="unready"){
        if(!deploying)fail("Open your deployment first.");
        next.deployment=rosterRoom.move(s,a,selected,action,key,value);
      }
      const update=room.manage("muster",i,next);
      roomStatus();renderLobby();
      await update;
      if(live!==room||!lobby())return;
      if(next.ready||action==="unready")showDeployment(false);
    }catch(err){
      if(live===room){paint();problem(err);}
    }
  }
  const mayLaunch=a=>a.owner&&a.online&&!a.sending&&a.revealed&&a.taken.every((t,i)=>
    (!t||a.ready[i])&&!a.invalid[i]&&(fogged()||!CampaignMuster.problem(s,i)));
  const canCover=a=>a.owner&&a.blind&&!a.revealed&&a.taken.includes(false)&&
    a.taken.every((taken,i)=>taken?a.ready[i]:!s.pointsLimit||CampaignMuster.points(s,i)<=s.pointsLimit);
  function coverSeats(){
    const a=live?.info();
    if(!a?.lobby||!canCover(a)||a.sending||!a.online)return;
    const open=s.players.filter((p,i)=>!a.taken[i]);
    prompt("Cover open seats?",help(s.fog?"Lock all deployments with fog of war? Open armies can still change hands after launch.":"This reveals and locks every deployment now. New arrivals can take over an open army after launch.")+
      msg("You will command the original starting forces for these seats.")+
      open.map(p=>`<div class="cp-line"><b>${team(p)}</b><span>${esc(p.roster.name)}</span></div>`).join(""),
      s.fog?"Lock deployments":"Reveal and lock",()=>{
        if(!lobby()||a.rev!==live.info().rev||!canCover(live.info()))fail("Review the latest seats first.");
        live.manage("reveal",a.seat).catch(problem);
      });
  }
  function launchRoom(){
    const a=live.info();
    if(!mayLaunch(a))fail("Check all deployments and wait for every player to be ready.");
    const n=a.taken.filter(t=>!t).length;
    prompt("Begin campaign?",flag(s.name,"flag")+msg(limitLabel(s))+
      (fogged()?help(fogRule()):s.players.map((p,i)=>`<div class="cp-line"><b>${team(p)}</b><strong>${sum(s.units.filter(u=>u.player===p.id))}</strong></div>${msg(p.roster.name+(a.taken[i]?"":" · Open seat"))}`).join(""))+
      (n?help("You will command "+n+" open "+(n===1?"army":"armies")+" until a friend takes over."):"")+
      msg("Starting locks the lists and deployments. Friends who join later can still take an open seat or watch."),"Begin campaign",()=>{
        if(!lobby()||a.rev!==live.info().rev||!mayLaunch(live.info()))fail("Review the latest armies before starting.");
        const start=pack();
        start.state=structuredClone(s);
        start.state.log.push({player:s.turn,round:1,text:"Armies confirmed. "+player(s.turn).name+" has the first turn."});
        live.manage("launch",a.seat,start).catch(problem);
      });
  }
  function buildRoster(){
    if(!lobby()||live.info().seat<0)return;
    beforeSwitch();
    const saved=id;
    leave();
    const link=$("#campaign-open");
    link.dataset.action="return-lobby";link.title="Return to lobby";link.dataset.roomSave=saved;
    link.querySelector("span").textContent="Return to lobby";
    notice(limitLabel(s)+". Build or import a roster, then return to the lobby to choose it.");
  }
  function resetLink(){
    const link=$("#campaign-open");
    link.dataset.action="campaign";link.title="Campaign mode";delete link.dataset.roomSave;
    link.querySelector("span").textContent="Campaign";
  }
  function returnLobby(){
    const key=$("#campaign-open").dataset.roomSave;
    resetLink();showHome();
    loadSave(key);
  }
  function renderLobby(){
    const a=live.info(),i=a.seat,busy=a.sending||!a.online;
    if(i<0||a.ready[i]||a.invalid[i])deploying=false;
    const count=a.taken.filter(Boolean).length;
    const title=a.blind?(a.revealed?a.fog?"Fog of war":"Orders revealed":"Private deployment"):deploying?"Deployment":"Army setup";
    $("#cp-strip").innerHTML=flag(title,"shield")+"<span>"+a.ready.filter(Boolean).length+" / "+count+" ready</span>";
    $("#cp-tabs").innerHTML="";
    const panel=$("#cp-panel"),scroll=panel.scrollTop;
    panel.innerHTML=deploying?rosterRoom.deploy(s,a,selected):rosterRoom.panel(s,a);
    panel.scrollTop=scroll;
    const footer=$("#cp-foot");
    if(a.blind&&a.revealed){
      footer.innerHTML=a.owner?button("launch-room","Begin campaign","flag","",primary,!mayLaunch(a)):
        '<span role="status">Waiting for the host to start</span>';
    }else if(i<0){
      footer.innerHTML=button("share-room","Invite friends","share","","cp-wide");
    }else if(a.ready[i]){
      footer.innerHTML=button("unready","Unready","edit","",a.owner?"":"cp-wide",busy)+
        (canCover(a)?button("reveal-room","Cover open seats","eye","","primary",busy):
          a.owner&&!a.blind?button("launch-room","Begin campaign","flag","","primary",!mayLaunch(a)):"");
    }else{
      const reason=CampaignMuster.problem(s,i);
      footer.innerHTML=(deploying?button("back-lobby","Lobby","back","","",a.sending):
        button("pick-army",a.chosen[i]?"Change army":"Choose army","shield","","",busy))+
        button("ready","Ready","check","","primary",reason||busy||a.invalid[i]);
    }
  }
  function initialState(){
    const players=s.players.map(p=>({...p,omitted:s.units.filter(u=>u.player===p.id&&u.omitted).map(u=>u.source)}));
    const state=S.create({...s,players,units:s.units.filter(u=>!u.omitted)});
    validate({format,state});
    return state;
  }
  function battleProgress(){
    const b=encounter?.saved?.state;
    if(!b)return "";
    return msg("Round "+b.round+" · "+b.phase+" · "+b.score.own+" – "+b.score.enemy+" VP")+
      (b.log?.length?msg(b.log.at(-1).text||""):"");
  }
  function restore(data,key,keepDraft=false,remote=false){
    validate(data,remote&&live?.info().fog);
    home=false;
    localBoard=null;
    id=key;s=data.state;encounter=data.encounter||null;
    if(!remote&&s.fog)localView(s);
    selected=encounter?.world||(world(data.selected)?data.selected:player(s.turn).home);
    page=0;draft=false;past=[];future=[];unitFilter="all";
    if(!keepDraft)clearDraft();
  }
  function starterScenario(){
    beforeSwitch();
    const c=D.preset(db,game,null,true);
    H.defaults(c);
    c.name=label("The Siege of Greyford","The Vesper Run");c.actions=6;c.roundLimit=6;c.target=15;
    c.fleets[1].world="w3";
    c.links.push(["w1","w3"]);
    c.worlds[1].site="forge";c.worlds[2].site="shrine";
    const ours=c.units.filter(u=>u.player==="p0"),theirs=c.units.filter(u=>u.player==="p1");
    const bearer=ours.find(u=>u.name==="Conscripts")||ours[1],reserve=ours.at(-1);
    reserve.reserve=true;theirs.at(-1).reserve=true;
    c.worlds[2].relic=label("Banner of the White Hart","Banner of the Ninth");c.worlds[2].bearer=bearer.id;
    D.place(theirs[1],null,c.fleets[1].id);
    const briefing=realm()?[
      "The Ashen Host has taken Greyford. Your Gilded Lances hold the field outside its walls. Order a siege bombardment before the enemy returns from Thornhold.",
      "Deploy "+bearer.name+" with the Banner of the White Hart. Challenge the garrison for the smithy. The banner grants +1 Leadership on morale checks.",
      "Send for your "+reserve.name+" through Reinforcements. The smithy saves 1 RP once secured and supplied. Guard the road from Highmarch until the supply train arrives.",
      "Score 15 VP or lead after six rounds. An enemy warband in the field can cut your supply line."
    ]:[
      "Resolute has slipped through the cordon. Hold orbit over Vesper. Call an orbital strike before Nightfall returns from Morholt.",
      "Land "+bearer.name+" with the Banner of the Ninth, then fight for the forge. Use Morale check in Battle Mode for +1 Leadership.",
      "Dispatch "+reserve.name+" from Reinforcements. Taking the forge first saves 1 RP. Keep the route open until the convoy arrives.",
      "Score 15 VP or lead after six rounds. Your opponent can blockade the forge to interrupt deliveries."
    ];
    prompt(c.name,flag(label("Ready to play · Conquest","Ready to play · Planetary conquest"),regionIcon())+
      help(c.players[0].name+" vs "+c.players[1].name)+
      briefing.map((text,i)=>msg((i+1)+" · "+text)).join("")+
      msg("Starts a separate campaign with two starter armies. Your roster and saved games stay intact."),
      "Start "+c.name,()=>{
        beforeSwitch();
        const state=S.create(c);
        for(const text of briefing)state.log.push({round:1,player:state.turn,text});
        restore({state,format,selected:"w1"},uid(),true);
        stopLive();saveCampaign();hideHits();mount();
      });
  }
  const editionNames={fifth:"40K · 5th Edition",hh:"Horus Heresy",tow:"The Old World"};
  function pendingDraft(){
    try{
      const data=JSON.parse(sessionStorage.getItem(prefix+"setup."+game));
      return data?.s?.game===game?data:null;
    }catch{return null;}
  }
  function continueDraft(){
    const pending=pendingDraft();
    if(!pending){setup();mount();return;}
    localBoard=null;
    ({s,layout,routes,selected,commander,page}=pending);
    id=null;draft=true;encounter=null;past=[];future=[];
    mount();
  }
  function showHome(){
    beforeSwitch();
    if(active()&&!home)saveCampaign();
    stopLive();box.close();map?.destroy();map=null;hideHits();
    home=true;localBoard=null;s=null;id=null;draft=false;encounter=null;plot=null;past=[];future=[];
    session(true);resetLink();
    document.body.classList.add("cp-open");root.hidden=false;
    root.className="cp-landing";document.title="Campaigns · Armies of Heresy";
    const pending=pendingDraft(),saves=allSaves(true);
    const row=([key,d])=>{
      const c=d.state,shared=!!CampaignLive.saved(key),m=shared&&d.membership;
      const role=m?(m.owner?"Host":m.seat>=0?"Commander":"Watching"):"";
      const name=m&&m.seat>=0?c.players?.[m.seat]?.name:"";
      const phase=m?.lobby?"Lobby":c.winner?"Complete":"Round "+c.round;
      const details=[editionNames[c.game],phase,c.fog?"Fog of war":"",role,name].filter(Boolean).join(" · ");
      return `<article class="ch-save">
        <button type="button" data-cp="load" data-v="${esc(key)}">
          <span class="ch-mark">${icon(shared?"share":"flag")}</span>
          <span><b>${esc(c.name)}</b><small>${esc(details)}</small></span>
          <span class="ch-open">${shared?"Rejoin":"Resume"}</span>
        </button>${tool("delete","Remove from this device","trash",key)}</article>`;
    };
    root.innerHTML=`<div id="cp-home">
      <div class="ch-bar">${button("exit","Army builder","back")}<span>${realm()?icon("crown"):'<img src="assets/seal.svg" alt="">'}Armies of Heresy</span></div>
      <div class="ch-main"><section class="ch-hero">
        <small>${icon(regionIcon())} ${esc(games[game])}</small><h1>Campaigns</h1>
          <p>${label("Muster your warbands, guard the mountain passes and lay siege to rival strongholds.","Call your allies, choose your armies and take command of a star system.")}</p>
          ${saves.length||pending?button("saved","Your campaigns","folder","","ch-jump"):""}
      </section>
      <div class="ch-grid"><section class="ch-start"><h2>${icon(regionIcon())} Campaign setup</h2>
        <label>Game system<select name="cp-edition">${Object.keys(editionNames).map(k=>option(k,games[k],game)).join("")}</select></label>
        ${button("new","New campaign","plus","","primary")}
        ${button("join","Join with an invite link","share")}
        <p>New campaigns include two armies. Customise them, or invite friends to bring their own lists.</p>
        <h3>First time playing?</h3>
        ${button("vesper",label("Play The Siege of Greyford","Play The Vesper Run"),"swords")}
        <p>Try a short scenario with the forces in position and a guided opening turn.</p>
      </section>
      <section class="ch-saves"><div class="ch-bar"><h2>${icon("folder")} Your campaigns</h2>
        ${button("import","Import","folder")}</div>
        ${pending?`<button type="button" class="ch-draft" data-cp="continue-draft">${icon("edit")}<span>Continue setup<small>${esc(pending.s.name)}</small></span></button>`:""}
        ${saves.length?saves.map(row).join(""):`<div class="ch-empty">${icon("flag")}<h3>No saved campaigns yet</h3>
          <p>Start a campaign or open a friend’s invitation. Your campaigns and live rooms will appear here.</p></div>`}
        <p>Saved in this browser. Keep your private link to join from another device.</p>
      </section></div></div></div>`;
    $("#cp-home [data-cp=new]").focus({preventScroll:true});
  }
  async function changeEdition(next){
    if(!Object.hasOwn(games,next))fail("Choose a supported edition.");
    if(next!==game){
      await switchGame(next,null,true);
      if(game!==next)fail("Unable to load that edition. Reconnect and try again.");
    }
  }
  async function fromHome(next,after){
    if(changing)return;
    changing=true;
    try{await changeEdition(next);after();}
    catch(err){problem(err);}
    finally{changing=false;}
  }
  function joinLink(){
    prompt("Join a campaign",msg("Paste the private link your friend sent. It opens the correct edition automatically.")+
      '<label>Invite link<input name="invite" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>',
      "Join campaign",v=>{
        let url;
        try{url=new URL(v.invite.trim());}catch{}
        const code=url&&new URLSearchParams(url.hash.slice(1)).get("room"),edition=url?.searchParams.get("campaign");
        if(!CampaignLive.valid(code)||!Object.hasOwn(games,edition)||url.origin!==new URL(CampaignLive.link(edition,code)).origin)
          fail("Paste a full campaign invitation including the #room part.");
        fromHome(edition,()=>{showHome();connectRoom(code);});
      });
  }
  function loadSave(key,copy=false){
    const data=allSaves(true).find(([k])=>key===k)?.[1];
    if(!data){problem(Error("Campaign no longer available."));return;}
    beforeSwitch();
    fromHome(data.state.game,()=>{
      const code=CampaignLive.saved(key);
      if(!copy&&code){connectRoom(code);return;}
      if(data.membership?.fog)fail("Reconnect to the room for your current map.");
      if(data.membership?.concealed)fail("Reconnect to the room to finish private deployment.");
      restore(data,copy?uid():key,true);stopLive();
      if(copy)s.name=s.name.slice(0,148)+" (offline)";
      saveCampaign();mount();
    });
  }
  function open(opening=false){
    if(active()||Battle.active()||connecting)return;
    const invite=CampaignLive.invitation();
    showHome();
    if(invite!==null){connectRoom(invite);return;}
    if(opening){starterScenario();return;}
  }
  function reopen(){
    let current,key;
    try{current=sessionStorage.getItem(activeKey);key=sessionStorage.getItem(activeKey+".id");}catch{}
    if(current!==game||Battle.active())return;
    showHome();
    if(key==="home")return;
    if(key)loadSave(key);
    else if(pendingDraft())continueDraft();
  }
  function mount(){
    home=false;plot=null;
    box.close();map?.destroy();
    document.body.classList.add("cp-open");
    root.hidden=false;
    root.className="";
    root.innerHTML=`<div id="cp-head"></div><div id="cp-live" role="status" hidden></div><div id="cp-layout">
      <div id="cp-atlas"><div id="cp-strip"></div>
        <div id="cp-chart">
          <canvas tabindex="0" aria-label="${label("Interactive realm map. Drag to pan or select a province from the list.","Interactive 3D system. Drag or use arrow keys to rotate. Use the planet list to select a world.")}"></canvas>
          <div class="cp-tools">${tool("out","Zoom out","minus")}${tool("in","Zoom in","plus")}${tool("fit","Reset view","aim")}${tool("full","Expand or restore map","expand")}</div>
        </div>
        <div id="cp-rail"></div>
      </div>
      <div id="cp-console">
        <div id="cp-tabs"></div><div id="cp-panel" class="scroll cp-content"></div><div id="cp-foot"></div>
      </div></div>`;
    map=(realm()?CampaignRealm:CampaignMap).mount($("#cp-chart canvas"),selectPiece,orders);
    session(true);paint(true);
    $("#cp-head button").focus({preventScroll:true});
    if(localBoard&&!encounter)handoff();
  }
  function hide(){
    $("#toast").hidden=true;
    box.close();map?.destroy();map=null;root.hidden=true;root.replaceChildren();
    document.body.classList.remove("cp-open");document.title=army.name+" · Armies of Heresy";
  }
  function leave(){
    beforeSwitch();saveCampaign();stopLive();hide();session(false);$("#campaign-open").focus();
  }
  function library(){
    const saves=allSaves();
    prompt("Campaigns",flag(games[game],regionIcon())+msg(draft?"Set up the map and invite friends to choose their own armies.":fogged()?
      (live?"Reconnect to this room for your current contacts. Only your journal can be exported.":"Pass the device between turns. The full game stays on this device."):
      "Live campaigns reconnect when opened. Export a file for a separate offline copy.")+
      (localBoard?"":button("share-room",live?"Manage live room":"Invite friends","share","",primary))+
      button("home","Campaign setup & saved rooms",regionIcon(),"","cp-wide")+
      saves.map(([k,d])=>`<div class="cp-save">
        <button data-cp="load" data-v="${esc(k)}" type="button"><b>${CampaignLive.saved(k)?"Live · ":""}${esc(d.state.name)}</b>
        <small>${d.state.winner?"Final":"Round "+esc(d.state.round)} · ${esc(d.state.worlds.length)} ${label("provinces","worlds")} · ${new Date(d.at).toLocaleDateString()}</small></button>
        ${tool("delete","Delete campaign","trash",k)}</div>`).join("")+
      (concealed()?msg(s.fog?"Your journal becomes available at launch.":"The map and journal can be exported once deployments are revealed."):draft||lobby()&&fogged()?"":
        (fogged()?"":button("export","Export current campaign","share","",primary))+button("chronicle","Download journal","scroll","","cp-wide"))+
      actionBar(button("new","New campaign","plus"),button("import","Import file","folder"))+
      button("vesper",label("Play The Siege of Greyford","Play The Vesper Run"),regionIcon(),"","cp-wide")+
      msg("Files include army choices, player names, unit records and notes. Keep a backup before clearing browser data."));
  }
  async function importCampaign(file){
    if(!file)return;
    try{
      if(file.size>8_000_000)fail("Keep campaign files under 8 MB.");
      const data=JSON.parse(await file.text());
      beforeSwitch();
      if(home&&data?.format===format&&Object.hasOwn(games,data.state?.game)&&data.state.game!==game){
        changing=true;
        try{await changeEdition(data.state.game);showHome();}
        finally{changing=false;}
      }
      restore(data,uid(),home);stopLive();s.name=s.name.slice(0,148)+" (imported)";
      saveCampaign();mount();notice("Imported as a separate campaign.");
    }catch(err){problem(new Error("Could not import. "+(err instanceof SyntaxError||err instanceof TypeError?"Check the campaign file.":err.message)));}
    finally{$("#cp-import").value="";}
  }
  function selectWorld(key){
    if(!world(key))return;
    if(aiming)return finishAim(key);
    if(plot){
      if(key===selected){plot=null;paint(true);return;}
      if(!S.neighbors(s,selected).includes(key)){
        notice(label("Choose a neighbouring province along a highlighted road.","Choose a linked world along a bright route."));$("#cp-world").value=selected;return;
      }
      const f=fleet(plot),to=world(key),{cost}=T.march(s,to);
      const reason=S.error(s,{type:"move",fleet:f.id,to:key});
      $("#cp-world").value=selected;
      prompt(label("March to ","Move to ")+to.name+"?",flag(f.name+" · "+cost+" AP",forceIcon())+
        msg(world(selected).name+" → "+to.name)+
        (realm()?terrainPanel(to)+(reason?help("You have "+s.ap+" AP left. Choose another road or wait until next turn."):""):"")+
        `<p>${label("Field","Orbit")} · ${orbitLabel(key)}</p><p>${label("Settlement","Surface")} · ${team(player(to.owner))}</p>`+
        msg(s.units.filter(u=>u.fleet===f.id).length+label(" units march with this warband."," units travel with this fleet.")),reason?null:label("Confirm march","Confirm move"),()=>{
          root.classList.remove("cp-full");
          applyOrder({type:"move",fleet:f.id,to:key});
        });
      return;
    }
    selected=key;page=draft?(page===3?3:1):0;
    if(root.classList.contains("cp-full"))root.classList.remove("cp-full");
    paint(true);
    if(draft)saveCampaign();
  }
  // Historical reports are display-only. Never mix them into live unit
  // lists, troop totals, combat options or the movement planner.
  const turnNumber=r=>s.players.findIndex(p=>p.id===r.turn)+1;
  const recentFirst=(a,b)=>b.round-a.round||turnNumber(b)-turnNumber(a);
  const sightings=()=>fogged()&&s.viewer?s.lastSeen||[]:[];
  const scanAt=id=>fogged()&&s.viewer?s.scans?.find(r=>r.world===id):null;
  function probeSummary(r){
    if(!r)return "";
    const tally=(n,label)=>`<div><b>${n}</b><span>${label}</span></div>`;
    return `<section class="cp-scan">
      <div>${CampaignAtlas.icon("probe",s)} ${label("Scouts","Probe")} · Round ${r.round} · Turn ${turnNumber(r)}</div>
      ${r.fleets||r.ground||r.embarked?
        `<div class="cp-scan-counts">${tally(r.fleets,r.fleets===1?label("Warband","Fleet"):label("Warbands","Fleets"))}${tally(r.ground,realm()?"Garrison":r.ground===1?"Ground unit":"Ground units")}${tally(r.embarked,label("In field","Embarked"))}</div>`:
        "<strong>No enemy forces detected.</strong>"}
      <small>${label("Forces sighted by your scouts","Snapshot at time of launch")}</small>
    </section>`;
  }
  function lastContact(id){
    if(inSight(id))return;
    const reports=sightings().filter(r=>!r.cleared&&r.world===id);
    if(!reports.length)return;
    const latest=reports.sort(recentFirst)[0];
    const fleets=reports.filter(r=>r.kind==="fleet").length;
    return {round:latest.round,turn:turnNumber(latest),commander:player(latest.turn).name,
      fleets,units:reports.length-fleets};
  }
  function contactReports(reports,mode="planet"){
    if(!reports.length)return "";
    const links=mode==="history",scan=mode==="probe";
    const bySite=new Map();
    for(const r of reports.sort(recentFirst)){
      const key=[r.world,r.round,r.turn,r.player,r.cleared].join(":");
      if(!bySite.has(key))bySite.set(key,[]);
      bySite.get(key).push(r);
    }
    const title=scan?label("Sighted forces","Detected forces"):links?"Last known positions":"Last seen";
    return `<section class="cp-sightings" aria-label="${title}">
      ${scan?"":`<h3 class="cp-kicker">${CampaignAtlas.icon("history")}${title}</h3>`}
      ${[...bySite.values()].map(group=>{
        const r=group[0],p=player(r.player);
        const vessels=group.filter(x=>x.kind==="fleet");
        const troops=group.filter(x=>x.kind==="unit");
        const shipIds=new Set(vessels.map(f=>f.id));
        const row=(label,symbol,list)=>list.length?`<div class="cp-sighting-row">
          <b>${icon(symbol)}${esc(label)}</b><span>${list.map(x=>esc(x.name)).join(" · ")}</span></div>`:"";
        return `<article class="cp-sighting" data-cleared="${r.cleared}" data-probe="${scan}">
          ${links?button("go",world(r.world).name,"aim",r.world,"cp-wide"):""}
          ${scan?"":`<strong>Round ${r.round} · Turn ${turnNumber(r)}</strong>
          <small>${esc(player(r.turn).name)} in command</small>`}
          <div class="cp-sighting-side">${team(p)}</div>
          ${row(label("In the field","In orbit"),forceIcon(),vessels)}
          ${vessels.map(f=>row(label("With ","Aboard ")+f.name,"shield",troops.filter(u=>u.fleet===f.id))).join("")}
          ${row(label("Marching","Embarked"),"shield",troops.filter(u=>u.fleet&&!shipIds.has(u.fleet)))}
          ${row(label("At the settlement","On the surface"),"shield",troops.filter(u=>!u.fleet))}
          ${scan?"":`<small>${r.cleared?"Cleared on last check · Historical position":"Unconfirmed · Positions may have changed"}</small>`}
        </article>`;
      }).join("")}</section>`;
  }
  // Derive the piece from the purchased profile, so renaming the unit
  // doesn't change its badge. Never save catalogue data inside a campaign.
  const tokenKinds=new WeakMap();
  function tokenKind(entry){
    const type=entry.report.profiles.map(p=>p.stats?.["Troop Type"]||p.stats?.["Unit Type"]||"").join(" ");
    if(/^(Characters?|HQ|Command|Primarch|Warlord)$/i.test(entry.group))return "commander";
    if(/flyer|flying|jump infantry|jet pack/i.test(type))return "flying";
    if(/artillery|war machine/i.test(type))return "artillery";
    if(/cavalry|chariot|bike/i.test(type))return "cavalry";
    if(/monster|monstrous|behemoth/i.test(type))return "monster";
    if(entry.vehicle||/dreadnought|vehicle|tank|walker/i.test(type))return "armour";
    return "infantry";
  }
  function piece(u){
    const p=player(u.player);
    let kinds=tokenKinds.get(p.roster);
    if(!kinds){
      const cards=BattleUnits.build(db,structuredClone(p.roster));
      kinds=new Map(cards.map(e=>[e.id,tokenKind(e)]));
      tokenKinds.set(p.roster,kinds);
    }
    return {id:u.id,name:u.name,kind:kinds.get(u.source)||"infantry",color:p.color,remaining:u.remaining,max:u.max};
  }
  let pieces=new Map();
  function orderContext(){
    if(!s||home||plot)return {s};
    if(draft){
      return {s,setup:true,draft:true,side:page===3?commander:null,zone:zoneWorlds(player(commander)).map(w=>w.id)};
    }
    if(lobby()){
      const a=live.info(),i=a.seat;
      const allowed=deploying&&i>=0&&a.online&&!a.sending&&!a.ready[i]&&!a.revealed&&!a.invalid[i];
      return {s,setup:true,side:allowed?s.players[i].id:null,
        zone:allowed?CampaignMuster.allowed(s,i).map(w=>w.id):[]};
    }
    return {s,side:editable()&&s.ap>0?s.turn:null};
  }
  function placePiece(a){
    const c=orderContext();
    if(!c.setup||!c.side||!c.zone.includes(a.to))fail("Choose a starting area for this army.");
    const u=squad(a.unit),f=fleet(a.fleet),recipient=fleet(a.target);
    const group=a.type==="place-fleet";
    if((group?f:u)?.player!==c.side)fail("Choose one of your own pieces.");
    if(a.type==="place-with"&&(recipient?.player!==c.side||recipient.world!==a.to))fail("Choose a group at the destination.");
    if(!draft){
      box.close();selected=a.to;
      deploymentAction(group?"place-fleet":"place-unit",group?f.id:u.id,
        group?a.to:a.type==="place-with"?"fleet/"+recipient.id:"world/"+a.to);
      return;
    }
    if(group)f.world=a.to;
    else{
      let target=recipient;
      if(a.type==="place-split"){
        const n=s.fleets.filter(x=>x.player===c.side).length;
        if(!realm()||n>=8)fail("Choose an existing warband.");
        target=D.fleet(player(c.side),n);
        target.world=a.to;
        if(a.name)target.name=a.name;
        s.fleets.push(target);
      }
      delete u.reserve;delete u.omitted;
      D.place(u,target?null:a.to,target?.id||null);
    }
    selected=a.to;cleanBearers();saveCampaign();box.close();paint(true);
    notice((group?f.name:u.name)+" deployed at "+world(a.to).name+".");
  }
  function aimPiece(order){
    box.close();aiming=order;
    $("#cp-layout").scrollTop=0;
    map.reset();map.preview(order.plan);
    $("#cp-strip").innerHTML=`<strong>${esc(order.plan.name)} · Choose a destination</strong>${button("cancel-aim","Cancel","close")}`;
    const panel=$("#cp-panel"),c=orderContext();
    panel.innerHTML=flag(c.setup?"Deployment":"Map order","aim")+"<h2>"+esc(order.plan.name)+"</h2>"+
      msg("Tap a highlighted location on the map or choose one below. Review the order before confirming.")+
      order.plan.targets.map(t=>`<button type="button" class="cp-unit" data-cp="aim-to" data-v="${t.id}">
        <span><b>${esc(world(t.id).name)}</b><small>${t.id===order.from?"Current location":esc(t.label)}</small></span>
        <strong>${t.enabled?"Review":"Check limits"}</strong>${icon("next")}</button>`).join("")+
      button("cancel-aim","Cancel","back","","cp-wide");
    panel.scrollTop=0;
    $("#cp-strip button").focus({preventScroll:true});
  }
  function finishAim(id,target){
    const pending=aiming;
    aiming=null;map.preview(null);paint();
    if(pending&&id)orders.drop(pending.from,pending.id,id,target);
  }
  function pieceLocation(key){
    return key.startsWith("@")?fleet(key.slice(1))?.world:located(squad(key));
  }
  function startAim(key){orders.start(pieceLocation(key),key);}
  function formationOrder(id,mode,pieceId){
    const f=fleet(id);
    const u=pieceId?squad(pieceId):s.units.find(x=>x.fleet===id&&x.remaining&&!x.omitted&&!x.reserve);
    orders.drop(f.world,u?.id||"@"+id,f.world,null,mode);
  }
  function tokenList(id,expanded=false){
    const list=pieces.get(id)||[];
    if(!list.length)return "";
    return `<div class="cp-token-list${expanded?" cp-token-stack":""}">${list.map(t=>{
      const u=squad(t.id),where=u.fleet?fleet(u.fleet).name:label("Garrison","Surface");
      const desc=player(u.player).name+" · "+where+" · "+t.name+" · "+t.remaining+"/"+t.max;
      return `<button type="button" class="cp-unit cp-piece" data-cp="${draft||lobby()?"aim-piece":"inspect"}" data-v="${esc(t.id)}"${!expanded&&t.draggable?' data-grip="'+esc(t.id)+'"':""} style="--team:${t.color}" title="${esc(desc)}" aria-label="${esc(desc)}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${CampaignPieces.path(t.kind,realm())}"/></svg>
        <span><b>${esc(t.name)}</b><small>${expanded?esc(player(u.player).name)+" · ":""}${esc(where)}</small></span>
        <strong>${t.remaining}/${t.max}</strong></button>`;
    }).join("")}</div>`;
  }
  function selectPiece(id,token){
    if(aiming)return finishAim(id,token);
    if(!token||plot)return selectWorld(id);
    if(box.open||!inSight(id)||resolving)return;
    const list=pieces.get(id);
    if(!list?.length)return;
    if(draft||lobby()){
      if(!orderContext().side)return;
      if(token==="stack")prompt("Choose a piece",msg("Select a unit to place it on the map.")+tokenList(id,true));
      else orders.start(id,token);
      return;
    }
    selectWorld(id);
    if(token==="stack")prompt(world(id).name,flag(list.length+label(" regiments"," units"),"shield")+tokenList(id,true));
    else if(list.some(t=>t.id===token))inspect(squad(token));
  }
  function updateMap(){
    cancelDrag();
    const hidden=concealed(),seat=hidden?live.info().seat:-1;
    const own=s.players[seat]?.id,visible=x=>!hidden||x.player===own;
    const troops=s.units.filter(u=>visible(u)&&!u.omitted&&!u.reserve&&u.remaining);
    pieces=new Map(s.worlds.map(w=>[w.id,[]]));
    const c=orderContext();
    if(!plot)for(const u of troops){
      if(c.setup&&u.player!==c.side)continue;
      const id=located(u);
      if(inSight(id)&&(!u.fleet||fleet(u.fleet)?.hull))pieces.get(id).push({...piece(u),draggable:u.player===c.side});
    }
    const zones=c.setup&&c.side?c.zone:[];
    const destinations=plot?S.neighbors(s,selected):zones;
    const roads=new Map(realm()&&plot?destinations.map(id=>[id,T.march(s,world(id)).cost]):[]);
    map.update({seed:s.seed,star:s.star,selected,links:s.links,destinations,worlds:s.worlds.map(w=>({
      ...w,game:s.game,...(hidden?{site:w.site,relic:s.relics?.some(r=>r.world===w.id)}:ops.mapMeta(s,w)),fog:!inSight(w.id),color:player(w.owner)?.color||null,
      lastSeen:lastContact(w.id),scan:scanAt(w.id),
      tokens:pieces.get(w.id),
      marchCost:roads.get(w.id)??null,affordable:roads.get(w.id)<=s.ap,
      ambush:realm()&&!hidden&&!!T.waiting(s,w.id),
      garrisons:s.players.map(p=>({color:p.color,units:troops.filter(u=>u.world===w.id&&u.player===p.id).length})).filter(x=>x.units),
      ground:troops.filter(u=>u.world===w.id).length,
      fleets:onWorld(w.id).filter(f=>visible(f)&&f.hull).map(f=>({color:player(f.player).color,name:f.name,
        units:s.units.filter(u=>!u.omitted&&!u.reserve&&u.fleet===f.id&&u.remaining>0).length}))
    }))});
  }
  function top(){
    document.title=s.name+" · Campaign";
    $("#cp-head").innerHTML=`${button("exit","Builder","back")}
      <div class="cp-title"><small>${esc(games[game])}${s.pointsLimit?" · "+limitLabel(s):""}</small><h2>${esc(s.name)}</h2></div>
      <div class="cp-tools">${localBoard?"":`<button type="button" data-cp="share-room" title="Invite friends" aria-label="Invite friends">${icon("share")}<span>${live?"Live room":"Invite"}</span></button>`}
      ${draft||live||fogged()?"":tool("undo","Undo last order","undo","",!!encounter||!past.length)+tool("redo","Redo order","redo","",!!encounter||!future.length)}
      ${tool("help","Campaign rules","book")}<button type="button" data-cp="library" aria-label="Campaigns">${icon("folder")}<span>Campaigns</span></button></div>`;
    $("#cp-strip").innerHTML=plot?`<strong>${esc(fleet(plot).name)} · Choose a destination</strong>${button("cancel-move","Cancel","close")}`:draft?
      `${flag(label("Realm preview","System preview"),regionIcon())}<span>${s.worlds.length} ${label("provinces","worlds")} · ${s.players.length} players</span>`:
      `<span><b>Round ${s.round}</b> / ${s.roundLimit}</span>
       <strong>${s.winner?outcome():team(player(s.turn))}</strong><b>${s.winner?"Final":s.ap+" / "+s.actions+" AP"}</b>`;
    $("#cp-rail").innerHTML=`<label>${icon(regionIcon())}<select id="cp-world" aria-label="${label("Select province","Select planet")}">${choices(s.worlds,selected)}</select></label>
      <span>${draft&&page!==3?"Open Deploy to place your army":"Drag a token to move · Tap for orders"}</span>${realm()?seasonButton():""}${button("focus","Locate","aim")}`;
  }
  function paint(reset=false){
    if(!active()||home)return;
    aiming=null;
    root.classList.toggle("cp-mustering",lobby());
    root.classList.toggle("cp-concealed",!!concealed());
    top();roomStatus();updateMap();
    if(lobby()){renderLobby();return;}
    const tabs=draft?[label("Realm","System"),label("Provinces","Worlds"),"Forces","Deploy"]:["Orders","Units","Standings","Journal"];
    $("#cp-tabs").innerHTML=tabs.map((t,i)=>`<button type="button" data-cp="page" data-v="${i}" aria-pressed="${i===page}">${t}</button>`).join("");
    const panel=$("#cp-panel"),scroll=panel.scrollTop;
    panel.innerHTML=(draft?[systemView,worldView,forceView,deployView]:[ordersView,unitsView,scoresView,logView])[page]();
    if(!draft&&s.operations&&page===2)panel.insertAdjacentHTML("beforeend",CampaignAtlas.ledger(s));
    panel.scrollTop=reset?0:scroll;
    $("#cp-foot").innerHTML=plot?button("cancel-move",label("Cancel march","Cancel move"),"back","","cp-wide"):draft?
      button("share-room","Invite friends","share")+button("start","Play locally","flag","","primary"):
      !canEdit()?button("share-room",live.info().seat<0?"Choose army or watch":"Live room","share","",primary):
      encounter?button("resume","Resume battle","swords","",primary):
      s.winner?fogged()?button("page","Final standings","flag","2",primary):button("export","Export campaign","share","",primary):
      `<span>${realm()?s.ap+" AP left":s.ap?`${s.ap} order${s.ap===1?"":"s"} left`:"No orders left"}</span>${button("end","End turn","next","","primary")}`;
    if(reset)$("#cp-layout").scrollTop=0;
  }

  // Setup stays editable until the first order. Roster snapshots retain
  // squad names, gear and costs even if the original army is later deleted.
  function armyCost(i){
    const total=CampaignMuster.points(s,i),over=s.pointsLimit&&total>s.pointsLimit;
    return fmt(total)+" pts"+(over?`<small class="cp-excess">${fmt(total-s.pointsLimit)} over</small>`:"");
  }
  function systemView(){
    return flag("Campaign setup",regionIcon())+
      `<div class="co-start"><b>${s.players.length} armies · ${s.worlds.length} ${label("provinces","worlds")}</b>
        <p>Play locally with the forces below, or invite friends to bring their own lists.</p>
        ${actionBar(button("setup-step","Choose armies","shield","2"),button("setup-step","Deploy on map","aim","3"))}</div>`+
      M.setup(s)+field("Campaign name","name",s.name)+
      limitField(s,"pointsLimit")+
      fogSetting(s,"fog")+
      flag("Armies · Tap to edit","shield")+
      s.players.map((p,i)=>`<button type="button" data-cp="force" data-v="${p.id}" class="cp-unit">${dot(p)}<span>${esc(p.name)}</span><strong>${armyCost(i)}</strong>${icon("edit")}</button>`).join("")+
      flag(label("Realm & seasons","System map"),regionIcon())+
      pair(num(label("Provinces","Worlds"),"count",s.worlds.length,Math.max(3,s.players.length),12),
        realm()?namedMenu("Starting season","star",T.seasons,s.star):menu("Star","star",["gold","blue","white","red"],s.star))+
      (realm()?namedMenu("Season length","seasonLength",{0:"Fixed all campaign",1:"1 round",2:"2 rounds",3:"3 rounds"},s.seasonLength||0)+
        msg(T.weather[s.star]+" "+forecastText())+button("calendar","Seasons & terrain","book","","cp-wide"):"")+
      (realm()?pair(namedMenu("Layout","layout",{spiral:"Frontier",ring:"Circuit"},layout),
        namedMenu("Roads","routes",{web:"Trade roads",ring:"Perimeter",hub:"Crossroads",custom:"Custom"},routes)):
        pair(menu("Layout","layout",["spiral","ring"],layout),menu("Routes","routes",["web","ring","hub","custom"],routes)))+
      `<div class="cp-seed">${num(label("Map seed","System seed"),"seed",s.seed,0,4294967295)}${button("roll","Generate","dice")}</div>`+
      ops.settings(s)+M.settings(s);
  }
  function worldView(){
    const w=world(selected);
    return flag(label("Province settings","Planet settings"),regionIcon())+select(label("Edit province","Edit planet"),"planet",choices(s.worlds,w.id))+
      field(label("Province name","World name"),"wname",w.name,38)+pair(realm()?namedMenu("Terrain","type",D.terrain,w.type):menu("Terrain","type",D.types,w.type),
        select("Controlled by","owner",option("","Neutral",w.owner||"")+choices(s.players,w.owner)))+
      pair(conquest()?num("Victory points","value",w.value,0,20):"",num("Defence bonus","defence",w.defence,0,10))+
      (realm()?terrainPanel(w)+msg("The owner adds the settlement’s defence on top of terrain bonuses."):
        msg("The owner adds defence to its ground score. Terrain changes the planet’s appearance."))+ops.setupWorld(s,w)+
      flag(label("Roads","Route network"),forceIcon())+
      s.worlds.filter(x=>x.id!==w.id).map(x=>check(x.name,"link",x.id,S.neighbors(s,w.id).includes(x.id))).join("")+
      msg(realm()?"March costs depend on the season and the destination. Every province needs a route into the realm.":"Travel costs one order per route. All worlds need a path to the network.")+
      `<details><summary>${label("Position on map","Position in space")}</summary>${(realm()?[["x","West to east"],["y","North to south"]]:[["x","Horizontal"],["y","Orbital plane"],["z","Elevation"]]).map(([key,label])=>
        `<label>${label}<input type="range" min="-1" max="1" step=".01" name="${key}" value="${w[key]}"></label>`).join("")}</details>`;
  }
  function playerPicker(p){
    return select("Player","commander",choices(s.players,p.id));
  }
  const zoneWorlds=p=>CampaignMuster.allowed(s,s.players.indexOf(p));
  function zonePicker(p){
    const list=zoneWorlds(p),allowed=new Set(list.map(w=>w.id));
    const capital=s.mode==="defence"&&p.id===s.defender?s.capital:null;
    return `<section class="cp-zones" aria-label="${startingAreas()}">
      <div>${flag(startingAreas(),regionIcon())}${button("zone-all","Allow all","","","",!p.deployWorlds)}</div>
      <p>${list.length} of ${s.worlds.length} allowed for ${esc(p.name)}. ${label("Both warbands and garrisons must start in this area. Forces outside it move to an allowed province.","Applies to starting orbits and landings. Forces outside the area move to an allowed planet.")}</p>
      ${s.worlds.map(w=>{
        const required=capital===w.id,checked=allowed.has(w.id);
        const name=esc(w.name),only=capital&&!required?"With capital":"Only";
        return `<div class="cp-zone-row">
          <label><input type="checkbox" name="zone" value="${esc(w.id)}"${attr(checked,"checked")}${attr(required||checked&&list.length===1,"disabled")}>
            <span>${name}${required?" · Capital":p.home===w.id?" · Home":""}</span></label>
          <button type="button" data-cp="zone-only" data-v="${esc(w.id)}" aria-label="${only} · ${name}">${only}</button>
        </div>`;
      }).join("")}
      ${capital?msg("The defender must be able to garrison the capital."):""}
    </section>`;
  }
  function syncZones(){
    s.players.forEach((_,i)=>CampaignMuster.restrict(s,i));
  }
  const rosterList=()=>[D.starter(db,game,0),D.starter(db,game,1),...store.lists.filter(r=>r.game===game&&r.units.length)];
  function forceView(){
    const p=player(commander),units=s.units.filter(u=>u.player===p.id);
    const list=rosterList();
    const assigned=s.fleets.filter(f=>f.player===p.id);
    const rosterOptions=list.map((r,i)=>option(i,(i<2?"Starter · ":"")+r.name+(r.key===army.key?" · current":""),-1)).join("");
    return flag("Commanders","shield")+playerPicker(p)+
      `<div class="cp-colour">${field("Player name","pname",p.name,60)}<label>Colour<input type="color" name="color" value="${p.color}"></label></div>`+
      select("Fielded army","roster",option("","In play · "+p.roster.name,"")+rosterOptions)+
      msg(units.length+" units · "+sum(units)+". Choose a saved list or a starter. A new list keeps a single garrison position or "+label("joins the first warband.","boards the first fleet."))+
      select(label("Home province","Home world"),"home",choices(s.worlds.filter(w=>!s.players.some(a=>a!==p&&a.home===w.id)),p.home))+
      msg(realm()?"Rally broken warbands at home. Set initial control under Provinces.":"Home allows emergency refits. Set initial control separately under Worlds.")+
      zonePicker(p)+
      actionBar(s.players.length<Math.min(4,s.worlds.length)?button("add-player","Player","plus"):"",
        s.players.length>2&&p===s.players.at(-1)?button("remove-player","Remove player","trash"):"")+
      flag(label("Warbands","Fleets"),forceIcon())+
      (realm()?msg("Each warband marches as one force. At zero cohesion it breaks and returns home."):"")+
      assigned.map((f,i)=>`<div class="cp-fleet-config">
        ${field(label("Warband ","Fleet ")+(i+1),"ship-"+f.id,f.name,42)}${select(label("Starting province","Starting orbit"),"base-"+f.id,choices(zoneWorlds(p),f.world))}
        ${pair(num(label("Cohesion","Hull"),"max-"+f.id,f.max,1,30),num("Attack","attack-"+f.id,f.attack,0,10),num("Armour","armor-"+f.id,f.armor,0,10))}
        ${i===assigned.length-1&&i?button("remove-fleet",label("Disband warband","Retire fleet"),"trash",f.id):""}</div>`).join("")+
      (assigned.length<8?button("add-fleet",label("Add warband","Add fleet"),"plus","","cp-wide"):"");
  }
  function deployView(){
    const p=player(commander);
    const targets=[...s.fleets.filter(f=>f.player===p.id).map(f=>({id:f.id,name:label("With ","Aboard ")+f.name})),
      ...zoneWorlds(p).map(w=>({id:w.id,name:label("Garrison · ","Surface · ")+w.name}))];
    const units=s.units.filter(u=>u.player===p.id);
    const groups=s.fleets.filter(f=>f.player===p.id);
    const zone=zoneWorlds(p);
    const assigned=units.filter(u=>!u.omitted&&!u.reserve);
    return flag("Initial deployment","flag")+playerPicker(p)+
      `<div class="co-start"><b>${team(p)} · ${assigned.length} deployed</b>
        <p>Drag a token onto a ${label("province","planet")} or tap it, then choose a destination.
        Move a whole ${label("warband","fleet")} using its name below.</p>
        ${groups.map(f=>grip("@"+f.id,f.name,world(f.world).name+" · "+assigned.filter(u=>u.fleet===f.id).length+label(" attached"," aboard"))).join("")}
        ${zone.length<s.worlds.length?msg("Starting areas · "+zone.map(x=>x.name).join(", ")):""}</div>`+
      (realm()?msg("To create a warband, place a regiment and choose New warband. Give it more troops by dropping their tokens onto it."):"")+
      flag(label("Regiments","Units"),"shield")+
      msg((s.operations?"Reserves wait off the map until dispatched. ":"")+"Leave non-combat entries out of the campaign.")+
      select("Move all units to","all",option("","Choose destination…","")+choices(targets,null))+
      units.map(u=>`<div class="cp-deploy">${grip(u.id,u.name,u.max+" strength · "+fmt(u.points)+" pts"+(u.reserve?" · "+L.cost(s,u)+" RP to dispatch":""))}
        ${field("Unit name","unit-"+u.id,u.name,70)}
        ${select("Location","location-"+u.id,option("omit","Leave out of campaign",u.omitted?"omit":"")+
          (s.operations?option("reserve","Campaign reserve",u.reserve?"reserve":""):"")+choices(targets,u.omitted||u.reserve?"":u.world||u.fleet))}</div>`).join("");
  }
  function grip(key,name,detail){
    return `<button type="button" data-grip="${esc(key)}" data-cp="aim-piece" data-v="${esc(key)}" class="cp-unit co-grip">
      ${icon("aim")}<span><b>${esc(name)}</b><small>${esc(detail)}</small></span>${icon("next")}</button>`;
  }
  function cleanBearers(){
    for(const w of s.worlds){
      const u=squad(w.bearer);
      if(!u||u.reserve||u.omitted||w.site!=="shrine")delete w.bearer;
    }
  }
  function setDraft(input){
    const k=input.name,v=input.value.trim(),w=world(selected),p=player(commander);
    if(!input.checkValidity()||!v&&input.required){notice("Please use a value within the indicated range.");paint();return;}
    switch(k){
      case "star":s.star=v;break;
      case "seasonLength":s.seasonLength=+v;break;
      case "fog":s.fog=input.checked;break;
      case "mode":case "defender":case "capital":selected=M.change(s,k,v);break;
      case "name":s.name=v;break;
      case "pointsLimit":
        s.pointsLimit=+v;
        root.querySelectorAll("#cp-panel [data-cp=force] strong").forEach((label,i)=>label.innerHTML=armyCost(i));
        break;
      case "roundLimit":case "target":case "actions":case "bonus":s[k]=+v;break;
      case "attrition":s.attrition=input.checked;break;
      case "operations":
        if(input.checked)H.defaults(s);
        else{
          delete s.operations;
          for(const u of s.units)delete u.reserve;
          for(const x of s.worlds){delete x.site;delete x.relic;delete x.bearer;}
        }
        break;
      case "rp-start":case "rp-income":case "rp-delay":s.operations[k.slice(3)]=+v;break;
      case "site":w.site=v;delete w.relic;delete w.bearer;break;
      case "relic":w.relic=v;break;
      case "bearer":if(v)w.bearer=v;else delete w.bearer;break;
      case "layout":layout=v;D.arrange(s,layout);break;
      case "seed":s.seed=+v;D.arrange(s,layout);break;
      case "routes":routes=v;if(v!=="custom")D.pattern(s,v);else page=1;break;
      case "count":
        if(routes==="custom")routes="web";
        D.resize(s,+v,layout,routes);M.repair(s);if(s.operations)H.defaults(s);if(!world(selected))selected=s.worlds[0].id;break;
      case "planet":selected=v;break;
      case "wname":w.name=v;break;
      case "type":w.type=v;break;
      case "owner":w.owner=v||null;break;
      case "defence":case "value":case "x":case "y":case "z":w[k]=+v;break;
      case "link":
        routes="custom";s.links=s.links.filter(pair=>!(pair.includes(selected)&&pair.includes(v)));
        if(input.checked)s.links.push([selected,v]);
        break;
      case "commander":commander=v;break;
      case "pname":p.name=v;break;
      case "home":p.home=v;break;
      case "zone":{
        const ids=new Set(zoneWorlds(p).map(w=>w.id));
        if(input.checked)ids.add(v);else ids.delete(v);
        if(!ids.size)fail("Choose at least one starting "+label("province","planet")+".");
        if(ids.size===s.worlds.length)delete p.deployWorlds;
        else p.deployWorlds=[...ids];
        break;
      }
      case "color":p.color=v;break;
      case "roster":{
        if(v==="")return;
        const roster=rosterList()[+v];
        const automatic=p.name===p.roster.name;
        const previous=new Set(s.units.filter(u=>u.player===p.id).map(u=>u.id));
        D.muster(db,s,p,roster);
        for(const x of s.worlds)if(previous.has(x.bearer))delete x.bearer;
        if(automatic)p.name=p.roster.name;
        break;
      }
      case "all":if(v)for(const u of s.units.filter(u=>u.player===p.id&&!u.omitted)){
        delete u.reserve;D.place(u,world(v)?v:null,fleet(v)?v:null);
      }break;
      default:{
        const [key,ref]=k.split("-");
        const f=fleet(ref);
        if(key==="unit")squad(ref).name=v;
        if(key==="location"){
          delete squad(ref).reserve;delete squad(ref).omitted;
          if(v==="omit")squad(ref).omitted=true;
          else if(v==="reserve")squad(ref).reserve=true;
          else D.place(squad(ref),world(v)?v:null,fleet(v)?v:null);
        }
        if(key==="ship")f.name=v;
        if(key==="base")f.world=v;
        if(["max","attack","armor"].includes(key))f[key]=+v;
        if(key==="max")f.hull=f.max;
      }
    }
    syncZones();cleanBearers();saveCampaign();
    // Do not replace a focused control between pointerdown and click.
    if(["text","number","range","color"].includes(input.type)&&k!=="count"){top();updateMap();}
    else paint();
  }
  function setupAction(action,key){
    const p=player(commander);
    switch(action){
      case "zone-only":if(world(key))p.deployWorlds=[key];break;
      case "zone-all":delete p.deployWorlds;break;
      case "roll":s.seed=crypto.getRandomValues(new Uint32Array(1))[0];D.arrange(s,layout);break;
      case "opening":{
        const hot=key==="hot";
        for(const w of s.worlds)w.owner=s.players.find(a=>a.home===w.id)?.id||null;
        D.deploy(s,hot);selected=hot?"w1":s.players[0].home;
        break;
      }
      case "add-player":
        commander=D.addPlayer(db,s,D.starter(db,game,s.players.length%2)).id;
        player(commander).name="Player "+s.players.length;
        break;
      case "remove-player":
        s.players.pop();s.units=s.units.filter(u=>u.player!==p.id);s.fleets=s.fleets.filter(f=>f.player!==p.id);
        for(const w of s.worlds)if(w.owner===p.id)w.owner=null;
        commander=s.players[0].id;M.repair(s);break;
      case "add-fleet":s.fleets.push(D.fleet(p,s.fleets.filter(f=>f.player===p.id).length));break;
      case "remove-fleet":
        s.fleets=s.fleets.filter(f=>f.id!==key);
        for(const u of s.units.filter(u=>u.fleet===key))u.fleet=s.fleets.find(f=>f.player===p.id).id;
        break;
      case "start":{
        const state=initialState();
        for(const [i,p] of state.players.entries()){
          const error=CampaignMuster.problem(state,i);
          if(error)fail(p.name+" · "+error);
        }
        localView(state);draft=false;id=uid();page=0;unitFilter="all";
        clearDraft();session(true);saveCampaign();paint(true);
        if(localBoard)handoff();
        return;
      }
      default:return;
    }
    syncZones();cleanBearers();saveCampaign();paint();
    if(action==="add-fleet")$("#cp-panel").lastElementChild?.scrollIntoView({block:"nearest"});
  }

  // The console derives every order from the same state as the map.
  const outcome=()=>s.winner==="draw"?"Draw":team(player(s.winner))+" wins";
  const orbitLabel=key=>{
    if(!inSight(key))return "Fog of war";
    const owner=S.orbit(s,key);
    return owner==="contested"?"Contested":owner?team(player(owner))+" · +"+s.bonus+" VP":"Open";
  };
  const strength=u=>s.convoys?.some(c=>c.unit===u.id)?"In transit":u.reserve?"Reserve":u.remaining+"/"+u.max+(u.damage?" · Damaged":"");
  const pending=()=>`<div class="cp-alert">${flag("In progress","swords")}
    <b>${encounter.type==="board"?label("Raiding ","Boarding ")+esc(fleet(encounter.enemy).name):"Battle for "+esc(world(encounter.world).name)}</b>
    ${msg("Finish the engagement to issue more orders. The strategic map shows the deployment at its start.")}
    ${battleProgress()}${canEdit()?button("resume","Resume battle","swords","",primary)+button("abandon","Abandon engagement"):""}</div>`;
  function seasonButton(){
    const marks={
      white:'<path d="M12 21V10C12 5 16 3 21 3Q21 12 12 12M12 17Q3 16 3 8Q11 8 12 17"/>',
      gold:'<circle cx="12" cy="12" r="5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
      red:'<path d="M3 21 16 8M8 16Q1 6 21 3Q20 22 8 16ZM12 12V9m-2 5h5"/>',
      blue:'<path d="M12 1v22M3 6l18 12M3 18 21 6M9 3l3 3 3-3M9 21l3-3 3 3M3 10l4-1-1-4m12 14-1-4 4-1M3 14l4 1-1 4M18 5l-1 4 4 1"/>'
    };
    return `<button type="button" class="cp-season" data-cp="calendar" data-season="${s.star}" title="Seasons &amp; terrain">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">${marks[s.star]}</svg>${T.seasons[s.star]}</button>`;
  }
  function forecastText(){
    const next=T.forecast(s);
    return next?T.seasons[next.star]+" begins in round "+next.round+".":
      s.winner?"Campaign complete.":s.seasonLength?"The season holds through the final round.":"This season lasts all campaign.";
  }
  function ambushRule(){
    return "Hold the woodland field with a warband and at least one attached regiment. Only one ambush can wait in a province. It ends when sprung, when the warband leaves or loses its last regiment, or at the start of its next turn. A warband at zero cohesion flees home."+
      (s.fog?" Only the setter sees the ambush. Scouts who get through disperse it.":" Ambushes are visible to everyone while fog of war is off.");
  }
  function calendar(){
    const march=s.actions===1?"With 1 AP per turn, even difficult roads cost 1 AP.":
      "Marching costs 1 AP per road, or 2 AP on slow roads. Weather and terrain never raise the price above 2 AP.";
    return flag("Old World house rules","book")+help(T.seasons[s.star]+" · "+forecastText())+
      msg(march+" Seasons change only after every commander has acted.")+
      Object.entries(T.seasons).map(([key,name])=>`<div class="cp-weather" data-season="${key}"><b>${name}</b>${T.weather[key]}</div>`).join("")+
      "<h3>Fighting ground</h3>"+msg("Bonuses add to tactics, defence and support. Camp raids use their own scores.")+
      ["ice","hive","desert","ocean","volcanic","gas","garden"].map(k=>`<p><b>${k==="ice"?"Snow pass &amp; Mountain hold":D.terrain[k]}</b> · ${T.effects(k)}</p>`).join("")+
      msg(ambushRule());
  }
  function terrainPanel(w){
    const {cost,reason}=T.march(s,w);
    return `<div class="cp-terrain"><strong>${D.terrain[w.type]} · ${cost} AP to enter</strong>
      ${reason?`<small>${reason}${s.actions===1?" · 1 AP campaign limit":""}</small>`:""}
      ${T.effects(w.type)}${s.star==="red"?" Autumn adds +1 to Flank.":""}</div>`;
  }
  function supplyWarning(id){
    if(!realm()||!s.attrition||s.winner||fogged()&&s.viewer!==s.turn)return "";
    const p=s.viewer||s.turn;
    const rows=S.attrition(s,p).filter(r=>!id||r.world===id);
    if(!rows.length)return "";
    const lost=rows.reduce((total,row)=>total+row.loss,0);
    const info=id?"Restore the supply road or return home before your turn ends.":
      "These losses apply now, before any change of season. The last model always survives.";
    return `<section class="cp-attrition"><b>${T.seasons[s.star]} attrition · −${lost} model${lost===1?"":"s"}</b>
      ${id?"":rows.map(r=>`<div><span>${esc(world(r.world).name)} · ${esc(squad(r.unit).name)}</span><strong>−${r.loss}</strong></div>`).join("")}
      <small>${info}</small></section>`;
  }
  function nextOrders(w,fleets,enemies,local,troops){
    const own=fleets.filter(f=>f.player===s.turn&&f.hull);
    const cargo=f=>s.units.some(u=>u.fleet===f.id&&u.remaining);
    const f=own.find(cargo)||own[0],enemy=troops.find(u=>u.player!==s.turn);
    const nearby=s.fleets.filter(x=>x.player===s.turn&&x.hull&&S.neighbors(s,w.id).includes(x.world));
    const action=(op,text,glyph,key="",main=false)=>button("suggest",text,glyph,op+"/"+key,main?"primary":"");
    const primaryAction=(op,text,glyph,key)=>action(op,text,glyph,key,true);
    let line,first,second;
    if(!s.ap){
      line="All action points spent. Review your position or pass command.";
      first=primaryAction("end","End turn","next");
    }else if(f&&S.trains(s,w.id)&&own.some(x=>!S.error(s,{type:"raid-train",fleet:x.id}))){
      const raider=own.find(x=>!S.error(s,{type:"raid-train",fleet:x.id}));
      line="An enemy train passes through here. Raid it before it arrives.";
      first=primaryAction("raid-train","Raid train · 1 AP","swords",raider.id);
    }else if(f&&s.mode==="boarding"&&cargo(f)&&enemies.some(cargo)&&f.boardedRound!==s.round){
      line=label("A successful camp raid scores 2 VP.","A successful boarding raid scores 2 VP.");
      first=primaryAction("board",label("Raid camp","Board ship")+" · 1 AP","swords",f.id+":"+enemies.find(cargo).id);
    }else if(f&&enemies.length){
      line=label("Defeat enemy warbands to open the settlement, or march away.","Clear enemy fleets before landing troops, or move away.");
      first=primaryAction("duel",label("Fight in field","Fight in orbit")+" · 1 AP","swords",f.id+":"+enemies[0].id);
    }else if(local.length&&enemy){
      line=label("Win the settlement battle to control this province.","Win the ground battle to control this planet.");
      first=primaryAction("ground",label("Fight for settlement","Ground battle")+" · 1 AP","swords",enemy.player);
    }else if(f&&cargo(f)&&w.owner!==s.turn){
      line=enemy?label("Deploy a regiment to challenge the garrison.","Land troops to challenge the defenders."):
        label("The settlement is open. Garrison it to take control.","The surface is clear. Land troops to take control.");
      first=primaryAction("land",label("Deploy troops","Land troops")+" · 1 AP","down",f.id);
    }else if(f&&local.length&&!cargo(f)){
      line=label("Your warband can collect troops before marching.","Embark troops here before moving your fleet.");
      first=primaryAction("embark",label("Join warband","Embark")+" · 1 AP","up",f.id);
    }else if(f){
      line=label("Drag a regiment to march together or split off a new warband.","Drag a unit to a linked planet to move the fleet.");
    }else if(nearby.length){
      line=inSight(w.id)?label("Bring a warband here along a connecting road.","Bring a fleet here from a linked world."):
        label("Send scouts first or march into the unknown.","Send a probe first or move into the unknown.");
      if(!inSight(w.id)&&launchers(w.id).length)
        first=primaryAction("probe-here",label("Send scouts","Send probe")+" · 1 AP","eye",w.id);
      const cost=T.march(s,w).cost;
      second=action("approach",label("March here","Move here")+" · "+cost+" AP",forceIcon(),w.id,!first);
    }else{
      line=label("Choose a warband, then follow a highlighted road.","Choose a fleet, then follow a highlighted route.");
      first=primaryAction("locate-force",label("Find warbands","Find fleets"),"aim");
    }
    if(s.ap&&f)second=action("move",label("March","Move"),forceIcon(),f.id,!first);
    const coach=button("play-guide","How to play","book");
    return `<section class="co-next">
      <div class="co-caption"><b>${s.ap?"Next move":"Turn complete"}</b>${coach}</div>
      <p>${esc(line)}</p>${actionBar(first||"",second||"")}
    </section>`;
  }
  function approach(id){
    const candidates=s.fleets.filter(f=>f.player===s.turn&&f.hull&&S.neighbors(s,id).includes(f.world));
    if(candidates.length===1)return orders.drop(candidates[0].world,"@"+candidates[0].id,id);
    prompt(label("March to ","Move to ")+world(id).name,flag(label("Choose a warband","Choose a fleet"),forceIcon())+
      candidates.map(f=>button("approach-with",f.name+" · "+world(f.world).name,"next",f.id,"cp-wide")).join(""));
  }
  function locateForce(){
    const mine=s.fleets.filter(f=>f.player===(s.viewer||s.turn));
    prompt(label("Your warbands","Your fleets"),mine.map(f=>button("go",f.name+" · "+world(f.world).name+" · "+
      f.hull+"/"+f.max+label(" cohesion"," hull"),"aim",f.world,"cp-wide")).join(""));
  }
  function playGuide(){
    const goal=s.mode==="defence"?"Hold "+world(s.capital).name+" at the end of the round to take the capital. The defender must hold out through round "+s.roundLimit+".":
      s.mode==="boarding"?"Win a raid for 2 VP or repel one for 1 VP.":
      label("Garrison settlements and drive out hostile troops to earn points at the end of each round.","Secure planets and clear hostile forces to earn points at the end of each round.");
    const step=(n,title,text)=>`<div class="co-step"><b>${n}</b><div><strong>${esc(title)}</strong><p>${esc(text)}</p></div></div>`;
    prompt("How to play",flag("Your objective","crown")+help(goal+(s.mode!=="defence"?
      " Highest score wins after "+s.roundLimit+" rounds"+(s.target?" or when someone reaches "+s.target+" VP":"")+".":""))+
      step(1,"Place your army","In Deploy, drag a token or tap a unit name and choose where it starts. In a shared campaign, select Ready when finished.")+
      step(2,"Give an order","Drag a token to a highlighted location. You can also tap a token and choose Move on map. Tap a numbered stack to choose one unit. Review the action point (AP) cost before confirming.")+
      step(3,label("Divide or march","Move your fleet"),label("Move the whole warband or pick Split & march for selected regiments. Drop on your own settlement to garrison troops. Reunite compatible warbands with Merge.","A move carries every unit aboard. Drop on the same planet to land troops, embark or transfer between fleets."))+
      step(4,"Take control",label("Clear the field, deploy troops, then fight any garrison. Check your supply road before ending the turn.","Win the orbital battle, land troops, then challenge any forces on the surface."))+
      step(5,"Pass command","Spend your AP, then use End turn. Standings shows the scores and Journal records what happened.")+
      button("help","Full campaign rules","book","","cp-wide"));
  }
  function ordersView(){
    if(plot)return destinations(fleet(plot));
    const w=world(selected),p=player(s.turn);
    const fleets=onWorld(w.id),enemies=fleets.filter(f=>f.player!==p.id&&f.hull);
    const troops=s.units.filter(u=>u.world===w.id&&u.remaining);
    const local=troops.filter(u=>u.player===s.turn);
    const readOnly=encounter||s.winner||!canEdit();
    const available=!!s.ap&&!readOnly;
    const orbit=S.orbit(s,w.id);
    const seen=inSight(w.id);
    const supplied=S.supplied(s,w.id,s.viewer||p.id);
    let html=(encounter?pending():"")+
      (s.winner?`<div class="cp-alert">${flag("Campaign complete","crown")}${outcome()}${button("page","Final standings","flag","2")}</div>`:"")+
      `<div class="cp-sector">${flag((realm()?D.terrain[w.type]:cap(w.type)+" world")+(conquest()?" · "+w.value+" VP":""),regionIcon())}
        <h2>${esc(w.name)}</h2>
        <div>${label("Settlement","Surface")} <strong>${team(player(w.owner))}${w.defence?" · +"+w.defence+" defence":""}</strong></div>
        <div>${label("Field","Orbit")} <strong>${orbitLabel(w.id)}</strong></div>
        ${!seen?"":`<div>${fogged()?"Your supply":"Supply"} <strong>${supplied?"Connected":player(s.viewer||p.id).home===w.id?"Home reserves":"Out of supply"}</strong></div>`}</div>`;
    if(!readOnly)html+=nextOrders(w,fleets,enemies,local,troops);
    else if(!s.winner&&!encounter)html+=msg(player(s.turn).name+" has the turn. Explore the map and tap a token to inspect it.");
    if(realm())html+=supplyWarning(w.id);
    if(seen)html+=tokenList(w.id);
    if(realm())html+=terrainPanel(w);
    html+=M.objective(s);
    if(!seen){
      const history=contactReports(sightings().filter(r=>!r.cleared&&r.world===w.id));
      const scan=scanAt(w.id),withinRange=!readOnly&&launchers(w.id).length>0;
      if(withinRange)html+=button("probe-here",scan?label("Scout again · 1 AP","Scan again · 1 AP"):label("Send scouts · 1 AP","Send probe · 1 AP"),label("eye","aim"),w.id,"cp-wide cp-recon",!available);
      if(scan||history)html+=probeSummary(scan)+history;
      else html+=help(!s.viewer?"Spectator view · Force positions are hidden.":withinRange?
        label("Send riders from a nearby warband. Keep troops here for continuing sight.","Scan from a neighbouring fleet, or bring troops or ships here for continuing sight."):
        label("No sightings. March a warband to a neighbouring province to send scouts.","No contact. Bring a fleet within one route to send a probe, or deploy forces here for continuing sight."));
    }
    html+=ops.header(s,!readOnly)+ops.sector(s,w,!readOnly);
    if(seen||fleets.length)html+=flag(seen?label("Warbands · ","Fleets · ")+fleets.length:label("Your broken warbands","Your disabled ships"),forceIcon());
    const sorted=[...fleets].sort((a,b)=>(b.player===p.id)-(a.player===p.id));
    for(const f of sorted){
      const cargo=s.units.filter(u=>u.fleet===f.id&&u.remaining);
      const own=f.player===p.id;
      const actions=[];
      if(own&&!readOnly){
        if(f.hull){
          for(const enemy of enemies)actions.push(button("duel","Engage "+enemy.name,"swords",f.id+":"+enemy.id,primary,!available));
          for(const enemy of enemies)actions.push(M.button(s,f,enemy,available));
          if(cargo.length)actions.push(button("land",label("Deploy troops","Land troops"),"down",f.id,enemies.length?"":"primary",!available||enemies.length));
          if(local.length)actions.push(button("embark",label("Join warband","Embark"),"up",f.id,"",!available||enemies.length));
          actions.push(button("move",label("March","Move"),forceIcon(),f.id,"",!available));
          if(realm()&&cargo.length>1)actions.push(button("split","Split warband","flag",f.id,"",!available));
          if(fleets.some(x=>x!==f&&x.player===s.turn&&x.hull)){
            if(cargo.length)actions.push(button("transfer","Transfer","next",f.id,"",!available||enemies.length));
            if(realm())actions.push(button("merge","Merge","shield",f.id,"",!available||enemies.length));
          }
          if(S.trains(s,w.id,p.id)){
            const reason=S.error(s,{type:"raid-train",fleet:f.id});
            actions.push(button("raid-train",f.raided?"Train raid attempted":"Raid supply train · 1 AP","swords",f.id,"",reason));
            if(!cargo.length&&!f.raided)actions.push(msg("Attach a regiment to raid a supply train."));
          }
          if(realm()&&w.type==="garden"&&!T.waiting(s,w.id)&&!enemies.length){
            if(cargo.length)actions.push(button("ambush","Lay ambush · 1 AP","eye",f.id,"cp-recon",!available));
            else actions.push(msg("Attach a regiment to lay an ambush."));
          }
          if(fogged()&&F.probeTargets(s,f.id).length)
            actions.push(button("probe",label("Send scouts · 1 AP","Recon probe · 1 AP"),label("eye","aim"),f.id,"cp-recon",!available));
        }
        if(f.hull<f.max){
          const reason=S.error(s,{type:"repair",fleet:f.id});
          actions.push(button("repair",label("Rally","Repair")+(s.operations?" · "+L.refit(s,f)+" RP":""),"plus",f.id,"",reason));
          if(reason&&available)actions.push(msg(reason));
        }
      }
      html+=`<div class="cp-vessel" style="--team:${player(f.player).color}">
        <div class="cp-line"><b>${esc(f.name)}</b><strong>${f.hull?f.hull+"/"+f.max+label(" cohesion"," hull"):label("Broken","Disabled")}</strong></div>
        <small>${team(player(f.player))} · Attack ${f.attack} · Armour ${f.armor}</small>
        ${f.ambush?help("Ambush set · Waiting for the first enemy march until "+player(f.player).name+" takes command again."):""}
        <button class="cp-manifest" type="button" data-cp="cargo" data-v="${f.id}">${icon("shield")}${realm()&&!cargo.length?"Outriders only":cargo.length+" "+label(cargo.length===1?"regiment":"regiments","aboard")+" · "+sum(cargo)}${icon("next")}</button>
        ${actions.length?actionBar(...actions):""}</div>`;
    }
    if(seen&&!fleets.length)html+=msg(label("No warbands in the field.","No ships in orbit."));
    if(seen)html+=flag(label("Settlement · ","Surface · ")+troops.length,"shield");
    if(seen&&!troops.length)html+=msg(realm()?"The settlement is undefended. Deploy a regiment here to claim it.":"No ground units here. Landing on an empty world takes control.");
    for(const other of s.players.filter(q=>q.id!==s.turn&&troops.some(u=>u.player===q.id))){
      if(local.length&&!readOnly)html+=button("ground","Fight "+other.name,"swords",other.id,primary,!available);
    }
    html+=troops.map(unitLine).join("")+flag(label("Roads to neighbouring provinces","Linked worlds"),regionIcon())+
      actionBar(...S.neighbors(s,w.id).map(key=>button("go",world(key).name,"next",key)));
    return html;
  }
  function unitLine(u){
    const convoy=s.convoys?.find(c=>c.unit===u.id);
    const detail=convoy?"Bound for "+world(convoy.world).name:!u.remaining&&s.operations?"Awaiting dispatch":
      world(located(u)).name+" · "+(u.fleet?fleet(u.fleet).name:label("Garrison","Surface"));
    return `<button class="cp-unit" data-cp="inspect" data-v="${u.id}" type="button">
      ${dot(player(u.player))}<span><b>${esc(u.name)}</b>
        <small>${esc(detail)} · ${fmt(u.points)} pts</small></span>
      <strong>${strength(u)}</strong>${icon("next")}</button>`;
  }
  function unitsView(){
    const opts=[{id:"all",name:"All players"},{id:"here",name:"At "+world(selected).name},...s.players];
    if(fogged()&&s.viewer)opts.splice(1,0,{id:"history",name:"Last known positions"});
    const history=contactReports(sightings().filter(r=>unitFilter==="here"?r.world===selected:
      ["all","history",r.player].includes(unitFilter)),"history");
    const head=ops.header(s,editable())+select("Show forces","filter",choices(opts,unitFilter));
    if(unitFilter==="history")return head+(history||msg("No lost contacts. Enemy positions appear here when you lose sight of them."));
    return head+s.players.filter(p=>["all","here",p.id].includes(unitFilter)).map(p=>{
        const units=s.units.filter(u=>u.player===p.id&&(unitFilter!=="here"||u.remaining&&located(u)===selected));
        const ships=s.fleets.filter(f=>f.player===p.id&&(unitFilter!=="here"||f.world===selected));
        const contact=fogged()&&p.id!==s.viewer;
        return `<div class="cp-line"><b>${team(p)}</b><strong>${contact?"Contacts":sum(units)}</strong></div>`+
          ships.map(f=>button("go",f.name+" · "+world(f.world).name+" · "+f.hull+"/"+f.max,forceIcon(),f.world,"cp-wide")).join("")+
          units.map(unitLine).join("")+(!units.length?msg(contact?"No units in sight.":label("No units in this province.","No units in this sector.")):"");
      }).join("")+history;
  }
  function scoresView(){
    if(!conquest())return M.standings(s);
    return flag(s.winner?"Final standings":"Campaign standings","crown")+
      msg("Most VP after "+s.roundLimit+" rounds"+(s.target?" or when anyone reaches "+s.target+" VP":"")+". Scoring takes place after all players act.")+
      [...s.players].sort((a,b)=>b.score-a.score).map(p=>{
        const held=s.worlds.filter(w=>w.owner===p.id);
        return `<div class="cp-vessel" style="--team:${p.color}">
          <div class="cp-line"><b>${team(p)}</b><strong>${p.score} VP</strong></div>
          <small>${fogged()&&p.id!==s.viewer?"":esc(p.roster.name)+" · "}Home at ${esc(world(p.home).name)}</small>
          <p>${held.length} controlled${s.winner||fogged()&&p.id!==s.viewer?"":" · +"+S.income(s,p.id)+" VP projected"}</p>
          <div class="cp-row">${held.map(w=>button("go",w.name+" · "+w.value,regionIcon(),w.id)).join("")}</div></div>`;
      }).join("")+msg(realm()?"Enemy warbands or regiments stop a province scoring. You need a supply road to rally away from home.":"Enemy ships or ground units stop a world scoring. Supply is required for repairs away from home.")+
      flag("Operation","flag")+msg(s.actions+" orders per turn · +"+s.bonus+label(" field support · "," orbital support · ")+(s.attrition?"Persistent losses":"Losses restored after battle"));
  }
  function logView(){
    return (fogged()?msg(s.viewer?"Your orders and reports only.":"Commanders keep private journals."):"")+
      actionBar(canEdit()?button("note","Add note","edit"):"",button("chronicle","Save journal","share"))+
      [...s.log].reverse().map(e=>`<div class="cp-log"><small>Round ${e.round} · ${team(player(e.player))}</small><p>${esc(e.text)}</p></div>`).join("");
  }
  function inspect(u){
    const p=player(u.player),entries=CodexData.build(db,p.roster).units;
    const e=entries.find(x=>x.id===u.source);
    const reason=S.error(s,{type:"replace",unit:u.id});
    const damaged=u.damage||u.remaining<u.max;
    const repair=damaged&&(!s.operations||u.remaining>0)&&editable()&&u.player===s.turn;
    prompt(u.name,flag(p.name,"shield")+`<h3>${esc(e.label)} · ${fmt(u.points)} pts</h3>`+
      msg(strength(u)+(u.remaining?" · "+world(located(u)).name+" · "+(u.fleet?label("With ","Aboard ")+fleet(u.fleet).name:label("In the settlement","On the surface")):""))+
      pieceActions(u)+ops.unitInfo(s,u,editable()&&u.player===s.turn)+
      msg((u.battles||0)+" engagements · "+(u.wins||0)+" victories")+
      (u.damage?msg(Object.values(u.damage.damage).reduce((a,b)=>a+b,0)+" damage recorded. "+u.damage.status.join(" · ")):"")+
      (repair?button("replace","Restore unit · 1 AP"+(s.operations?" · "+L.cost(s,u)+" RP":""),"plus",u.id,primary,reason)+(reason?msg(reason):""):"")+
      flag("Fielded equipment","scroll")+
      msg(e.stats.map(x=>x.count+"× "+x.name).join(" · "))+
      msg([...e.weapons.map(x=>x.count+"× "+x.name),...e.gear].join(" · "))+
      actionBar(u.remaining||!s.operations?button("go","Locate on map","aim",located(u)):"",
        canEdit()&&!encounter&&!s.winner&&(!fogged()||u.player===s.viewer)?button("rename","Rename","edit",u.id):""));
  }
  function pieceActions(u){
    if(!editable()||u.player!==s.turn||!u.remaining||u.reserve||u.fleet&&!fleet(u.fleet).hull)return "";
    const here=located(u),local=onWorld(here).filter(f=>f.hull&&f.player===s.turn);
    if(!u.fleet&&!local.length)return msg(label("Bring a warband here to pick up this regiment.","Move a fleet here to embark this unit."));
    const controlled=S.orbit(s,here)===s.turn;
    const split=realm()&&u.fleet&&s.units.filter(x=>x.fleet===u.fleet&&x.remaining).length>1;
    return actionBar(button("aim-piece","Move on map","aim",u.id,"primary",!s.ap),
      u.fleet?button("unload-piece",label("Garrison here","Land here"),"down",u.id,"",!s.ap||!controlled):
        button("join-piece",label("Join warband","Embark"),"up",u.id,"",!s.ap||!controlled),
      split?button("piece-here","Split warband","flag",u.id,"",!s.ap):"");
  }
  function realmGuide(){
    prompt("Campaign rules",flag("The Old World · 2–4 players","book")+
      help("Set the points limit under Realm and choose starting provinces under Forces. Invite friends to muster their armies. The host can cover open seats. Deployment stays private until everyone is ready.")+
      msg(limitLabel(s)+". Equipment and reserves count towards the limit. Warbands cost no points.")+
      (s.fog?help(fogRule())+msg("Send mounted scouts from a warband to an unseen neighbouring province for 1 AP. "+probeRisk()+
        " A failed patrol leaves earlier reports unchanged. The enemy learns where it caught your scouts but not where they rode from.")+
        msg("Select a province to review sightings, or open Units → Last known positions. R2 · T3 marks round 2, the third commander’s turn. A fresh report replaces old sightings."):"")+
      "<h3>1 · March and take the field</h3>"+
      msg("A warband follows one road per march. Check the destination for its action point (AP) cost. Attached regiments march with it. Even without regiments, outriders can scout, contest the field and cut supply roads.")+
      msg("Spend 1 AP to engage an enemy warband in your province. Choose a tactic and roll a D6. Add twice attack for Charge, twice armour for Shield wall or attack plus armour for Flank.")+
      msg("Charge beats shield wall, shield wall beats flank and flank beats charge. Add 2 for the winning tactic. The loser retreats and loses 1 cohesion, or 2 on a defeat by 3 or more. A draw costs both sides 1 cohesion. At zero, a warband breaks and returns home with its regiments.")+
      "<h3>2 · Take the settlement</h3>"+
      msg("Clear enemy warbands from the field to move regiments between a warband and the settlement. Deploy troops for 1 AP to claim an undefended settlement. Use Join warband to march out again.")+
      msg("Against a garrison, choose Fight to play a tabletop battle or enter both scores. Holding the field adds "+s.bonus+" VP. The owner adds the settlement’s defence. A wiped force loses regardless of score. A draw leaves both sides in place.")+
      "<h3>3 · Rally and resupply</h3>"+
      msg(s.attrition?"At the end of your turn, each cut-off regiment in a settlement or warband loses 1 model, or 2 in winter. The last model survives. Your home province is safe. Reopen a friendly road home or pull back before ending the turn.":"Supply attrition is off because losses do not carry between battles.")+
      msg("Tap a coloured unit token to see strength, location and equipment. Tap a stack to choose a regiment.")+
      msg("Rally a warband or replace losses at home or along a clear road through friendly provinces. "+
        (s.operations?"Use Reinforcements to call up reserves and replace fallen regiments.":"Restore fallen regiments at home under Units."))+
      M.rules(s)+ops.rules(s)+calendar()+
      "<h3>Reading the map</h3>"+
      msg("Select a province to inspect its settlement and the warbands in the field. Drag to pan, pinch or scroll to zoom and use Locate to centre the selected province. Colours identify commanders. Open Standings for your holdings and supplies.")+
      msg(s.fog?"You can save your private journal. Spectators see no enemy positions.":"Progress saves in this browser. Open Campaigns to export a copy."));
  }
  function guide(){
    if(realm())return realmGuide();
    prompt("Campaign rules",flag("Tabletop play · 2–4 players","book")+
      help("Original campaign rules. Set the points limit under System, then choose Invite friends. Each commander chooses an army, deploys fleets and units and selects Ready. The host starts play. The active commander enters both sides’ dice and results.")+
        msg(limitLabel(s)+". Reserves and equipment count. Fleets cost no points. Under Forces, choose each commander’s starting planets. These limits end when play begins.")+
        msg("Only you can see your deployment until the final Ready locks it. If seats are open, the host can cover them after all seated players are ready.")+
        (s.fog?help(fogRule())+msg("An amber clock marks the last known position of an enemy. R2 · T3 means round 2, the third commander’s turn. Select that planet for the report, or choose Units → Last known positions. A new sighting replaces the old one. Checking an empty planet clears its marker. Spectators have no contact history."):"")+
        (s.fog?msg("Reconnaissance · Spend 1 AP from an operational fleet to scan an unseen planet one route away. "+probeRisk()+
          " The roll is automatic. A shoot-down alerts the defending fleets without revealing the launch point. You still spend 1 AP and keep any earlier sightings. Only you receive a successful scan. Scan again to refresh it."):"")+
      `<h3>1 · Secure orbit</h3>${msg("Each action point (AP) buys one order. Move one route or engage an enemy fleet at the same world. Broadside beats screen, screen beats intercept and intercept beats broadside.")}
      ${msg("Roll D6 plus twice attack for broadside, twice armour for screen, or attack plus armour for intercept. Add 2 for the winning tactic. A tie damages both ships. The loser takes 1 damage, or 2 when beaten by 3 or more, and retreats. Disabled fleets return home with their cargo.")}
      <h3>2 · Land and fight</h3>${msg("Hostile ships stop transfers and scoring. Select Land troops to disembark one or more units. On an empty world this claims it. Against a garrison, fight on the tabletop using Battle Mode or enter a result.")}
      ${msg("Sole control of orbit adds "+s.bonus+" to ground VP. The world’s owner adds defence. A wiped force loses even with a better score. Ties hold. Defeated survivors evacuate to a friendly fleet.")}
      <h3>3 · Recover and score</h3>${msg("Repair ships and replace losses at home or along an unbroken route of friendly worlds free of hostile fleets. "+(s.operations?"Rebuild wiped units through Reinforcements.":"Eliminated units can be restored at home under Units."))}
      ${M.rules(s)}${ops.rules(s)}
      <h3>Chart key</h3>${msg("Colours mark players. Shields count surface units and ships count units aboard. Tap a world, drag to orbit, pinch to pan or zoom. On a keyboard use arrows, Home and the planet list.")}
      ${s.operations?msg("Green installations are active. Crossed symbols are inactive. Blue chevrons count convoys, gold diamonds mark relics and red comets mark orbital strikes. Select an entry in Standings to find it on the map."):""}
      ${msg(s.fog?"Fog games keep the map private. You can save your own journal.":"Progress saves to this browser. Use Campaigns to export a copy. Strategic undo and redo are available in local play.")}`);
  }
  function checkpoint(next,focus=selected){
    requireTurn();
    if(!live)past.push({s,selected});if(past.length>30)past.shift();future=[];
    selected=focus;s=next;
    commit();
  }
  function history(from,to){
    if(live||fogged()||encounter||!from.length)return;
    to.push({s,selected});({s,selected}=from.pop());
    plot=null;page=0;saveCampaign();paint(true);
  }
  function localView(state){
    localBoard=state.fog?CampaignLive.tagPurchases(state):null;
    s=localBoard?F.project(localBoard,state.turn):state;
  }
  function handoff(){
    $("#toast").hidden=true;
    root.classList.add("cp-pass");
    prompt("Pass the device",flag(player(s.turn).name,"shield")+
      msg("Only this commander should look at the next map. The full game is saved on this shared device.")+
      button("handoff","Show my map","eye","",primary));
    box.querySelector('[data-cp="dismiss"]').hidden=true;
    box.querySelector('[data-cp="handoff"]').focus();
  }
  // The local device or the room resolves one order against the complete
  // board. Never write a projection back as a shared campaign snapshot.
  async function fogOrder(a){
    if(resolving)return;
    resolving=true;
    const room=live,from=selected;
    try{
      if(room){
        const sent=room.manage("order",room.info().seat,a);
        roomStatus();
        await sent;
        if(room!==live)return;
      }else{
        localBoard=F.order(localBoard,a);
        s=F.project(localBoard,localBoard.turn);
        if(a.type==="board"||a.type==="ground")encounter=null;
      }
      plot=null;
      if(travels(a))selected=arrival(s,a);
      if(a.type==="probe")selected=a.to;
      if(a.type==="end"){
        unitFilter="all";
        selected=s.fleets.find(f=>f.player===s.viewer&&f.hull)?.world||s.sight[0]||player(s.turn).home;
      }
      if(!["note","rename"].includes(a.type))page=s.winner?2:0;
      saveCampaign();
      presentResult(a,from);
      if(localBoard&&a.type==="end"&&!s.winner)handoff();
    }catch(err){if(room===live)problem(err);}
    finally{resolving=false;if(live)roomStatus();}
  }
  const travels=a=>a.type==="move"||a.type==="embark-move"||a.type==="split"&&a.to!==undefined;
  function arrival(state,a){
    const id=a.type==="split"?state.units.find(u=>u.id===a.units[0])?.fleet:a.fleet;
    return state.fleets.find(f=>f.id===id)?.world||a.to;
  }
  function applyOrder(a){
    requireTurn();
    if(fogged()){fogOrder(a);return;}
    const next=S.apply(s,a);
    const from=selected;
    plot=null;
    const justEnded=a.type==="end";
    let focus=selected;
    if(travels(a))focus=arrival(next,a);
    if(justEnded&&!next.winner)focus=next.fleets.find(f=>f.player===next.turn&&f.hull)?.world||player(next.turn).home;
    if(a.type==="ground"||a.type==="board"){
      const b=a.type==="board"?S.board(s,a):S.ground(s,a.world,a.enemy);
      for(const group of [b.own,b.enemy]){
        const living=group.some(u=>(a.losses?.find(l=>l.id===u.id)?.remaining??u.remaining)>0);
        const other=group===b.own?b.enemy:b.own;
        const enemyLives=other.some(u=>(a.losses?.find(l=>l.id===u.id)?.remaining??u.remaining)>0);
        const lead=a.own+b.ownBonus-a.other-b.enemyBonus;
        const win=living&&(!enemyLives||(group===b.own?lead>0:lead<0));
        const ids=new Set(group.map(u=>u.id));
        for(const u of next.units.filter(u=>ids.has(u.id))){
          u.battles=(u.battles||0)+1;
          if(win)u.wins=(u.wins||0)+1;
        }
      }
      encounter=null;
    }
    checkpoint(next,focus);page=s.winner?2:0;
    presentResult(a,from);
  }
  function presentResult(a,from){
    box.close();paint(true);
    if(travels(a)&&inSight(from))map.travel?.(from,a.to,player(s.turn).color);
    const text=s.log.at(-1)?.text||"Order complete.";
    if(a.type==="raid-train"){
      prompt("Supply train raid",flag(fleet(a.fleet).name,"swords")+help(text)+
        msg(s.ap+" AP left.")+button("dismiss","Return to orders","back","",primary));
    }else if(travels(a)&&s.log.at(-1)?.ambushResult==="hit"){
      map.focus(selected);
      prompt("Woodland ambush",flag(world(a.to).name,"swords")+help(text)+
        msg(s.ap+" AP left.")+button("dismiss","Return to map","back","",primary));
    }else if(a.type==="probe"){
      // A failed rescan can leave a valid older report on the map. Use
      // this order's private result to decide what the probe returned.
      const roll=s.log.at(-1)?.probeRoll,lost=roll>=F.interceptOn;
      const scan=scanAt(a.to),source=fleet(a.fleet);
      const check=roll?`<div class="cp-intercept" data-lost="${lost}">
        <b>${esc(roll)}</b><div><strong>${lost?label("Riders captured","Signal lost"):label("Scouts returned unseen","Interception evaded")}</strong>
        <span>${label("Patrol","Defence")} roll · ${F.interceptOn}+ to ${label("catch","hit")}</span></div></div>`:"";
      const details=lost?help(realm()?"Enemy outriders caught your scouts before they could report. No new sightings.":"The probe was destroyed before transmission. No new intelligence received.")+
        (scan?msg(label("Your last report from round ","Your last scan from round ")+scan.round+", turn "+turnNumber(scan)+" is unchanged."):""):
        probeSummary(scan)+contactReports(sightings().filter(r=>!r.cleared&&r.world===a.to),"probe");
      map.focus(a.to);
      prompt(lost?label("Scouts intercepted","Probe shot down"):label("Scouts’ report","Probe report"),flag(world(a.to).name,regionIcon())+check+
        (s.log.at(-1)?.ambushResult==="foiled"?help("Your scouts foiled a woodland ambush. The enemy warband remains in the field."):"")+details+
        msg(source.name+label(" · Still at "," remains at ")+world(source.world).name+". "+s.ap+" AP left.")+
        button("dismiss",label("View province","View planet"),label("castle","aim"),"",primary)+
        button("go","Return to "+source.name,forceIcon(),source.world,"cp-wide"));
    }else if(a.type==="strike"){
      prompt(label("Siege bombardment","Orbital strike"),flag(world(selected).name,label("castle","aim"))+help(text)+
        button("dismiss","Return to orders","back","",primary));
    }else if(["space","ground","board"].includes(a.type)){
      const w=world(selected);
      prompt(a.type==="space"?label("Field battle result","After the salvo"):a.type==="board"?label("Camp raid result","Boarding result"):label("Settlement battle result","Ground result"),
        flag(w.name,a.type==="space"?forceIcon():"flag")+help(text)+
        `<p>${label("Field","Orbit")} · ${orbitLabel(w.id)}</p><p>${label("Settlement","Surface")} · ${team(player(w.owner))}</p>`+
        msg(!inSight(w.id)?"Contact lost.":realm()?
          (S.orbit(s,w.id)===s.turn?"Your warband holds the field. You can deploy troops with +"+s.bonus+" VP in the settlement battle.":
            S.orbit(s,w.id)?"Enemy warbands bar the road.":"The field is open."):
          S.orbit(s,w.id)===s.turn?"You control orbit. Landing is open and you have +"+s.bonus+" ground VP.":
          S.orbit(s,w.id)?"Hostile ships block your landings.":"No fleet holds orbit.")+
        button("dismiss","Return to map","back","",primary));
    }else if(s.winner)notice(s.winner==="draw"?"Draw":player(s.winner).name+" wins the campaign.");
    else notice(a.type==="end"?player(s.turn).name+" now in command.":text);
  }
  function launchers(to){
    return s.fleets.filter(f=>F.probeTargets(s,f.id).includes(to));
  }
  function planProbe(source,to){
    if(!fogged()||!editable()||!s.ap)fail("You need an available order to "+label("send scouts.","launch a probe."));
    const ships=to?launchers(to):[fleet(source)];
    const targets=to?[world(to)]:F.probeTargets(s,source).map(world);
    if(!ships[0]||!targets[0])fail(label("Choose an unseen province one road from your warband.","Choose an unseen planet linked to your fleet."));
    const base=f=>f.name+" · "+world(f.world).name;
    const from=ships.length===1?msg(label("Riding from ","Launching from ")+base(ships[0])):
      select(label("Send riders from","Launch fleet"),"probeFrom",ships.map(f=>option(f.id,base(f),ships[0].id)).join(""));
    const target=to?flag(world(to).name,regionIcon()):select(label("Scout province","Target planet"),"probeTo",choices(targets,targets[0].id));
    prompt(label("Mounted scouts","Reconnaissance probe"),from+target+
      msg(realm()?"Send riders ahead of your warband to count enemy banners and garrison troops. Only you receive their report.":"Scan enemy ships, embarked units and ground troops without moving. Only you receive the report.")+
      help(probeRisk())+
      msg(realm()?"Scouts who get through foil a waiting woodland ambush. Scouting costs 1 AP even if your riders are caught or the province is empty. Later movements stay hidden.":"Launch costs 1 AP even if the probe is lost or the planet is empty. Later movements stay hidden."),
      label("Send scouts · 1 AP","Launch probe · 1 AP"),v=>{
        const fleet=v.probeFrom||ships[0].id,destination=v.probeTo||to;
        if(!editable()||!s.ap||!F.probeTargets(s,fleet).includes(destination))
          fail("Check your "+label("warband","fleet")+", target and remaining orders.");
        applyOrder({type:"probe",fleet,to:destination});
      });
  }
  function destinations(f){
    const options=S.neighbors(s,f.world).map(world);
    if(realm())return flag(T.seasons[s.star]+" · "+s.ap+" AP left",forceIcon())+"<h2>"+esc(f.name)+"</h2>"+
      help("Tap a province on the map to preview a march. Choose a road below to march immediately with all attached regiments.")+
      (f.ambush?msg("Marching ends your ambush."):"")+
      options.map(w=>{
        const {cost,reason}=T.march(s,w);
        const warning=w.type==="garden"?" · Ambush possible":"";
        return `<button type="button" class="cp-unit" data-cp="travel" data-v="${f.id}:${w.id}"${attr(cost>s.ap,"disabled")}>
          ${dot(player(w.owner))}<span><b>${esc(w.name)}${conquest()?" · "+w.value+" VP":""}</b>
          <small>${D.terrain[w.type]}${reason?" · "+reason:""}${warning}</small><small>Field · ${orbitLabel(w.id)}</small></span>
          <strong>${cost} AP${cost>s.ap?"<small>Need "+(cost-s.ap)+" more</small>":""}</strong>${icon("next")}</button>`;
      }).join("");
    return flag("One route · 1 AP",forceIcon())+"<h2>"+esc(f.name)+"</h2>"+help("Tap a linked world on the map to preview a jump, or move directly using the list. Embarked units travel with the fleet.")+
      options.map(w=>`<button type="button" class="cp-unit" data-cp="travel" data-v="${f.id}:${w.id}">
        ${dot(player(w.owner))}<span><b>${esc(w.name)}${conquest()?" · "+w.value+" VP":""}</b><small>${label("Field","Orbit")} · ${orbitLabel(w.id)}</small></span>${icon("next")}</button>`).join("");
  }
  function transfer(f,landing){
    const units=s.units.filter(u=>u.remaining&&u.player===s.turn&&(landing?u.fleet===f.id:u.world===f.world));
    prompt(landing?label("Deploy troops","Land troops"):label("Join warband","Embark troops"),flag(f.name+" · "+world(f.world).name,forceIcon())+
      msg(realm()?(landing?"Choose regiments to deploy into the settlement. Enemy garrisons must be defeated to capture it.":"Choose regiments to leave the settlement and march with this warband."):"Choose units to transfer in one order. Dedicated transports move separately.")+
      actionBar(button("toggle-units","Select all","check","all"),button("toggle-units","Clear","","none"))+
      units.map(u=>check(u.name+" · "+strength(u),"squad",u.id,true)).join(""),
      (landing?label("Deploy","Land"):label("Join warband","Embark"))+" · 1 AP",(_,data)=>applyOrder({type:landing?"land":"embark",fleet:f.id,units:data.getAll("squad")}));
  }

  function duel(f,other){
    function stance(ship,k,roll){
      return `<section class="cp-side" style="--team:${player(ship.player).color}">
        <b>${esc(ship.name)}</b><small>${ship.hull}/${ship.max} ${label("cohesion","hull")}</small>
        <small>ATK ${ship.attack} · ARM ${ship.armor}</small>
        ${realm()?namedMenu("Tactic",k,T.tactics,"broadside"):menu("Tactic",k,["broadside","screen","intercept"],"broadside")}
        ${select("D6",roll,option("","Roll D6","")+[1,2,3,4,5,6].map(n=>option(n,n,"")).join(""))}
        <strong id="cp-${k}"></strong></section>`;
    }
    const a={type:"space",fleet:f.id,enemy:other.id};
    const emblem=realm()?`<path d="M29 44V4m0 1c18-9 32 9 63 2L77 18l10 9c-24 7-39-14-58-3Z" fill="currentColor" fill-opacity=".35"/>
      <path d="M29 1l-3 4 3 3 3-3zM17 44h24M48 9l2.4 5 5.6 1-4 3.7 1 5-5-2.4-5 2.4 1-5-4-3.7 5.5-1Z" fill="currentColor"/>
      <path d="M10 44V14l-2 2 2-6 2 6-2-2m10 30V11l-2 2 2-6 2 6-2-2M39 44V28m10 16V30m10 14V33m10 11V35"/>`:`<path d="M8 10h18l15 6 36 2 24 6-24 6-36 2-15 6H8l6-10H3v-8h11z" fill="currentColor" fill-opacity=".18"/>
      <path d="M15 24h81M43 16l8 8-8 8M29 12l6 12-6 12M2 15h7M2 33h7"/>`;
    prompt(label("Field battle","Battle in orbit"),flag(world(f.world).name+" · 1 AP",regionIcon())+
      `<svg class="cp-duel" viewBox="0 0 300 48" aria-hidden="true" fill="none" stroke="currentColor">
      <g color="${player(f.player).color}">${emblem}</g><g transform="translate(300 0) scale(-1 1)" color="${player(other.player).color}">${emblem}</g>
      <path d="M110 24h80m-40-16v32M140 14l20 20m-20 0 20-20" stroke-width=".8"/></svg>`+
      pair(stance(f,"tactic","die"),stance(other,"counter","other"))+
      (realm()?terrainPanel(world(f.world)):"")+
      ([f,other].filter(x=>L.relay(s,x.player)).map(x=>msg(x.name+label(" · +1 from watchtower"," · +1 from defence relay"))).join(""))+
      '<button type="button" id="cp-seal" class="cp-wide">Hide first order &amp; pass device</button>'+
      help(realm()?"Charge (2× attack) beats shield wall (2× armour). Shield wall beats flank (attack + armour). Flank beats charge. The winning tactic adds 2.":"Broadside (2× attack) beats screen (2× armour). Screen beats intercept (attack + armour). Intercept beats broadside. The winning tactic adds 2.")+
      msg(realm()?"Choose both tactics and roll here or enter physical dice. The loser retreats and loses 1 cohesion, or 2 if beaten by 3+. In a draw both warbands lose 1 cohesion.":"Choose both tactics and roll here or enter physical dice. The loser retreats and takes 1 hull damage, or 2 if beaten by 3+. A draw damages both fleets."),
      label("Resolve field battle","Resolve space battle"),v=>applyOrder({...a,tactic:v.tactic,counter:v.counter,die:+v.die||null,other:+v.other||null}));
    const form=box.querySelector("form");
    $("#cp-seal").onclick=()=>{
      // Both modifiers reveal the first tactic. Keep those off the screen
      // when passing the device and leave the sealed values in the form.
      for(const el of form.querySelectorAll(".cp-side:first-child label,.cp-side strong,#cp-seal"))el.hidden=true;
      form.querySelector(".cp-side").insertAdjacentHTML("beforeend","<p>Order sealed</p>");
      form.querySelector('[name="counter"]').focus();
    };
    const preview=()=>{
      const v=Object.fromEntries(new FormData(form));
      const mods=S.space(s,{...a,...v});
      $("#cp-tactic").textContent=(v.die||"D6")+" + "+mods.own;
      $("#cp-counter").textContent=(v.other||"D6")+" + "+mods.enemy;
    };
    form.onchange=preview;preview();
  }
  function battleOptions(state,e){
    if(e.type==="board")return M.options(state,e);
    const b=S.ground(state,e.world,e.enemy),w=state.worlds.find(w=>w.id===e.world);
    const p=state.players.find(p=>p.id===state.turn),enemy=state.players.find(p=>p.id===e.enemy);
    const orbit=S.orbit(state,e.world),owner=state.players.find(p=>p.id===orbit);
    const defence=w.owner?T.settlement(state,w,w.owner):0;
    const briefing=(state.game==="tow"?
      (owner?owner.name+" holds the field (+"+state.bonus+" VP).":orbit?"Warbands contest the field.":"No warband holds the field."):
      owner?owner.name+" holds orbit (+"+state.bonus+" VP).":orbit?"Orbit contested.":"No fleet overhead.")+
      (w.defence&&w.owner?" "+state.players.find(p=>p.id===w.owner).name+" has +"+w.defence+" defence.":"")+
      (defence?" "+D.terrain[w.type]+" gives "+state.players.find(p=>p.id===w.owner).name+" +"+defence+" VP.":"")+
      ops.briefing(state,e.world,e.enemy)+" "+(state.attrition?"Losses persist.":"Casualties return after this battle.");
    return {roster:p.roster,opponent:enemy.name,mission:"Battle for "+w.name,briefing,
      morale:H.morale(state,b),enemyRoster:enemy.roster,enemyForces:b.enemy,
      ownBonus:b.ownBonus,enemyBonus:b.enemyBonus,first:e.first,forces:b.own,saved:e.saved};
  }
  function ground(enemy){
    const b=S.ground(s,selected,enemy),opts=battleOptions(s,{world:selected,enemy});
    function line(p,units,bonus){
      return `<div class="cp-line"><b>${team(p)}</b><strong>+${bonus} VP</strong></div>
        <details><summary>${units.length} units · ${sum(units)}</summary>
        ${units.map(u=>msg(u.name+" · "+strength(u))).join("")}</details>`;
    }
    const note=Battle.moraleNote(opts.morale,player(s.turn).name,player(enemy).name);
    prompt(opts.mission,flag(label("Settlement battle · 1 AP","Ground engagement · 1 AP"),"swords")+
      line(player(s.turn),b.own,b.ownBonus)+line(player(enemy),b.enemy,b.enemyBonus)+
      (note?help(note):"")+
      help(opts.briefing)+msg("Track your deployed units in Battle Mode. Record enemy survivors when you finish, or enter both sides’ results here.")+
      select("First turn","first",option("own",player(s.turn).name,"own")+option("enemy",player(enemy).name,"own"))+
      button("manual","Enter tabletop result","edit",enemy,"cp-wide"),"Start Battle Mode",v=>{
        requireTurn();
        encounter={world:selected,enemy,first:v.first,saved:null};
        launchBattle();
      });
  }
  function launchBattle(){
    requireTurn();
    const opts=battleOptions(s,encounter);
    if(!Battle.validCampaign(opts))fail("Deployment could not be restored. Check your campaign file.");
    hide();saveCampaign();
    const ok=Battle.startCampaign(opts,progress=>{if(!receiving){encounter.saved=progress;commit();}},result=>{
      selected=encounter.world;page=0;
      mount();
      if(result&&encounter.type==="board")M.resolve(s,encounter,result);
      else if(result)resolveGround(encounter.enemy,result);
    });
    if(!ok){mount();notice("Unable to open battle. Return to the campaign to retry.");}
  }
  function resolveGround(enemy,result){
    const b=S.ground(s,selected,enemy);
    const note=Battle.moraleNote(H.morale(s,b),player(s.turn).name,player(enemy).name);
    const scores=(label,k,v,bonus)=>num(esc(label)+" (+"+bonus+")",k,v,0,9999999);
    const row=(u)=>num(esc(u.name)+" / "+u.remaining,"left-"+u.id,u.remaining,0,u.remaining);
    const choices=result?b.enemy:[...b.own,...b.enemy];
    const survivors=(p,units)=>`<details><summary>${esc(p.name)} · survivors</summary>${units.map(row).join("")}</details>`;
    prompt(label("Resolve settlement battle","Resolve ground battle"),flag(world(selected).name,"flag")+
      (note?help(note):"")+
      (result?help("Battle Mode recorded "+result.own+" – "+result.enemy+" VP before bonuses. "+
        result.losses.reduce((a,l)=>a+b.own.find(u=>u.source===l.source).remaining-l.remaining,0)+" friendly models lost."):
        msg(realm()?"Enter raw victory points. Terrain, field support and defences are added automatically.":"Enter raw victory points. Orbital support and defences are added automatically.")+
        pair(scores(player(s.turn).name,"own",0,b.ownBonus),scores(player(enemy).name,"other",0,b.enemyBonus)))+
      `<h3 id="cp-total"></h3>`+msg("Set the surviving model counts below. Unchanged units keep their existing damage. Wiping out a force overrides its score.")+
      (result?"":survivors(player(s.turn),b.own))+survivors(player(enemy),b.enemy)+
      msg(s.attrition?"Losses persist until you replace them.":"Strength resets after the battle."),
      "Apply result · 1 AP",v=>{
        const losses=(result?.losses||[]).map(l=>({id:b.own.find(u=>u.source===l.source).id,remaining:l.remaining,damage:l.damage}));
        for(const u of choices){
          const remaining=+v["left-"+u.id];
          if(remaining!==u.remaining)losses.push({id:u.id,remaining,damage:null});
        }
        applyOrder({type:"ground",world:selected,enemy,own:result?.own??+v.own,other:result?.enemy??+v.other,losses});
      });
    const form=box.querySelector("form");
    form.oninput=()=>{
      const v=Object.fromEntries(new FormData(form));
      $("#cp-total").textContent="Adjusted score · "+((result?.own??+v.own)+b.ownBonus)+" – "+((result?.enemy??+v.other)+b.enemyBonus);
    };
    form.oninput();
  }

  function handle(action,key){
    if(connecting||changing||resolving)return;
    if(aiming&&!["aim-to","cancel-aim","in","out","fit","full","focus"].includes(action))finishAim();
    if(root.classList.contains("cp-pass")){
      if(action==="handoff"){root.classList.remove("cp-pass");box.close();}
      return;
    }
    if(!draft&&s&&ops.handle(s,action,key,selected,editable()))return;
    if(["move","travel","ambush","toggle-units","duel","land","embark","repair","replace","ground","board","manual","end","resume","abandon","note","rename"].includes(action))requireTurn();
    switch(action){
      case "home":showHome();break;
      case "saved":{
        const list=$("#cp-home .ch-saves");
        list.querySelector(".ch-draft,[data-cp=load]")?.focus({preventScroll:true});
        list.scrollIntoView({block:"start"});
        break;
      }
      case "continue-draft":continueDraft();break;
      case "join":joinLink();break;
      case "pick-army":if(lobby()&&live.info().seat>=0&&!live.info().ready[live.info().seat])rosterRoom.pick(s,live.info());break;
      case "deploy-army":showDeployment(true);break;
      case "back-lobby":showDeployment(false);break;
      case "zone-focus":if(lobby()&&deploying&&world(key)){selectWorld(key);map.focus(key);$("#cp-layout").scrollTop=0;}break;
      case "reveal-room":coverSeats();break;
      case "ready":case "unready":deploymentAction(action);break;
      case "build-roster":buildRoster();break;
      case "launch-room":if(lobby())launchRoom();break;
      case "share-room":startSharing();break;
      case "vesper":starterScenario();break;
      case "copy-invite":shareLink(false);break;
      case "send-invite":shareLink(true);break;
      case "claim":case "release":manageRoom(action,key);break;
      case "close-room":
        prompt("Close live room?",msg(fogged()?"Delete this campaign and its private orders for everyone? Army lists in the builder stay on each device.":concealed()?"Delete all hidden deployments and close the room without revealing orders? Army lists in the builder stay on each device.":
          "Delete the shared map and disable the invitation for everyone. Each player keeps their last local copy."),"Close room",()=>manageRoom("close"));break;
      case "in":map.zoom(1.3);break;
      case "out":map.zoom(1/1.3);break;
      case "fit":map.reset();break;
      case "full":root.classList.toggle("cp-full");break;
      case "focus":map.focus(selected);$("#cp-layout").scrollTop=0;break;
      case "go":box.close();selectWorld(key);map.focus(key);break;
      case "force":commander=key;page=2;saveCampaign();paint(true);break;
      case "page":{
        const scrolled=$("#cp-layout").scrollTop>50;
        plot=null;page=+key;if(draft)saveCampaign();paint(true);
        if(scrolled)$("#cp-tabs").scrollIntoView({block:"start"});
        break;
      }
      case "play-guide":playGuide();break;
      case "suggest":{const [op,value]=key.split("/");handle(op,value);break;}
      case "approach":approach(key);break;
      case "approach-with":orders.drop(fleet(key).world,"@"+key,selected);break;
      case "locate-force":locateForce();break;
      case "help":guide();break;
      case "exit":leave();break;
      case "dismiss":box.close();break;
      case "library":library();break;
      case "new":beforeSwitch();stopLive();setup();mount();break;
      case "local-copy":case "load":loadSave(key,action==="local-copy");break;
      case "delete":
        prompt("Delete campaign?",msg("This removes the save on this device. Save your invitation or export a backup first. Live rooms stay open until the host closes them or they expire."),"Delete",()=>{
          if(id===key){beforeSwitch();stopLive();}
          if(CampaignLive.saved(key))CampaignLive.bind(key,null);
          try{localStorage.removeItem(prefix+key);}catch{}
          memory.delete(key);
          if(home){showHome();return;}
          if(id===key){setup();mount();}
          library();
        });break;
      case "import":$("#cp-import").click();break;
      case "export":if(!fogged()&&!concealed()){box.close();download(".campaign.json",JSON.stringify(pack()),s.name);}break;
      case "chronicle":
        box.close();download(".journal.txt",[s.name,games[game],...s.players.map(p=>p.name+" · "+p.score+" VP"),"",
          ...s.log.map(e=>"Round "+e.round+" · "+player(e.player).name+"\n"+e.text+"\n")].join("\n"),s.name);break;
      case "undo":history(past,future);break;
      case "redo":history(future,past);break;
      case "note":
        prompt("Journal entry",field("What happened?","text","",420),"Record",v=>{
          if(!v.text.trim())fail("Enter a note.");
          if(fogged()){applyOrder({type:"note",text:v.text.trim()});return;}
          const next=structuredClone(s);
          next.log.push({round:s.round,player:s.turn,text:v.text.trim()});
          checkpoint(next);box.close();paint(true);
        });break;
      case "rename":{
        const u=squad(key);
        prompt("Name this unit",field("Call sign","name",u.name,70),"Rename",v=>{
          if(!v.name.trim())fail("Enter a name.");
          if(fogged()){applyOrder({type:"rename",unit:key,name:v.name.trim()});return;}
          const next=structuredClone(s);
          next.units.find(unit=>unit.id===key).name=v.name.trim();
          next.log.push({round:s.round,player:s.turn,text:u.name+" renamed "+v.name.trim()+"."});
          checkpoint(next);box.close();paint();
        });break;
      }
      case "setup-step":page=+key;saveCampaign();paint(true);break;
      case "aim-to":finishAim(key);break;
      case "inspect":inspect(squad(key));break;
      case "aim-piece":startAim(key);break;
      case "choose-piece":orders.choose(key);break;
      case "cancel-aim":finishAim();break;
      case "split":case "merge":case "transfer":formationOrder(key,action);break;
      case "piece-here":formationOrder(squad(key).fleet,realm()?"split":"land",key);break;
      case "unload-piece":formationOrder(squad(key).fleet,"land",key);break;
      case "join-piece":orders.drop(squad(key).world,key,squad(key).world);break;
      case "cargo":{
        const f=fleet(key),units=s.units.filter(u=>u.fleet===key);
        prompt(f.name,flag(player(f.player).name,forceIcon())+msg(units.length?units.length+label(" attached · "," aboard · ")+sum(units):label("No regiments attached.","No units aboard."))+units.map(unitLine).join(""));
        break;
      }
      case "toggle-units":for(const x of box.querySelectorAll('[name="squad"]'))x.checked=key==="all";break;
      case "probe":planProbe(key);break;
      case "probe-here":planProbe(null,key);break;
      case "calendar":prompt("Seasons & terrain",calendar());break;
      case "raid-train":{
        requireTurn();
        const f=fleet(key),target=L.raidThreshold(s,f);
        prompt("Raid a supply train?",flag(f.name+" · "+world(f.world).name,"swords")+
          help("Roll "+target+"+ on a D6 to destroy the wagons."+
            (target===5?" Enemy warbands guard this road.":" There is no enemy escort here."))+
          msg("Target the first enemy train due to arrive. A successful raid sends its regiment back to reserve without refunding the RP. Each warband can try once per turn."),
          "Raid train · 1 AP",()=>applyOrder({type:"raid-train",fleet:f.id}));
        break;
      }
      case "ambush":
        prompt("Lay a woodland ambush?",flag(fleet(key).name,"eye")+
          help("The first enemy to march into "+world(fleet(key).world).name+" loses 1 cohesion.")+
          msg(ambushRule()),"Lay ambush · 1 AP",()=>applyOrder({type:"ambush",fleet:key}));
        break;
      case "move":plot=key;map.reset();paint(true);break;
      case "cancel-move":plot=null;paint(true);break;
      case "travel":{const [f,to]=key.split(":");applyOrder({type:"move",fleet:f,to});break;}
      case "land":case "embark":transfer(fleet(key),action==="land");break;
      case "duel":duel(...key.split(":").map(fleet));break;
      case "repair":applyOrder({type:"repair",fleet:key});break;
      case "replace":applyOrder({type:"replace",unit:key});break;
      case "ground":ground(key);break;
      case "board":M.board(s,key);break;
      case "manual":resolveGround(key);break;
      case "resume":launchBattle();break;
      case "abandon":
        prompt("Abandon engagement?",msg("Discard the battle counters and restore the original deployment. No orders will be spent."),"Abandon",()=>{
          requireTurn();encounter=null;box.close();commit();paint(true);
        });break;
      case "end":{
        const last=s.players.at(-1).id===s.turn;
        const after=s.players[(s.players.indexOf(player(s.turn))+1)%s.players.length];
        prompt(last?"Complete round "+s.round+"?":"Pass command?",
          flag(player(s.turn).name,"flag")+msg(s.ap+label(" unused AP will expire."," unused orders will expire."))+
          supplyWarning()+
          (last&&T.forecast(s)?.round===s.round+1?help("Next round · "+T.weather[T.forecast(s).star]):"")+
          (last&&!conquest()?M.objective(s):
            (last?s.players.filter(p=>!fogged()||p.id===s.viewer).map(p=>`<div class="cp-line"><b>${team(p)}</b><strong>+${S.income(s,p.id)} VP</strong></div>`).join(""):"")+
            msg(last?label("Score provinces free of enemy forces.","Score unblocked worlds.")+" The campaign ends at the round limit or victory target.":"Next to act · "+after.name)),
          "End turn",()=>applyOrder({type:"end"}));
        break;
      }
      default:
        if(lobby()&&action.startsWith("place-"))deploymentAction(action,key);
        else if(draft)setupAction(action,key);
    }
  }
  for(const el of [root,box])el.addEventListener("click",e=>{
    const b=e.target.closest("[data-cp]");
    if(!b||b.disabled)return;
    try{handle(b.dataset.cp,b.dataset.v);}catch(error){problem(error);}
  });
  root.addEventListener("change",e=>{
    const x=e.target;
    try{
      if(home&&x.name==="cp-edition")fromHome(x.value,showHome);
      else if(x.id==="cp-world")selectWorld(x.value);
      else if(lobby()&&x.name?.startsWith("place-"))deploymentAction(x.name,x.dataset.v,x.value);
      else if(draft)setDraft(x);
      else if(x.name==="filter"){unitFilter=x.value;paint();}
    }catch(error){paint();problem(error);}
  });
  document.querySelector("#cp-import").onchange=e=>importCampaign(e.target.files[0]);
  document.addEventListener("keydown",e=>{
    if(!active()||home||box.open||e.target.matches("input,select,textarea"))return;
    if(e.key==="Escape"&&aiming)finishAim();
    else if(e.key==="Escape"&&root.classList.contains("cp-full"))root.classList.remove("cp-full");
    else if(e.key==="Escape"&&plot){plot=null;paint(true);}
    else if(!draft&&(e.ctrlKey||e.metaKey)&&["z","y"].includes(e.key.toLowerCase())){
      e.preventDefault();handle(e.key==="y"||e.shiftKey?"redo":"undo");
    }
  });
  return {open,reopen,active,returnLobby};
})();
