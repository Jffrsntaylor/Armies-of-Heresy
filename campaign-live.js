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
  async function cryptKey(hex){
    const key=new Uint8Array(hex.match(/../g).map(pair=>parseInt(pair,16)));
    return crypto.subtle.importKey("raw",key,"AES-GCM",false,["encrypt","decrypt"]);
  }
  const label=(room,rev)=>encoder.encode("Armies • "+room+" • "+rev);
  function base64(bytes){
    let out="";
    for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(out);
  }
  async function seal(key,room,rev,data){
    const plain=encoder.encode(JSON.stringify(data));
    if(plain.length>524000)throw failure("This campaign is too large for a live room. Export a local copy.","size");
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const bytes=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:label(room,rev)},key,plain));
    return base64(iv)+base64(bytes);
  }
  async function unseal(key,room,rev,value){
    try{
      const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));
      const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12),additionalData:label(room,rev)},key,bytes.slice(12));
      return JSON.parse(new TextDecoder().decode(plain));
    }catch{throw failure("Cannot open this room. Check that you copied the whole link.","invalid");}
  }
  const turn=data=>data.state.players.findIndex(p=>p.id===data.state.turn);
  const publicFields=data=>({turn:turn(data),locked:!!data.encounter});
  function connect(code,hooks){
    if(!valid(code))throw Error("This invitation is incomplete. Ask for the full link.");
    if(!globalThis.crypto?.subtle)throw Error("Open the secure GitHub Pages app to use live rooms.");
    const [room,secret]=code.split(".");
    const device=read("device."+room)||random();
    remember("device."+room,device);
    const key=cryptKey(secret);
    let meta,queued,paused=false,busy=false,writing=false,stopped=false,timer,retry=0,online=false,force=false;
    const info=()=>({code,...meta,online,sending:!!queued||writing});
    async function send(op,extra={}){
      const controller=new AbortController(),watch=setTimeout(()=>controller.abort(),10500);
      try{
        const r=await fetch(endpoint,{method:"POST",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",
          signal:controller.signal,body:JSON.stringify({room,device,op,rev:meta?.rev,...extra})});
        const result=await r.json();
        if(r.ok&&(Number.isSafeInteger(result.rev)||op==="close"&&result.closed))return result;
        if(result.error==="closed")throw failure("The room was closed or expired. Your last local copy is still available.","closed");
        if(result.error==="changed"||result.error==="forbidden")
          throw failure("Another device took that action or seat first. Getting the latest map.","conflict");
        throw Error("Invalid room response");
      }catch(e){if(e.kind)throw e;throw failure("Cannot reach the live room. Check your connection and try again.","network");}
      finally{clearTimeout(watch);}
    }
    const diff=(a,b)=>!a||a.write!==b.write||a.seat!==b.seat||String(a.taken)!==String(b.taken);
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
          const snapshot=await seal(await key,room,meta.rev+1,current);
          const result=await send("write",{snapshot,...publicFields(current)});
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
            const data=await unseal(await key,room,next.rev,snapshot);
            if(stopped)return;
            try{hooks.validate(data);}catch{throw failure("This campaign requires a newer app or different catalogue.","invalid");}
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
    async function start(data,seat){
      if(data){
        const snapshot=await seal(await key,room,1,data);
        meta=await send("create",{seat,count:data.state.players.length,snapshot,...publicFields(data)});
      }else{
        const result=await send("read");
        data=await unseal(await key,room,result.rev,result.snapshot);
        hooks.validate(data);
        delete result.snapshot;meta=result;
      }
      online=true;listen();return data;
    }
    async function manage(op,seat){
      if(queued||writing||paused)throw Error("Wait for the current order to finish saving.");
      paused=true;
      try{
        while(busy)await new Promise(r=>setTimeout(r,40));
        if(stopped||queued)throw Error("Please reopen the live room.");
        const result=await send(op,{seat});
        if(op==="close"){stop();hooks.closed("Live room closed. The invitation no longer works.");return;}
        meta=result;online=true;hooks.access();
      }catch(e){
        if(e.kind==="closed")markFailure(e);
        throw e;
      }finally{paused=false;wake();}
    }
    function publish(data){
      if(stopped||!meta)return;
      queued=structuredClone(data);hooks.status();
      if(!busy)schedule(20);
    }
    return {info,start,publish,manage,stop,wake};
  }
  return {connect,link,invite:()=>random()+"."+random(),valid,invitation,
    local:code=>read("local."+code.split(".")[0]),
    saved:id=>read("code."+id),
    bind(id,code){remember("code."+id,code);if(code)remember("local."+code.split(".")[0],id);}};
})();
