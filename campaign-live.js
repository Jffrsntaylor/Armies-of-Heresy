"use strict";

// A room has a read capability, an independent encryption key (both in the
// URL fragment), and a seat credential which stays on the receiving device.
const CampaignLive=(()=>{
  const endpoint="https://armies-of-heresy-rooms.elegantstoat64.chatgpt.site/v1";
  const home="https://jffrsntaylor.github.io/Armies-of-Heresy/campaign.html";
  const prefix="aoh.rooms.v1.",encoder=new TextEncoder();
  const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,"0")).join("");
  const valid=code=>typeof code==="string"&&/^[0-9a-f]{64}\.[0-9a-f]{64}$/.test(code);
  const read=k=>{try{return localStorage.getItem(prefix+k);}catch{return null;}};
  function remember(k,v){
    try{
      if(v)localStorage.setItem(prefix+k,v);
      else localStorage.removeItem(prefix+k);
    }catch{throw Error("Enable browser storage to keep your seat.");}
  }
  function link(game,code){return home+"?campaign="+game+"#room="+code;}
  function invitation(){
    const code=new URLSearchParams(location.hash.slice(1)).get("room");
    if(code!=null)try{history.replaceState(null,"",location.pathname+location.search);}catch{}
    return code;
  }
  function failure(message,kind){return Object.assign(new Error(message),{kind});}
  const {cryptKey,seal,unseal,wrap,unwrap}=CampaignWire;
  const turn=data=>data.state.players.findIndex(p=>p.id===data.state.turn);
  const publicFields=data=>({turn:turn(data),locked:!!data.encounter});
  function tagPurchases(s){
    for(const p of s.players){
      const sources=new Map(BattleUnits.build(db,p.roster).map(card=>[card.id,card.key]));
      for(const u of s.units.filter(u=>u.player===p.id)){
        u.purchase=sources.get(u.source);
        if(!u.purchase)throw Error("A deployed unit is missing its roster entry.");
      }
    }
    return s;
  }
  function connect(code,hooks){
    if(!valid(code))throw Error("This invitation is incomplete. Ask for the full link.");
    if(!globalThis.crypto?.subtle)throw Error("Open the secure GitHub Pages app to use live rooms.");
    const [room,secret]=code.split(".");
    const device=read("device."+room)||random();
    remember("device."+room,device);
    const key=cryptKey(secret);
    let meta,queued,paused=false,busy=false,writing=false,stopped=false,timer,retry=0,online=false,force=false;
    let base,template,entries,ready,invalid,chosen,blind=false,revealed=false;
    const info=()=>({code,...meta,online,sending:!!queued||writing||paused,ready,invalid,blind,revealed,
      chosen,choice:entries?.[meta.seat],original:base?.state});
    function clearSetup(){
      base=template=entries=ready=invalid=chosen=undefined;
      blind=revealed=false;
    }
    async function refereeBoard(s,seat){
      const state=tagPurchases(structuredClone(s));
      // The referee needs model counts and strategic locations. Encrypt the
      // private loadout of each purchase separately with the invitation key.
      const k=await key;
      for(const [i,p] of state.players.entries()){
        if(seat!==undefined&&i!==seat)continue;
        p.roster.units=await Promise.all(p.roster.units.map(async unit=>({
          key:unit.key,box:await seal(k,room,"card."+p.id+"."+unit.key,unit)
        })));
      }
      if(seat!==undefined)return CampaignFog.seat(state,seat);
      state.log=[];
      return state;
    }
    async function personalMap(next,value){
      const packet=await unwrap(room,"view."+next.rev,value);
      const {state}=packet,k=await key;
      for(const p of state.players){
        p.roster.units=await Promise.all(p.roster.units.map(item=>unseal(k,room,"card."+p.id+"."+item.key,item.box)));
      }
      const encounter=packet.encounter?await unseal(k,room,"battle",packet.encounter):null;
      const selected=encounter?.world||state.fleets.find(f=>f.player===state.viewer&&f.hull)?.world||
        state.sight[0]||state.worlds[0].id;
      const data={format:"campaign/v1",state:CampaignFog.contacts(state),encounter,selected,at:Date.now()};
      hooks.validate(data,true);
      clearSetup();
      if(next.lobby){
        blind=revealed=true;
        chosen=ready=next.taken.slice();invalid=ready.map(()=>false);
      }
      return data;
    }
    async function send(op,extra={}){
      const controller=new AbortController(),watch=setTimeout(()=>controller.abort(),10500);
      try{
        const r=await fetch(endpoint,{method:"POST",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",
          signal:controller.signal,body:JSON.stringify({room,device,op,rev:meta?.rev,...extra})});
        const result=await r.json();
        if(r.ok&&(Number.isSafeInteger(result.rev)||op==="close"&&result.closed))return result;
        if(result.error==="closed")throw failure("This room was closed or expired.","closed");
        if(result.error==="waiting")throw failure("Every seated commander must mark their deployment ready.","waiting");
        if(result.error==="upgrade")throw failure("Refresh the app to use deployment in this room.","upgrade");
        if(result.error==="size")throw failure("This room is too large. Reduce the starting forces.","oversize");
        if(result.error==="order")throw failure("The order could not be carried out. Check your deployment, supply line and available forces.","order");
        if(result.error==="changed"||result.error==="forbidden")
          throw failure("Another device took that action or seat first. Getting the latest map.","conflict");
        throw Error("Invalid room response");
      }catch(e){if(e.kind)throw e;throw failure("Cannot reach the live room. Check your connection and try again.","network");}
      finally{clearTimeout(watch);}
    }
    // The room keeps the original deployment immutable until launch. Only a
    // seat's owner can change its encrypted contribution. Decode the initial
    // map and each contribution independently, then rebuild from catalogue IDs.
    async function decode(next,snapshot){
      if(next.fog&&snapshot?.fog)return personalMap(next,snapshot.fog);
      if(!next.lobby){
        const data=await unseal(await key,room,next.rev,snapshot);
        hooks.validate(data);
        clearSetup();
        return data;
      }
      if(!template){
        const original=await unseal(await key,room,1,snapshot.base);
        hooks.validate(original);
        if(original.encounter||original.state.players.length!==next.taken.length)throw Error("Invalid lobby.");
        template=original;
      }
      blind=!!snapshot.blind;revealed=!blind||snapshot.revealed===true;
      base=template;
      if(blind){
        // Reconstruct from the neutral board on every seat change. Never
        // reuse private positions after leaving a seat, even on this device.
        const plans=await Promise.all(next.taken.map(async(_,i)=>{
          if(!revealed&&i!==next.seat)return null;
          return unseal(await key,room,"start."+i,snapshot.plans[i]);
        }));
        const state=CampaignMuster.restore(template.state,plans.map(p=>p?.deployment??null));
        if(revealed)state.log=plans[next.host].log;
        base={...template,state,selected:plans[next.host]?.selected||template.selected};
        hooks.validate(base);
      }
      const choices=next.taken.map(()=>null),bad=next.taken.map(()=>false);
      let state=base.state;
      for(const [i,item] of snapshot.entries.entries()){
        if(!item||!revealed&&i!==next.seat)continue;
        try{
          const pick=await unseal(await key,room,"army."+i+"."+item.rev,item.payload);
          if(!pick||(!pick.roster&&pick.keep!==true))throw Error("Invalid roster.");
          if(snapshot.deployment&&(typeof pick.ready!=="boolean"||item.ready!==pick.ready))
            throw Error("Invalid deployment status.");
          choices[i]=pick;
          const proposed=hooks.muster(base.state,choices);
          hooks.validate({...base,state:proposed});
          state=proposed;
        }catch{
          // A bad submission must never prevent the host freeing its seat.
          choices[i]=null;bad[i]=true;
        }
      }
      entries=choices;invalid=bad;
      const hidden=i=>!revealed&&i!==next.seat;
      chosen=choices.map((choice,i)=>hidden(i)?!!snapshot.entries[i]?.chosen:!!choice);
      // A saved army and a final deployment are distinct. Rooms created
      // before deployment support keep their previous confirmation semantics.
      ready=choices.map((choice,i)=>hidden(i)?!!snapshot.entries[i]?.ready:
        !bad[i]&&(choice?.ready??(!snapshot.deployment&&(i===next.host||!!choice))));
      return {...base,state};
    }
    const diff=(a,b)=>!a||a.write!==b.write||a.seat!==b.seat||a.lobby!==b.lobby||String(a.taken)!==String(b.taken);
    function schedule(ms){
      clearTimeout(timer);
      if(stopped||paused)return;
      timer=setTimeout(tick,ms??(queued?25:document.hidden?12000:1650));
    }
    function stop(){
      stopped=true;clearTimeout(timer);
      document.removeEventListener("visibilitychange",wake);window.removeEventListener("online",wake);
    }
    const wake=()=>{if(!busy)schedule(0);};
    function listen(){
      document.addEventListener("visibilitychange",wake);window.addEventListener("online",wake);schedule();
    }
    function markFailure(error){
      if(stopped)return;
      if(error.kind==="closed"||error.kind==="invalid"){
        stop();hooks.closed(error.message);return;
      }
      if(error.kind==="conflict"){
        force=true;queued=null;hooks.warn(error.message);
      }else if(error.kind==="size"){
        queued=null;stop();hooks.closed(error.message);return;
      }else retry=Math.min(retry+1,4);
      const wasOnline=online;
      online=false;
      if(wasOnline)hooks.access();
      hooks.status();
    }
    async function tick(){
      if(stopped||busy||paused)return;
      busy=true;
      const current=queued;
      try{
        const wasOnline=online;
        if(current&&!force){
          writing=true;queued=null;
          const result=meta.fog?
            await send("battle",{encounter:current.encounter?await seal(await key,room,"battle",current.encounter):null}):
            await send("write",{snapshot:await seal(await key,room,meta.rev+1,current),...publicFields(current)});
          delete result.snapshot;
          if(stopped)return;
          const changed=diff(meta,result);
          meta=result;online=true;writing=false;
          if(changed||!wasOnline)hooks.access();
          hooks.status();
        }else{
          const result=await send("read",{rev:force?0:meta.rev});
          if(stopped)return;
          const {snapshot,...next}=result;
          const changed=diff(meta,next);
          if(snapshot){
            let data;
            try{data=await decode(next,snapshot);}
            catch{throw failure("This campaign requires a newer app or different catalogue.","invalid");}
            if(stopped)return;
            if(queued)hooks.warn("A newer order arrived. This device has resynchronised.");
            queued=null;meta=next;online=true;force=false;
            hooks.receive(data);
          }else{
            meta=next;online=true;
            if(changed||!wasOnline)hooks.access();
          }
          if(!wasOnline)hooks.status();
        }
        retry=0;
      }catch(error){
        writing=false;
        if(current&&!queued)queued=current;
        markFailure(error);
      }finally{
        busy=false;
        schedule(retry?Math.min(15000,1000*2**retry):undefined);
      }
    }
    async function start(data,seat,lobby=false){
      if(data){
        let plans;
        const initial=data.state;
        if(lobby){
          // Invitations share a key. Keep actual placements and the scenario
          // briefing out of the shared template, even for unchanged armies.
          plans=await Promise.all(initial.players.map(async(_,i)=>seal(await key,room,"start."+i,{
            deployment:CampaignMuster.deployment(initial,i),...(i===seat?{log:initial.log,selected:data.selected}:{})
          })));
          data={format:data.format,state:CampaignMuster.mask(initial),at:data.at,selected:initial.worlds[0].id,encounter:null};
          hooks.validate(data);
        }
        const snapshot=await seal(await key,room,1,data);
        if(plans&&(plans.some(p=>p.length>250000)||snapshot.length+plans.join("").length>718000))
          throw Error("The starting deployments are too large for this room. Reduce the starting forces.");
        if(initial.fog&&!lobby)throw Error("Set up a new fog campaign before the first turn.");
        const fog=initial.fog?await wrap(room,"initial",await refereeBoard(initial)):undefined;
        meta=await send("create",{seat,count:initial.players.length,snapshot,lobby,deployment:lobby,blind:lobby,plans,fog,...publicFields(data)});
        if(fog&&!meta.referee)throw Error("This room service does not support fog of war.");
        if(lobby){
          if(!meta.lobby||!meta.blind)throw Error("Private deployment is unavailable. Please try again.");
          data=await decode(meta,{base:snapshot,plans,entries:meta.taken.map(()=>null),deployment:true,blind:true});
        }
      }else{
        const result=await send("read");
        data=await decode(result,result.snapshot);
        delete result.snapshot;meta=result;
      }
      online=true;listen();return data;
    }
    async function manage(op,seat,data){
      if(op==="order"&&meta.fog){
        for(let n=0;n<200&&online&&!stopped&&(queued||writing);n++)await new Promise(r=>setTimeout(r,40));
      }
      if(queued||writing||paused)throw Error("Wait for the current order to finish saving.");
      paused=true;
      const requested=meta.rev,wasLobby=meta.lobby,pendingPick=entries?.[seat];
      try{
        while(busy)await new Promise(r=>setTimeout(r,40));
        if(stopped||queued)throw Error("Please reopen the live room.");
        if(op==="muster"&&meta.rev!==requested&&JSON.stringify(pendingPick)!==JSON.stringify(entries?.[seat]))
          throw Error("This army changed on another tab. Review the latest deployment.");
        const attempts=wasLobby?meta.taken.length+1:1;
        for(let attempt=0;attempt<attempts;attempt++){
          if(stopped||meta.lobby!==wasLobby)throw Error("Campaign setup has changed.");
          const extra={seat};
          if(wasLobby&&blind&&revealed&&op!=="launch"&&op!=="close")
            throw Error("Deployments are already locked.");
          if(op==="reveal"&&(!meta.owner||!blind||meta.rev!==requested))
            throw Error("Check the latest seats before locking deployments.");
          if(op==="muster"){
            if(!meta.lobby||meta.seat!==seat||seat<0)throw Error("Claim an army before choosing a list.");
            if(typeof data.ready!=="boolean")throw Error("Check your deployment status.");
            extra.ready=data.ready;
            const choices=entries.slice();choices[seat]=data;
            const proposal={...base,state:hooks.muster(base.state,choices)};
            hooks.validate(proposal);
            if(proposal.state.fog&&data.ready)
              extra.force=await wrap(room,"force."+seat+"."+(meta.rev+1),await refereeBoard(proposal.state,seat));
            if(encoder.encode(JSON.stringify(proposal)).length>524000)throw Error("This room is too large. Choose a smaller army.");
            extra.payload=await seal(await key,room,"army."+seat+"."+(meta.rev+1),data);
            if(extra.payload.length>250000)throw Error("This army is too large for a live room.");
          }else if(op==="launch"){
            if(!meta.lobby||!meta.owner||meta.rev!==requested||!revealed)throw Error("Review the locked deployments before starting.");
            if(!meta.fog){
              hooks.validate(data);
              Object.assign(extra,publicFields(data),{snapshot:await seal(await key,room,meta.rev+1,data)});
            }
          }else if(op==="order"){
            if(!meta.fog||meta.lobby||meta.rev!==requested||!meta.write)throw Error("Review the latest map before giving an order.");
            extra.order=await wrap(room,"order."+meta.rev,data);
          }
          let result;
          try{result=await send(op,extra);}
          catch(error){
            // Simultaneous picks for different armies are independent.
            // Rebase that one seat only. Never retry a launch automatically.
            if(error.kind!=="conflict"||!wasLobby)throw error;
            const {snapshot,...next}=await send("read",{rev:0});
            const previous=meta.rev,oldPick=entries?.[seat];
            const updated=await decode(next,snapshot);
            if(stopped)return;
            meta=next;online=true;hooks.receive(updated);
            const free=op==="claim"&&!next.taken[seat]&&next.seat<0;
            const unchanged=op==="muster"&&next.seat===seat&&JSON.stringify(oldPick)===JSON.stringify(entries?.[seat]);
            if(next.lobby&&next.rev>previous&&(free||unchanged)&&attempt+1<attempts)continue;
            throw error;
          }
          if(stopped)return;
          if(op==="close"){stop();hooks.closed("Live room closed. The invitation no longer works.");return;}
          const {snapshot,...next}=result;
          const update=snapshot?await decode(next,snapshot):null;
          if(stopped)return;
          if(op==="launch")clearSetup();
          meta=next;online=true;
          if(update)hooks.receive(update);
          else if(op==="launch")hooks.receive(data);
          else hooks.access();
          return;
        }
      }catch(e){
        if(e.kind==="closed"||e.kind==="conflict"&&!wasLobby)markFailure(e);
        throw e;
      }finally{paused=false;if(!stopped){if(wasLobby)hooks.access();wake();}}
    }
    function publish(data){
      if(stopped||!meta||meta.lobby)return;
      queued=structuredClone(data);hooks.status();
      if(!busy)schedule(20);
    }
    return {info,start,publish,manage,stop,wake};
  }
  return {connect,link,tagPurchases,invite:()=>random()+"."+random(),valid,invitation,
    local:code=>read("local."+code.split(".")[0]),
    saved:id=>read("code."+id),
    bind(id,code){remember("code."+id,code);if(code)remember("local."+code.split(".")[0],id);}};
})();
