"use strict";
// Use --local for the shared-device test without a room.
// Opt-in live test. Two fictional armies and a spectator in independent
// profiles. The room is closed on success and on assertion failures.
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const entry=process.env.PAGES_URL?new URL("campaign.html",process.env.PAGES_URL).href:pathToFileURL(resolve("index.html")).href;
const endpoint="https://armies-of-heresy-rooms.elegantstoat64.chatgpt.site/v1";
const act=(p,a,v)=>p.locator('[data-cp="'+a+'"]'+(v===undefined?"":'[data-v="'+v+'"]')+':visible').first().click();
const submit=p=>p.click("#cp-dialog[open] [type=submit]");
const world=(p,id)=>p.selectOption("#cp-world",id);
async function move(p,fleet,from,to){
  await world(p,from);await act(p,"move",fleet);await act(p,"travel",fleet+":"+to);
}
const fit=async p=>assert.deepEqual(await p.evaluate(()=>Array.from(document.querySelectorAll(
  "#campaign,#cp-head,#cp-layout,#cp-panel,#cp-foot,.cp-lobby,.cp-lobby-seat,.cp-sightings,#cp-live,#cp-dialog[open],#cp-dialog[open] .cp-content"))
  .filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>x.id||x.className)),[]);
const prefix="armies-of-heresy.campaign.v1.";
const save=p=>p.evaluate(k=>JSON.parse(localStorage[k+sessionStorage[k+"open.id"]]),prefix);
const calls={
  p0u0:"Jade Outpost",p0u4:"Amber Levy",p0u6:"Frost Engine",
  p1u0:"Scarlet Sentry",p1u1:"Sable Cargo",p1u2:"Glass Sentinel",p1u7:"Dawn Reserve"
};
const note="Quiet signal seven";

// Build the complete expected history from a commander's last live view.
// Only identity, position and time may survive. No roster or damage data.
function lost(s,world,cleared){
  const reports=[];
  for(const piece of [...s.fleets,...s.units]){
    if(piece.player===s.viewer)continue;
    const {id,name,player,fleet}=piece;
    if((piece.world||s.fleets.find(f=>f.id===fleet)?.world)!==world)continue;
    const report={id,name,player,world,round:s.round,turn:s.turn,cleared};
    reports.push(fleet===undefined?{...report,kind:"fleet"}:{...report,kind:"unit",fleet});
  }
  assert(reports.length>0);
  return reports;
}
const byId=(a,b)=>a.id.localeCompare(b.id);
async function report(p,site,marker,round,turn,cleared){
  await act(p,"page",1);
  const sightings=p.locator("#cp-panel .cp-sightings");
  const labels=await sightings.allInnerTexts();
  assert.match(labels.join(" "),marker);
  const stamp=new RegExp("Round "+round+"\\s*·\\s*Turn "+turn,"i");
  assert.match(labels.join(" "),stamp);
  assert.equal(await sightings.locator("[data-cp=inspect]").count(),0);
  await fit(p);
  await sightings.locator('[data-cp=go][data-v="'+site+'"]').first().click();
  assert.equal(await p.inputValue("#cp-world"),site);
  const orders=(await sightings.allInnerTexts()).join(" ");
  const caption=await p.getAttribute("#cp-chart canvas","aria-label");
  if(cleared){
    assert.doesNotMatch(orders,marker);assert.doesNotMatch(caption,/Last seen/i);
  }else{
    assert.match(orders,marker);assert.match(orders,stamp);
    assert.match(caption,/Fog of war/i);assert.match(caption,/Last seen/i);assert.match(caption,stamp);
  }
  await fit(p);
}

