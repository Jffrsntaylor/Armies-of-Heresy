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
const fit=async p=>assert.deepEqual(await p.evaluate(()=>Array.from(document.querySelectorAll(
  "#campaign,#cp-head,#cp-layout,#cp-panel,#cp-foot,.cp-lobby,.cp-lobby-seat,#cp-live,#cp-dialog[open],#cp-dialog[open] .cp-content"))
  .filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>x.id||x.className)),[]);
const prefix="armies-of-heresy.campaign.v1.";
const save=p=>p.evaluate(k=>JSON.parse(localStorage[k+sessionStorage[k+"open.id"]]),prefix);
const calls={
  p0u0:"Jade Outpost",p0u4:"Amber Levy",p0u6:"Frost Engine",
  p1u0:"Scarlet Sentry",p1u1:"Sable Cargo",p1u2:"Glass Sentinel",p1u7:"Dawn Reserve"
};
const note="Quiet signal seven";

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
  assert.equal(requests,0);
  console.log("Local fog, Guard ground combat, casualty persistence, handoff, reload and no room traffic passed.");
}

function expected(viewer,guard,chaos){
  const sight=[...new Set(viewer==="p0"?[guard,"w3"]:viewer==="p1"?[chaos,"w1","w2"]:[])].sort();
  const units=[],fleets=[],purchases=[new Set(),new Set()];
  const ground={p0u0:"w3",p1u0:"w1",p1u2:"w2",p1u3:"w1",p1u4:"w1",p1u5:"w1",p1u6:"w1"};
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

async function check(p,viewer,guard,chaos){
  const local=await save(p),s=local.state;
  assert.equal(s.fog,true);assert.equal(s.viewer,viewer);
  assert.equal(s.worlds.find(w=>w.id==="w3").owner,"p1");
  const {sight,units,fleets,purchases}=expected(viewer,guard,chaos);
  assert.deepEqual(s.sight.slice().sort(),sight);
  assert.deepEqual(s.units.map(u=>u.id).sort(),units);
  assert.deepEqual(s.fleets.map(f=>[f.id,f.world]).sort(),fleets);
  for(const [i,player] of s.players.entries()){
    assert.equal(player.roster?.units?.length||0,purchases[i].size);
  }
  const snapshot=JSON.stringify(local);
  for(const [id,label] of Object.entries(calls)){
    if(!units.includes(id))assert(!snapshot.includes(label),"Save retained an out-of-sight unit "+id);
    else assert.equal(s.units.find(u=>u.id===id).name,label);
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
  for(const tab of [1,2,3,0]){
    await act(p,"page",tab);
    assert.doesNotMatch(await p.innerText("#cp-panel"),pattern);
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
    const verify=(guard,chaos)=>Promise.all(pages.map((p,i)=>check(p,["p0","p1",null][i],guard,chaos)));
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
    const move=async(p,from,to)=>{
      const fleet=p===host?"p0f0":"p1f0";
      await world(p,from);await act(p,"move",fleet);await act(p,"travel",fleet+":"+to);
    };
    await act(host,"page",3);await act(host,"note");
    await host.fill('#cp-dialog [name="text"]',note);await submit(host);
    await host.locator("#cp-panel").filter({hasText:note}).waitFor();
    await act(host,"page",0);
    await world(guest,"w1");await inspectCargo(guest,"p0f0","p0u4");
    await move(host,"w1","w0");await sync("p0",1,4,"w0","w1");
    await noContact(guest,/Amber Levy|Resolute|Jade Outpost|Quiet signal seven/);
    await noContact(host,/Scarlet Sentry|Nightfall|Glass Sentinel|Sable Cargo/);
    await world(host,"w1");
    assert.match(await host.getAttribute("#cp-chart canvas","aria-label"),/Fog of war/);
    await move(host,"w0","w1");await sync("p0",1,3,"w1","w1");
    await world(host,"w1");
    assert.doesNotMatch(await host.getAttribute("#cp-chart canvas","aria-label"),/Fog of war/);
    await inspectCargo(host,"p1f0","p1u1");await act(host,"dismiss");
    // The Guard lose and retreat to Karsk. The opponent cannot see that
    // destination, even in the battle report or after rejoining the room.
    await act(host,"duel");
    for(const [name,value] of Object.entries({die:"1",other:"6",tactic:"screen",counter:"screen"}))
      await host.selectOption('#cp-dialog [name="'+name+'"]',value);
    await submit(host);await sync("p0",1,2,"w0","w1");
    if(await host.isVisible("#cp-dialog[open]"))await act(host,"dismiss");
    assert.equal((await save(host)).state.fleets.find(f=>f.id==="p0f0").hull,2);
    assert(!JSON.stringify((await save(guest)).state.log).includes("Karsk"));
    await guest.reload();await guest.waitForSelector("#cp-live[data-online=true]");
    await check(guest,"p1","w0","w1");
    assert(!JSON.stringify((await save(guest)).state.log).includes("Karsk"));
    console.log("Moving and a lost orbital duel cleared enemy cargo, unit details and journal traces. Returning to orbit restored contact.");
    await act(host,"end");await submit(host);await sync("p1",1,5,"w0","w1");
    await move(guest,"w1","w3");await sync("p1",1,4,"w0","w3");
    await world(guest,"w3");
    assert.match(await guest.innerText("#cp-panel"),/Jade Outpost/);
    await world(host,"w3");await inspectCargo(host,"p1f0","p1u1");
    await move(guest,"w3","w1");await sync("p1",1,3,"w0","w1");
    await noContact(host,/Nightfall|Sable Cargo|Glass Sentinel/);
    await noContact(watcher,/Nightfall|Resolute|Jade Outpost|Sable Cargo|Quiet signal seven/);
    await act(guest,"end");await submit(guest);await sync("p0",2,5,"w0","w1");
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
