"use strict";

// Included by publish.py only. Never open, request or cache a private book.
window.Offline=(()=>{
  const button=document.getElementById("offline");
  const root=new URL("./", location.href);
  const encoder=new TextEncoder(), decoder=new TextDecoder("utf-8",{fatal:true});
  const records=new Map();
  let shell=false, running=false, started=false, installPrompt, writeFailed=false, refreshTimer;
  const online=()=>navigator.onLine;
  const entities={lt:"<",gt:">",amp:"&",quot:'"',apos:"'"};
  function xml(text){
    return text.replace(/&(lt|gt|amp|quot|apos|#x[\da-fA-F]+|#\d+);/g,(_,key)=>
      entities[key]??String.fromCodePoint(key[1]==="x"?parseInt(key.slice(2),16):Number(key.slice(1))));
  }
  const timeout=(promise,ms)=>new Promise((resolve,reject)=>{
    const id=setTimeout(()=>reject(Error("Timed out")),ms);
    promise.then(resolve,reject).finally(()=>clearTimeout(id));
  });
  async function shellStatus(){
    if(!navigator.serviceWorker)return false;
    const release=document.querySelector('meta[name="app-release"]').content;
    const reg=online()?await navigator.serviceWorker.register("./sw.js?v="+release,{scope:"./",updateViaCache:"none"}):
      await navigator.serviceWorker.getRegistration(root.href);
    if(reg.scope!==root.href)throw Error("Unexpected worker scope");
    const {active}=await navigator.serviceWorker.ready;
    const channel=new MessageChannel();
    const reply=new Promise(resolve=>channel.port1.onmessage=ev=>resolve(ev.data===true));
    active.postMessage("check-shell",[channel.port2]);
    return reply;
  }
  async function download(file){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),30000);
    try {
      const response=await fetch(file.url,{credentials:"omit",referrerPolicy:"no-referrer",signal:controller.signal});
      if(!response.ok)throw Error("Reference unavailable");
      const bytes=encoder.encode((await response.text()).replace(/\r\n?/g,"\n"));
      const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
      if(Array.from(hash,b=>b.toString(16).padStart(2,"0")).join("")!==file.sha)
        throw Error("Unexpected reference revision");
      const json=file.url.endsWith(".json");
      return file.spans.map(([start,n])=>{
        const text=decoder.decode(bytes.subarray(start,start+n));
        return (json?JSON.parse(text):xml(text)).trim();
      });
    } finally {clearTimeout(timer);}
  }
  async function resolveFile(cache,record,file){
    // Only persist the requested fields. Changing the selection of fields invalidates the cache.
    const key=new URL("./references/"+record.id+"/"+file.key,root).href;
    const cached=await cache?.match(key).catch(()=>null);
    let strings=cached?await cached.json().catch(()=>null):null;
    if(!Array.isArray(strings)||strings.length!==file.spans.length||strings.some(s=>typeof s!=="string")){
      strings=await download(file);
      if(cache)await cache.put(key,new Response(JSON.stringify(strings))).catch(()=>{writeFailed=true;});
    }
    const data=window.catalogues[record.id];
    file.spans.forEach(([, ,targets],i)=>{
      for(const [id,field] of targets){
        if(field===undefined)data.rules[id].text=strings[i];
        else data.profiles[id].stats[field]=strings[i];
      }
    });
    record.complete.add(file);
    if(game===record.id){
      clearTimeout(refreshTimer);
      refreshTimer=setTimeout(refreshDescriptions,180);
    }
  }
  function state(){
    const all=[...records.values()];
    const complete=all.length===Object.keys(games).length&&all.every(r=>r.files.length&&r.complete.size===r.files.length);
    if(complete&&shell&&!writeFailed)return "ready";
    if(running)return "loading";
    return "partial";
  }
  function paint(){
    const status=state();
    button.dataset.status=status;
    const label=status==="ready"?(online()?"Ready offline":"Offline"):
      status==="loading"?"Saving offline…":"Offline setup";
    button.title=label;
    button.setAttribute("aria-label",label+" · Offline access");
    button.querySelector("span").textContent=label;
    const area=document.getElementById("offline-report");
    if(!area)return;
    area.querySelector("strong").textContent=label;
    const summary=status==="ready"?"All three games and their catalogue references are saved on this device.":
      status==="loading"?"Leave this page open while the app saves its files and community references.":
      writeFailed?"Browser storage is unavailable or full. Allow site storage or free up space, then retry.":
      !shell?"The app could not verify its offline files. Reconnect and reload this page.":"Some references are unavailable. Reconnect and retry to finish saving.";
    area.querySelector("p").textContent=summary;
    for(const [id,r] of records){
      const progress=area.querySelector("#save-"+id);
      progress.max=r.files.length||1;
      progress.value=r.complete.size;
      progress.nextElementSibling.textContent=r.files.length?Math.floor(100*r.complete.size/r.files.length)+"%":"—";
    }
    area.querySelector("#retry-offline").hidden=status!=="partial";
    area.querySelector("#install-app").hidden=!installPrompt;
  }
  function show(){
    dialog("Offline access",`<section id="offline-report">
        <strong role="status"></strong><p></p>
        ${Object.entries(games).map(([id,name])=>`<div class="save-row"><label for="save-${id}">${esc(name)}</label><progress id="save-${id}" max="1" value="0"></progress><span>0%</span></div>`).join("")}
        <button type="button" id="retry-offline" class="menu-btn" hidden>${icon("redo")}Retry offline setup</button>
        <button type="button" id="install-app" class="menu-btn" hidden>${icon("offline")}Install app</button>
      </section>
      <p>Bookmark this page and reopen it in the same browser. On iPad, use Safari’s Share menu and choose Add to Home Screen. Open the shortcut once online and check for “Ready offline” there.</p>
      <p>Rosters stay in this browser. Export a JSON backup before clearing site data or changing devices. Personal PDF libraries are separate from this site.</p>`);
    document.getElementById("retry-offline").onclick=()=>shell&&!writeFailed?prepare(game):location.reload();
    document.getElementById("install-app").onclick=async()=>{
      const event=installPrompt;
      installPrompt=null;
      paint();
      if(event)await event.prompt();
    };
    paint();
  }
  async function prepare(first){
    if(running)return;
    running=true;
    paint();
    const shellCheck=timeout(shellStatus(),90000).then(ok=>{shell=ok;},()=>{shell=false;});
    try {
      let cache;
      try{cache=await caches.open("armies-references-v1:"+root.href);}catch{}
      if(!cache)writeFailed=true;
      const ids=[first,...Object.keys(games).filter(id=>id!==first)];
      const waiting=new Map(ids.map(id=>[id,loadCatalogue(id)]));
      for(const id of ids) {
        if(!await waiting.get(id))continue;
        const r=records.get(id)||{id,files:window.catalogues[id].references,complete:new Set()};
        records.set(id,r);
        const pending=r.files.filter(file=>!r.complete.has(file));
        async function next(){
          while(pending.length){
            const file=pending.shift();
            try{await resolveFile(cache,r,file);}
            catch(error){ console.warn("Reference unavailable",file.url,error.message); }
            paint();
          }
        }
        await Promise.all(Array.from({length:6},next));
      }
    } finally {
      await shellCheck;
      running=false;
      paint();
      clearTimeout(refreshTimer);
      refreshDescriptions();
    }
  }
  window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;if(started)paint();});
  window.addEventListener("appinstalled",()=>{installPrompt=null;paint();});
  window.addEventListener("online",()=>{if(started&&state()==="partial")prepare(game);else paint();});
  window.addEventListener("offline",paint);
  return {
    start(id){
      if(started)return;
      started=true;
      button.hidden=false;
      button.onclick=show;
      prepare(id);
    },
    missing(){
      if(running)return "Loading community references…";
      if(state()==="partial")return "Reference unavailable. Open Offline access to retry.";
    }
  };
})();