// Give each piece a known location without relying on the app's visibility
// algorithm. A Guard outpost on Morholt tests the rival's home world.
async function draft(p){
  const set=(name,value)=>p.selectOption('#campaign [name="'+name+'"]',value);
  await p.goto(entry+"?campaign=fifth",{waitUntil:"commit"});
  await p.waitForSelector("#cp-home [data-cp=new]",{timeout:95000});
  await act(p,"new");
  assert(!await p.isChecked("#campaign [name=fog]"));
  await p.check("#campaign [name=fog]");
  await act(p,"page",1);await set("planet","w1");
  await p.check('#campaign [name=link][value="w3"]');
  await act(p,"page",3);
  for(const [player,positions] of [
    ["p0",{p0u0:"w3",p0u6:"reserve"}],
    ["p1",{p1u1:"p1f0",p1u2:"w2",p1u7:"reserve"}]
  ]){
    await set("commander",player);
    for(const [id,name] of Object.entries(calls))if(id.startsWith(player)){
      const input=p.locator('#campaign [name="unit-'+id+'"]');
      await input.fill(name);await input.blur();
    }
    for(const [id,destination] of Object.entries(positions))await set("location-"+id,destination);
  }
}

async function invite(p){
  await act(p,"share-room");
  assert(await p.isChecked("#cp-dialog [name=roomFog]"));
  await fit(p);await submit(p);
  await p.waitForSelector("#cp-invite");
  const link=new URL(await p.inputValue("#cp-invite"));
  await act(p,"dismiss");
  return link;
}

async function handoff(p){
  await p.waitForSelector("#cp-dialog[open] [data-cp=handoff]");
  await p.keyboard.press("Escape");
  assert(!await p.isVisible("#cp-chart canvas"));
  assert(!await p.isVisible("#cp-panel"));
  await act(p,"handoff");
  await p.waitForSelector("#cp-chart canvas");
  await fit(p);
}

async function localBattle(p){
  let requests=0;
  await p.route(endpoint,r=>{requests++;return r.abort();});
  await draft(p);
  await p.selectOption('#campaign [name=commander]',"p0");
  await p.selectOption('#campaign [name=location-p0u4]',"w1");
  await act(p,"start");await handoff(p);
  await act(p,"page",1);
  assert.match(await p.innerText("#cp-panel"),/Amber Levy/);
  assert.doesNotMatch(await p.innerText("#cp-panel"),/Glass Sentinel|Dawn Reserve/);
  await world(p,"w1");await act(p,"ground");await submit(p);
  await p.waitForSelector(".battle-card");
  const levy=p.locator(".battle-card").filter({hasText:"Amber Levy"}).first();
  await levy.locator('[data-battle=adjust][data-amount="-1"]').first().click();
  if(await p.isVisible("button[data-panel=catalogue]"))await p.click("button[data-panel=catalogue]");
  await p.click("[data-battle=points]");
  await p.fill('#modal [name="own"]',"5");await p.click("#modal [type=submit]");
  await p.reload();await act(p,"resume");await p.waitForSelector(".battle-card");
  assert.match(await levy.innerText(),/19 \/ 20/);
  await p.click("[data-battle=finish]");await p.click("#modal [type=submit]");
  await submit(p);await act(p,"dismiss");
  const full=(await save(p)).state;
  assert.equal(full.fog,true);assert.equal(full.units.length,15);
  assert.equal(full.worlds[1].owner,"p0");
  assert.equal(full.units.find(u=>u.id==="p0u4").remaining,19);
  await act(p,"end");await submit(p);await handoff(p);
  await act(p,"page",1);
  assert.match(await p.innerText("#cp-panel"),/Glass Sentinel/);
  assert.doesNotMatch(await p.innerText("#cp-panel"),/Jade Outpost|Frost Engine/);
  await p.reload();await handoff(p);
  await world(p,"w3");
  assert.match(await p.getAttribute("#cp-chart canvas","aria-label"),/Fog of war/);
  await move(p,"p1f0","w1","w3");
  await report(p,"w1",/Amber Levy/,1,2,false);
  await p.reload();await handoff(p);
  await report(p,"w1",/Resolute/,1,2,false);
  await move(p,"p1f0","w3","w1");
  await report(p,"w3",/Jade Outpost/,1,2,false);
  await world(p,"w1");
  assert.doesNotMatch(await p.getAttribute("#cp-chart canvas","aria-label"),/Last seen/i);
  await act(p,"page",1);
  assert.doesNotMatch((await p.locator(".cp-sightings").allTextContents()).join(" "),/Amber Levy|Resolute/);
  await p.selectOption('#cp-panel [name="filter"]',{label:"Last known positions"});
  assert.match(await p.innerText("#cp-panel .cp-sightings"),/Jade Outpost/);
  assert.equal(await p.locator("#cp-panel [data-cp=inspect]").count(),0);
  await fit(p);
  assert.equal(requests,0);
  console.log("Local fog, Guard ground combat, casualty persistence, handoff, dated sightings, reload and no room traffic passed.");
}

function expected(viewer,guard,chaos,embarked){
  const locations=viewer==="p0"?[guard,"w3"]:viewer==="p1"?[chaos,"w2"]:[];
  if(viewer==="p1"&&!embarked)locations.push("w1");
  const sight=[...new Set(locations)].sort();
  const units=[],fleets=[],purchases=[new Set(),new Set()];
  const ground={p0u0:"w3",p1u2:"w2"};
  if(!embarked)for(const n of [0,3,4,5,6])ground["p1u"+n]="w1";
  for(const [i,orbit] of [guard,chaos].entries()){
    const player="p"+i;
    if(sight.includes(orbit))fleets.push([player+"f0",orbit]);
    for(let n=0;n<(i===0?7:8);n++){
      const id=player+"u"+n,reserve=id==="p0u6"||id==="p1u7";
      if(player!==viewer&&(reserve||!sight.includes(ground[id]||orbit)))continue;
      units.push(id);
      // The Guard platoon is one catalogue purchase split into four squads.
      purchases[i].add(i===0&&n>=1&&n<=4?"platoon":id);
    }
  }
  return {sight,units,fleets,purchases};
}

async function check(p,viewer,guard,chaos,embarked=false,reports=[]){
  const local=await save(p),s=local.state;
  assert.equal(s.fog,true);assert.equal(s.viewer,viewer);
  assert.equal(s.worlds.find(w=>w.id==="w3").owner,"p1");
  const {sight,units,fleets,purchases}=expected(viewer,guard,chaos,embarked);
  assert.deepEqual(s.sight.slice().sort(),sight);
  assert.deepEqual(s.units.map(u=>u.id).sort(),units);
  assert.deepEqual(s.fleets.map(f=>[f.id,f.world]).sort(),fleets);
  for(const [i,player] of s.players.entries()){
    assert.equal(player.roster?.units?.length||0,purchases[i].size);
  }
  assert.deepEqual(s.lastSeen.slice().sort(byId),reports.slice().sort(byId));
  assert(!Object.hasOwn(s,"sightings"));
  const snapshot=JSON.stringify({...local,state:{...s,lastSeen:undefined}});
  for(const [id,label] of Object.entries(calls)){
    if(!units.includes(id))assert(!snapshot.includes(label),"Save retained an out-of-sight unit "+id);
    else assert.equal(s.units.find(u=>u.id===id).name,label);
  }
  for(const [id,name] of [["p0f0","Resolute"],["p1f0","Nightfall"]]){
    if(!fleets.some(([fleet])=>fleet===id))assert(!snapshot.includes(name),"Save retained an out-of-sight fleet "+id);
  }
  if(viewer!=="p0")assert(!snapshot.includes(note));
  assert(s.log.every(e=>e.player===viewer),"Journal contained another player's orders");
  await fit(p);
}

async function inspectCargo(p,ship,id){
  await act(p,"cargo",ship);
  await p.click('#cp-dialog [data-cp=inspect][data-v="'+id+'"]');
  const detail=await p.textContent("#cp-dialog");
  assert(detail.includes(calls[id]));
  assert.match(detail,/fielded equipment/i);
  assert.equal(await p.locator("#cp-dialog [data-cp=rename]:enabled").count(),0);
  await fit(p);
}

async function noContact(p,pattern){
  assert(!await p.isVisible("#cp-dialog[open]"),"Contact dialog remained open after withdrawal");
  const {lastSeen}=(await save(p)).state;
  for(const tab of [1,2,3,0]){
    await act(p,"page",tab);
    const history=p.locator("#cp-panel .cp-sightings");
    const selected=await p.inputValue("#cp-world");
    const allowed=lastSeen.filter(r=>tab===1||tab===0&&r.world===selected&&!r.cleared);
    const text=(await history.allTextContents()).join(" ");
    if(!allowed.length)assert.equal(await history.count(),0);
    for(const label of [...Object.values(calls),"Resolute","Nightfall",note]){
      if(!allowed.some(r=>r.name===label))assert(!text.includes(label),"Unexpected contact in history: "+label);
    }
    const current=await p.locator("#cp-panel").evaluate(panel=>{
      const copy=panel.cloneNode(true);
      for(const history of copy.querySelectorAll(".cp-sightings"))history.remove();
      return copy.textContent;
    });
    assert.doesNotMatch(current,pattern);
    await fit(p);
  }
  await act(p,"library");
  assert.equal(await p.locator("#cp-dialog [data-cp=export]:enabled").count(),0);
  await act(p,"dismiss");
}

async function main(){
  const browser=await chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  let host,room,device,closed=false;
  const errors=[],pages=[];
  try{
    const profile=async(width,height)=>{
      const p=await browser.newPage({viewport:{width,height},hasTouch:width<1000,isMobile:width<1000});
      p.setDefaultTimeout(25000);
      p.on("pageerror",e=>errors.push(e.message));
      pages.push(p);
      return p;
    };
    if(process.argv.includes("--local")){
      await localBattle(await profile(390,844));assert.deepEqual(errors,[]);return;
    }
    host=await profile(1280,820);
    const guest=await profile(360,780),watcher=await profile(820,1180);
    host.on("request",r=>{
      if(r.url()!==endpoint||!r.postData())return;
      const d=JSON.parse(r.postData());
      if(d.op==="create"){room=d.room;device=d.device;}
    });
    await draft(host);
    const link=await invite(host);
    await Promise.all([guest,watcher].map(async p=>{
      await p.goto(entry+link.search+link.hash,{waitUntil:"commit"});
      await p.waitForSelector("#cp-panel .cp-lobby",{timeout:95000});
      assert(!new URL(p.url()).hash);
    }));
    await act(guest,"claim",1);
    await guest.waitForSelector(".cl-mine");
    await guest.click("#cp-foot [data-cp=ready]");
    await host.waitForSelector('.cp-lobby-seat[data-seat="1"][data-ready="true"]');
    await host.click("#cp-foot [data-cp=ready]");
    let embarked=false;
    const reports=[[],[],[]];
    const verify=(guard,chaos)=>Promise.all(pages.map((p,i)=>check(p,["p0","p1",null][i],guard,chaos,embarked,reports[i])));
    for(const p of pages)await p.waitForSelector('.cp-lobby[data-fog="true"][data-revealed="true"]');
    await verify("w1","w1");
    assert.equal(await watcher.locator(".cl-manifest,.cl-count").count(),0);
    for(const [p,visible,hidden] of [[host,"p1u1","p1u2"],[guest,"p0u4","p0u0"]]){
      const manifest=p.locator('.cp-lobby-seat[data-contact="true"] .cl-manifest');
      assert((await manifest.textContent()).includes(calls[visible]));
      assert(!(await manifest.textContent()).includes(calls[hidden]));
    }
    await act(host,"launch-room");await submit(host);
    for(const p of pages)await p.waitForSelector("#cp-tabs button");
    await verify("w1","w1");
    await world(guest,"w3");
    assert.match(await guest.getAttribute("#cp-chart canvas","aria-label"),/Fog of war/);
    assert.doesNotMatch(await guest.innerText("#cp-panel"),/Jade Outpost/);
    await world(watcher,"w1");
    assert.match(await watcher.getAttribute("#cp-chart canvas","aria-label"),/Fog of war/);
    await watcher.reload();await watcher.waitForSelector("#cp-live[data-online=true]");
    if(await watcher.isVisible("#cp-dialog[open] #cp-invite"))await act(watcher,"dismiss");
    await check(watcher,null,"w1","w1");
    console.log("Ready and launch retained separate maps. A home world alone did not grant sight.");

    // Wait for all three devices to receive the same completed server order.
    const sync=async(turn,round,ap,guard,chaos)=>{
      await Promise.all(pages.map(p=>p.waitForFunction(({prefix,turn,round,ap})=>{
        const s=JSON.parse(localStorage[prefix+sessionStorage[prefix+"open.id"]]).state;
        return s.turn===turn&&s.round===round&&s.ap===ap;
      },{prefix,turn,round,ap},{polling:200})));
      await verify(guard,chaos);
    };
    await world(guest,"w1");await inspectCargo(guest,"p0f0","p0u4");
    // A private order advances the revision but leaves the guest's view
    // unchanged. Wait through the next poll before checking their card.
    const read=r=>r.url()===endpoint&&r.postDataJSON().op==="read";
    const privateUpdate=guest.waitForResponse(async r=>read(r.request())&&r.ok()&&!!(await r.json()).snapshot?.fog);
    await act(host,"page",3);await act(host,"note");
    await host.fill('#cp-dialog [name="text"]',note);await submit(host);
    await host.locator("#cp-panel").filter({hasText:note}).waitFor();
    await act(host,"page",0);
    await privateUpdate;await guest.waitForRequest(read);
    assert.match(await guest.innerText("#cp-dialog[open]"),/Amber Levy/);
    // The mover loses sight. The guest can still see Vesper, so their
    // history identifies a departure without a marker on the chart.
    const hostAtVesper=lost((await save(host)).state,"w1",false);
    const guestAtVesper=lost((await save(guest)).state,"w1",true);
    reports[0]=hostAtVesper;reports[1]=guestAtVesper;
    await move(host,"p0f0","w1","w0");await sync("p0",1,4,"w0","w1");
    await noContact(guest,/Amber Levy|Resolute|Jade Outpost|Quiet signal seven/);
    await noContact(host,/Scarlet Sentry|Nightfall|Glass Sentinel|Sable Cargo/);
    await report(host,"w1",/Scarlet Sentry/,1,1,false);
    await report(guest,"w1",/Amber Levy/,1,1,true);
    reports[0]=[];reports[1]=[];
    await move(host,"p0f0","w0","w1");await sync("p0",1,3,"w1","w1");
    await world(host,"w1");
    assert.doesNotMatch(await host.getAttribute("#cp-chart canvas","aria-label"),/Fog of war|Last seen/i);
    await inspectCargo(host,"p1f0","p1u1");await act(host,"dismiss");
    // The Guard lose and retreat to Karsk. The opponent cannot see that
    // destination, even in the battle report or after rejoining the room.
    await act(host,"duel");
    for(const [name,value] of Object.entries({die:"1",other:"6",tactic:"screen",counter:"screen"}))
      await host.selectOption('#cp-dialog [name="'+name+'"]',value);
    reports[0]=hostAtVesper;reports[1]=guestAtVesper;
    await submit(host);await sync("p0",1,2,"w0","w1");
    if(await host.isVisible("#cp-dialog[open]"))await act(host,"dismiss");
    assert.equal((await save(host)).state.fleets.find(f=>f.id==="p0f0").hull,2);
    assert(!JSON.stringify((await save(guest)).state.log).includes("Karsk"));
    await Promise.all([host,guest].map(async p=>{
      await p.reload();await p.waitForSelector("#cp-live[data-online=true]");
    }));
    await verify("w0","w1");
    await report(host,"w1",/Sable Cargo/,1,1,false);
    assert(!JSON.stringify((await save(guest)).state.log).includes("Karsk"));
    console.log("Moving and a lost orbital duel cleared enemy cargo, unit details and journal traces. Returning to orbit restored contact.");
    await act(host,"end");await submit(host);await sync("p1",1,5,"w0","w1");
    // Both hidden embarkation and movement must preserve the old site,
    // carrier, round and turn in the Guard's view.
    await world(guest,"w1");await act(guest,"embark","p1f0");await submit(guest);
    embarked=true;await sync("p1",1,4,"w0","w1");
    await move(guest,"p1f0","w1","w2");await sync("p1",1,3,"w0","w2");
    await act(guest,"end");await submit(guest);await sync("p0",2,5,"w0","w2");
    await report(host,"w1",/Scarlet Sentry/,1,1,false);
    // Re-scout the empty planet. Leaving it again must not revive ghosts.
    reports[0]=hostAtVesper.map(r=>({...r,cleared:true}));
    await move(host,"p0f0","w0","w1");await sync("p0",2,4,"w1","w2");
    await report(host,"w1",/Sable Cargo/,1,1,true);
    await move(host,"p0f0","w1","w0");await sync("p0",2,3,"w0","w2");
    await report(host,"w1",/Nightfall/,1,1,true);
    console.log("Private reports survived reload and hidden moves. Scouting Vesper cleared the last-known positions.");
    // Contact elsewhere supersedes old reports. A subsequent withdrawal
    // creates a new timestamp on both sides, with opposite visibility.
    await act(host,"end");await submit(host);await sync("p1",2,5,"w0","w2");
    reports[0]=[];
    await move(guest,"p1f0","w2","w3");await sync("p1",2,4,"w0","w3");
    await world(guest,"w3");
    assert.match(await guest.innerText("#cp-panel"),/Jade Outpost/);
    await world(host,"w3");await inspectCargo(host,"p1f0","p1u1");
    reports[0]=lost((await save(host)).state,"w3",true);
    reports[1]=guestAtVesper.concat(lost((await save(guest)).state,"w3",false));
    await move(guest,"p1f0","w3","w2");await sync("p1",2,3,"w0","w2");
    await noContact(host,/Nightfall|Sable Cargo|Glass Sentinel/);
    await noContact(watcher,/Nightfall|Resolute|Jade Outpost|Sable Cargo|Quiet signal seven/);
    await report(host,"w3",/Sable Cargo/,2,2,true);
    await report(guest,"w3",/Jade Outpost/,2,2,false);
    await act(guest,"end");await submit(guest);await sync("p0",3,5,"w0","w2");
    await act(host,"share-room");await act(host,"close-room");await submit(host);
    await guest.waitForSelector("#cp-dialog[open] h2:text-is('Live play ended')");
    closed=true;assert.deepEqual(errors,[]);
    console.log("Surface sight, turn handoff, spectator privacy and closure passed.");
  }catch(e){
    for(const p of pages){
      const status=await p.evaluate(()=>["#cp-live","#cp-dialog[open] h2","#cp-error","#toast:not([hidden])"]
        .map(q=>document.querySelector(q)?.textContent).filter(Boolean)).catch(()=>[]);
      console.log("Campaign status",status.map(text=>text.replace(/[a-f0-9]{64}/gi,"[redacted]")));
    }
    throw e;
  }finally{
    if(!closed&&room&&device)await host.evaluate(({endpoint,room,device})=>fetch(endpoint,{
      method:"POST",body:JSON.stringify({op:"close",room,device})}),{endpoint,room,device}).catch(()=>{});
    await browser.close();
  }
}
main().catch(e=>{console.error(String(e.stack||e).replace(/[a-f0-9]{64}/gi,"[redacted]"));process.exitCode=1;});
