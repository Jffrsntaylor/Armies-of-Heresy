"use strict";
// Opt-in live integration test. Each profile starts empty, uses only fictional
// test rosters and leaves the temporary room closed, even on a failed check.
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const base=process.env.PAGES_URL;
const fog=process.argv.includes("--fog");
const entry=base?new URL("campaign.html",base).href:pathToFileURL(resolve("index.html")).href;
const endpoint="https://armies-of-heresy-rooms.elegantstoat64.chatgpt.site/v1";
const act=(p,a)=>p.locator('[data-cp="'+a+'"]:visible').first().click();
const submit=p=>p.click("#cp-dialog[open] [type=submit]");
const seat='.cp-lobby-seat[data-seat="1"]';
const taken=seat+'[data-taken="true"]';
const ready=taken+'[data-ready="true"]';
const choosing=taken+'[data-ready="false"][data-chosen="true"]';
const hostSeat='.cp-lobby-seat[data-seat="0"]';
const limit=1259;
const place=(name,id)=>'[name="place-'+name+'"][data-v="'+id+'"]';
const foot=(p,a)=>p.click('#cp-foot [data-cp="'+a+'"]');
const watchOnly=["claim","release","pick-army","build-roster","launch-room","end","move","deploy-army","ready","unready"];
const locked=watchOnly.filter(a=>a!=="launch-room");
const revealed='.cp-lobby[data-revealed="true"]';
const rosterStore=p=>p.evaluate(()=>JSON.parse(localStorage["armies-of-heresy.v1"]));
const state=p=>p.evaluate(()=>{
  const prefix="armies-of-heresy.campaign.v1.";
  return JSON.parse(localStorage[prefix+sessionStorage[prefix+"open.id"]]).state;
});
const fit=async p=>assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll(
  "#campaign,#cp-home,#cp-layout,#cp-panel,#cp-foot,.cp-lobby,.cp-lobby-seat,.cp-deployment,.cl-piece,#cp-dialog[open],#cp-dialog[open] .cp-content,#cp-army-preview")]
  .filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>x.id||x.className)),[]);
const unavailable=async(p,actions)=>{
  for(const a of actions)assert.equal(await p.locator('[data-cp="'+a+'"]:visible:enabled').count(),0,a);
};
const file=roster=>({name:"column.army.json",mimeType:"application/json",
  buffer:Buffer.from(JSON.stringify({format:"armies/v1",...roster}))});
const privateData=/PRIVATE-|Each brass stud|Bastonne’s Sappers|"(codex|inscriptions|profiles|books|pages)":/;

// Check the actual response envelope, including proactive responses to
// claims and submissions. Keep only the check results, never room payloads.
function observe(p){
  const checks=[];
  p.on("response",response=>{
    if(response.url()!==endpoint||!response.ok())return;
    checks.push(response.json().then(({lobby,seat,snapshot})=>{
      if(!lobby||!snapshot)return null;
      if(fog&&snapshot.fog){
        assert.deepEqual(Object.keys(snapshot),["fog"]);
        return "revealed";
      }
      const {plans,entries}=snapshot;
      assert(snapshot.blind===true&&typeof snapshot.revealed==="boolean");
      assert(plans.length===2&&entries.length===2);
      if(snapshot.revealed){
        assert(entries.every(e=>e?.ready&&e.payload)&&plans.every(Boolean));
        return "revealed";
      }
      for(const [i,e] of entries.entries()){
        if(i===seat){
          assert(plans[i]&&(!e||e.payload));
          continue;
        }
        assert(plans[i]===null,"Received another commander's starting plan");
        assert(e?.hidden===true&&typeof e.chosen==="boolean"&&typeof e.ready==="boolean"&&
          Object.keys(e).length===3,"Received more than another commander's public status");
      }
      return entries.every(e=>e?.chosen||e?.payload)?"sealed":"initial";
    }).catch(e=>e));
  });
  return async stage=>{
    const seen=await Promise.all(checks);
    for(const result of seen)if(result instanceof Error)throw result;
    assert(seen.includes(stage),"Missing room response for "+stage);
  };
}

async function hidden(p,i){
  const key=i===0?hostSeat:seat;
  await p.waitForSelector(key+'[data-hidden="true"]');
  assert.equal(await p.locator(key+" :is(.cl-count,.cl-manifest)").count(),0);
  const s=await state(p),player=s.players[i];
  // The original starter can remain in the neutral map. A replacement
  // roster and actual unit positions must stay on the submitting device.
  const snapshot=JSON.stringify(player)+" "+await p.textContent("#campaign");
  assert(!(i===0?/Home Guard/:/Karsk Relief Column|Karsk signal pennant/).test(snapshot));
  const ship=s.fleets.find(f=>f.player===player.id);
  assert(s.units.filter(u=>u.player===player.id).every(u=>u.fleet===ship.id&&!u.reserve&&!u.world));
}

async function zones(host){
  await host.click('[data-cp=page][data-v="2"]');
  const select=(id)=>host.selectOption('#campaign [name="commander"]',id);
  const checked=()=>host.locator('#campaign [name=zone]:checked').evaluateAll(xs=>xs.map(x=>x.value));
  await select("p0");
  assert.equal((await checked()).length,6);
  await host.click('[data-cp=zone-only][data-v="w0"]');
  assert.deepEqual(await checked(),["w0"]);
  await act(host,"zone-all");assert.equal((await checked()).length,6);
  for(const [id,a,b] of [["p0","w0","w2"],["p1","w3","w4"]]){
    await select(id);
    await host.click('[data-cp=zone-only][data-v="'+a+'"]');
    await host.check('[name=zone][value="'+b+'"]');
    assert.deepEqual(await checked(),[a,b]);
  }
  await host.click('[data-cp=page][data-v="0"]');
}

// Verify synchronisation from the actual saved map. No test-only app hooks.
const arrived=(p,positions)=>p.waitForFunction(expected=>{
  const prefix="armies-of-heresy.campaign.v1.";
  const s=JSON.parse(localStorage[prefix+sessionStorage[prefix+"open.id"]]).state;
  return Object.entries(expected).every(([id,location])=>{
    const u=s.units.find(u=>u.id===id);
    return (u?u.fleet||u.world:s.fleets.find(f=>f.id===id)?.world)===location;
  });
},positions,{polling:200});

async function deploy(host,guest,watcher){
  for(const [p,other,worlds] of [[host,"p1",["w0","w2"]],[guest,"p0",["w3","w4"]]]){
    await p.waitForSelector("#cp-panel .cp-deployment");
    await p.waitForSelector("#cp-dialog",{state:"hidden"});
    assert.equal(await p.locator('.cl-piece[data-id^="'+other+'"]').count(),0);
    assert.equal(await p.locator('select[name=place-unit] option[value^="fleet/'+other+'"]').count(),0);
    for(const target of ["fleet","unit","active"]){
      const options=p.locator('select[name="place-'+target+'"]').first().locator("option");
      const ids=await options.evaluateAll(xs=>xs.map(x=>x.value.replace(/^world\//,"")).filter(x=>/^w\d+$/.test(x)));
      assert.deepEqual(ids,worlds);
    }
    await p.selectOption("#cp-world","w5");
    await p.waitForSelector('.cp-deployment[data-allowed="false"] .cl-outside');
    await unavailable(p,["place-fleet","place-unit","place-fleets"]);
    await fit(p);
  }
  await watcher.waitForSelector(choosing);
  await watcher.waitForSelector(hostSeat+'[data-ready="false"][data-chosen="true"]');
  await hidden(watcher,0);await hidden(watcher,1);
  await unavailable(watcher,watchOnly);
  assert.equal(await watcher.locator('[name^="place-"],[data-cp^="place-"]').count(),0);
  const deployed=await state(guest);
  const squad=name=>deployed.units.find(u=>u.player==="p1"&&u.name===name).id;
  const levy=squad("Winter Levy"),section=squad("First Section");
  await guest.tap('[data-cp=zone-focus][data-v="w4"]');
  await guest.waitForSelector('.cp-deployment[data-selected="w4"]');
  assert.match(await guest.getAttribute("#cp-chart canvas","aria-label"),/Ilex/);
  await Promise.all([
    host.selectOption(place("fleet","p0f0"),"w2"),
    guest.tap('[data-cp=place-fleet][data-v="p1f0"]')
  ]);
  await Promise.all([arrived(host,{p0f0:"w2"}),arrived(guest,{p1f0:"w4"})]);
  await guest.selectOption(place("unit",levy),"fleet/p1f0");
  await arrived(guest,{[levy]:"p1f0"});
  await guest.tap('[data-cp=place-unit][data-v="'+section+'"]');
  const positions={p1f0:"w4",[levy]:"p1f0",[section]:"w4"};
  await arrived(guest,positions);
  await foot(host,"back-lobby");await host.waitForSelector(choosing);
  await foot(guest,"ready");
  await Promise.all([host,guest,watcher].map(p=>p.waitForSelector(ready)));
  await unavailable(host,["launch-room"]);
  await hidden(host,1);await hidden(guest,0);
  await hidden(watcher,0);await hidden(watcher,1);
  await watcher.selectOption("#cp-world","w4");
  assert.doesNotMatch(await watcher.getAttribute("#cp-chart canvas","aria-label"),/Nightfall|on the ground/);
  await act(watcher,"library");
  assert.equal(await watcher.locator("#cp-dialog [data-cp=export],#cp-dialog [data-cp=chronicle]").count(),0);
  await act(watcher,"dismiss");
  return positions;
}

async function editArmy(p,example){
  await p.click("#cp-panel [data-cp=build-roster]");
  await p.waitForSelector("[data-action=return-lobby]");
  for(const name of ["PRIVATE-Unselected",example.name]){
    await p.setInputFiles("#import",file({...example,name}));
    await p.locator("h1").filter({hasText:name+" (imported)"}).waitFor();
  }
  await p.locator("#army .card [data-action=edit]").first().click();
  await p.click("[data-action=extra]");
  await p.fill("#modal [name=name]","Karsk signal pennant");
  await p.fill("#modal [name=cost]","9");
  await p.click("#modal [type=submit]");
  const store=await rosterStore(p),list=store.lists.find(r=>r.key===store.current.fifth);
  assert.equal(list.codex.notes,example.codex.notes);
  assert.equal(list.units[2].inscriptions[""].comment,example.units[2].inscriptions[""].comment);
  assert.equal(list.units[0].extras[0].cost,9);
  const points=await p.innerText(".budget b");
  await p.click("[data-action=return-lobby]");
  await p.waitForSelector(taken);
  return {store,list,points};
}

async function main(){
  const b=await require("playwright").chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  let host,room,device,closed=false;
  const requests=[],errors=[];
  try{
    const profile=async(width,height)=>{
      const p=await b.newPage({viewport:{width,height},hasTouch:width<1000,isMobile:width<1000});
      p.setDefaultTimeout(22000);
      p.on("pageerror",e=>errors.push(e.message));
      p.on("request",r=>{if(r.url()===endpoint)requests.push(r.postData());});
      return p;
    };
    host=await profile(1280,820);
    const guest=await profile(320,740),watcher=await profile(820,1180),late=await profile(390,844);
    const group=[host,guest,watcher,late],network=group.map(observe);
    const home=async(p,edition)=>{
      await p.goto(entry+"?campaign="+edition,{waitUntil:"commit"});
      await p.waitForSelector("#cp-home [data-cp=new]",{timeout:95000});
      assert.equal(await p.inputValue("#cp-home [name=cp-edition]"),edition);
      await fit(p);
    };
    await Promise.all([home(host,"fifth"),home(guest,"hh")]);
    // The Pages run works without generated catalogues on the test machine.
    const example=require("./codex-examples.cjs")(JSON.parse(await host.evaluate(()=>JSON.stringify(db))),"fifth");
    example.codex.notes="PRIVATE-Command journal";
    const hostStore=await rosterStore(host);
    await act(host,"new");
    if(fog)await host.check("#campaign [name=fog]");
    const title='#campaign [name="name"]';
    const cap=host.locator('#campaign [name="pointsLimit"]');
    assert.equal(Number(await cap.inputValue()),0);
    await cap.fill(String(limit));await cap.blur();
    await host.fill(title,"Karsk Watch");await host.locator(title).blur();
    await zones(host);
    await act(host,"exit");await host.click("#campaign-open");
    await act(host,"continue-draft");
    assert.equal(await host.inputValue(title),"Karsk Watch");
    assert.equal(await cap.inputValue(),String(limit));
    await act(host,"share-room");await submit(host);
    await host.waitForSelector("#cp-invite");
    const invite=new URL(await host.inputValue("#cp-invite"));
    const [id,secret]=invite.hash.slice(6).split(".");
    room=id;
    device=await host.evaluate(id=>localStorage["aoh.rooms.v1.device."+id],id);
    assert(device&&secret?.length===64);
    await act(host,"dismiss");
    await host.waitForSelector(".cp-lobby");
    assert.match(await host.innerText(hostSeat),/Imperial Guard/);
    assert.equal(await host.getAttribute(hostSeat,"data-ready"),"false");
    assert.equal((await state(host)).pointsLimit,limit);
    assert.deepEqual((await state(host)).players.map(p=>p.deployWorlds),[["w0","w2"],["w3","w4"]]);
    await act(guest,"join");
    await guest.fill('#cp-dialog [name="invite"]',invite.origin+invite.pathname);
    await submit(guest);
    await guest.waitForSelector("#cp-error:not(:empty)");
    await guest.fill('#cp-dialog [name="invite"]',invite.href);
    await submit(guest);
    await guest.click('#cp-panel [data-cp=claim][data-v="1"]');
    assert.equal(await guest.getAttribute("body","data-game"),"fifth");
    await host.waitForSelector(taken+'[data-ready="false"]');
    await unavailable(host,["launch-room","end","move"]);
    await unavailable(guest,["launch-room","end","move"]);
    const spectate=async p=>{
      await p.goto(base?invite.href:entry+invite.search+invite.hash,{waitUntil:"commit"});
      await p.waitForSelector(taken,{timeout:95000});
      assert(!new URL(p.url()).hash);
      await unavailable(p,watchOnly);
      await hidden(p,0);await hidden(p,1);
    };
    await spectate(watcher);
    await Promise.all([host,guest,watcher].map(fit));
    console.log("Guard draft restored, invitation pasted on phone, tablet watching and launch held for an unready player.");

    const {store,list,points}=await editArmy(guest,example);
    assert.equal(points,limit.toLocaleString("en-US"));
    await guest.click("#cp-panel [data-cp=pick-army]");
    assert(!(await guest.locator("#cp-army-choice option").allTextContents()).includes(store.lists.find(r=>r.game==="hh").name));
    await guest.setInputFiles("#cp-army-file",file({...example,game:"hh"}));
    await guest.waitForSelector("#cp-error:not(:empty)");
    assert(await guest.isDisabled("#cp-dialog [type=submit]"));
    const over=structuredClone(list);
    over.name="PRIVATE-Over budget";
    over.units[0].extras[0].cost++;
    await guest.setInputFiles("#cp-army-file",file(over));
    await guest.waitForSelector('#cp-army-preview[data-over="true"] .cl-over');
    assert(await guest.isDisabled("#cp-dialog [type=submit]"));
    await fit(guest);
    await guest.setInputFiles("#cp-army-file",file({...example,name:"PRIVATE-Preview file"}));
    await guest.locator("#cp-army-preview").filter({hasText:"PRIVATE-Preview file"}).waitFor();
    assert.equal(await guest.inputValue("#cp-army-choice"),"file");
    await fit(guest);
    await guest.selectOption("#cp-army-choice",{label:list.name});
    assert((await guest.innerText("#cp-army-preview")).includes(points));
    assert(await guest.isEnabled("#cp-dialog [type=submit]"));
    await fit(guest);
    assert(!requests.some(r=>JSON.parse(r).op==="muster"),"Picking or previewing shared an army without confirmation");
    // Both commanders can choose armies without taking turns. Neither
    // submission should overwrite the other, even at the same revision.
    await host.click("#cp-panel [data-cp=pick-army]");
    await host.setInputFiles("#cp-army-file",file({...example,name:"Home Guard"}));
    await host.locator("#cp-army-preview").filter({hasText:"Home Guard"}).waitFor();
    await Promise.all([submit(host),submit(guest)]);
    const ownPositions=await deploy(host,guest,watcher);
    const positions={p0f0:"w2",...ownPositions};
    await spectate(late);
    await late.waitForSelector(ready);
    await Promise.all(network.map(check=>check("sealed")));
    console.log("Both deployment zones enforced. Hidden plans and submissions withheld from opponents and early and late spectators.");
    await unavailable(guest,["launch-room","end","deploy-army","pick-army"]);
    await unavailable(watcher,watchOnly);
    await guest.reload();await guest.waitForSelector(ready);
    await arrived(guest,ownPositions);
    await hidden(guest,0);
    await foot(guest,"unready");
    await host.waitForSelector(choosing);
    await unavailable(host,["launch-room"]);
    await guest.click("#cp-panel [data-cp=pick-army]");
    assert.match(await guest.innerText("#cp-army-preview"),/Winter Levy/);
    await act(guest,"dismiss");
    await guest.click("#cp-panel [data-cp=deploy-army]");
    assert.equal(await guest.inputValue(place("fleet","p1f0")),"w4");
    await foot(guest,"ready");
    await host.waitForSelector(ready);
    await hidden(host,1);
    await foot(host,"ready");
    await host.waitForSelector("[data-cp=launch-room]:enabled");
    // Deployment areas are disjoint. Neither side should get any part of
    // the other army's submitted list, even when both brought platoons.
    const checkFog=async p=>{
      const s=await state(p),viewer=p===host?"p0":p===guest?"p1":null;
      assert.equal(s.viewer,viewer);
      assert(s.fleets.every(f=>f.player===viewer)&&s.units.every(u=>u.player===viewer));
      for(const player of s.players)if(player.id!==viewer)assert.deepEqual(player.roster.units,[]);
      assert(!privateData.test(JSON.stringify(s)));
      if(p===host)assert.equal(s.players[0].roster.name,"Home Guard");
      if(p===guest)assert.deepEqual(s.players[1].roster.units[1].squadNames,list.units[1].squadNames);
      await fit(p);
    };
    for(const p of group){
      await p.waitForSelector(revealed);
      if(fog){await checkFog(p);continue;}
      await arrived(p,positions);
      await unavailable(p,p===host?locked:watchOnly);
      assert.equal(await p.locator('.cp-lobby-seat[data-hidden="true"]').count(),0);
      assert((await p.innerText(hostSeat)).includes("Home Guard"));
      assert((await p.innerText(ready)).includes(list.name));
      assert((await p.innerText(ready)).includes(points));
      const summary=p.locator(ready+" details.cl-manifest");
      if(!await summary.evaluate(x=>x.open))await summary.locator("summary").click();
      const world=summary.locator('[data-world="w4"]');
      assert.match(await world.locator('[data-fleet="p1f0"]').innerText(),/Winter Levy/);
      assert.match(await world.locator(".cl-ground").innerText(),/First Section/);
      await fit(p);
    }
    await Promise.all(network.map(check=>check("revealed")));
    await watcher.selectOption("#cp-world","w4");
    assert.match(await watcher.getAttribute("#cp-chart canvas","aria-label"),fog?/Fog of war/:/Nightfall/);
    console.log("Exact points limit, over-budget warning, both fleets, Guard squad placements, explicit readiness and reconnect passed.");
    await act(host,"launch-room");
    const review=await host.innerText("#cp-dialog");
    if(fog){
      // The public budget equals this guest's exact cost. Only the budget
      // belongs on the launch screen, never per-army rows or names.
      assert(!review.includes(list.name)&&review.includes("Fog of war"));
      assert.equal(await host.locator("#cp-dialog .cp-line").count(),0);
    }
    else assert(review.includes(list.name)&&review.includes(points));
    await submit(host);
    await host.waitForSelector("[data-cp=end]");
    for(const p of group){
      await p.waitForSelector(".cp-lobby",{state:"detached"});
      await unavailable(p,["pick-army","launch-room","build-roster","deploy-army","ready","unready"]);
      const s=await state(p);
      assert.equal(s.pointsLimit,limit);
      if(fog){await checkFog(p);continue;}
      await arrived(p,positions);
      assert.equal(s.players[0].roster.name,"Home Guard");
      const provided=s.players[1].roster;
      assert.equal(provided.name,list.name);
      assert.deepEqual(provided.units.map(u=>u.choices),list.units.map(u=>u.choices));
      assert.deepEqual(provided.units[0].extras,list.units[0].extras);
      assert.deepEqual(provided.units[1].squadNames,list.units[1].squadNames);
      assert(s.units.some(u=>u.player==="p1"&&u.name.includes("Winter Levy")&&u.max===20));
      const save=JSON.stringify(s);
      assert(!privateData.test(save)&&![secret,id,device].some(key=>save.includes(key)));
    }
    console.log(fog?"Separate uploaded rosters stayed private at lock and launch.":"Guest roster confirmed across profiles with platoon names, loadouts and custom item. Private notes stayed local.");

    await act(host,"end");await submit(host);
    await guest.waitForSelector("[data-cp=end]");
    await act(guest,"exit");await guest.click("#campaign-open");
    await guest.reload();
    await guest.click("#cp-home [data-cp=saved]");
    assert.match(await guest.innerText("#cp-home .ch-save"),/Commander/);
    await guest.click("#cp-home [data-cp=load]");
    await guest.waitForSelector("[data-cp=end]");
    await unavailable(guest,["pick-army","build-roster","launch-room"]);
    await act(guest,"end");await submit(guest);
    await host.waitForSelector("[data-cp=end]");
    assert.equal((await state(host)).round,2);
    assert.deepEqual(await rosterStore(host),hostStore);
    assert.deepEqual(await rosterStore(guest),store);
    assert(requests.some(r=>JSON.parse(r).op==="muster"));
    assert(requests.every(r=>!r.includes(secret)&&!privateData.test(r)&&!/Winter Levy|Karsk|Imperial Guard|[.]pdf/i.test(r)));
    await act(host,"share-room");await act(host,"close-room");await submit(host);
    await guest.waitForSelector("#cp-dialog[open] h2:text-is('Live play ended')");
    closed=true;
    assert.deepEqual(errors,[]);
    console.log("Host and guest turns, seat recovery, locked lists, builder isolation, room privacy and closure passed.");
  }finally{
    if(!closed&&room&&device)await host.evaluate(({endpoint,room,device})=>fetch(endpoint,{
      method:"POST",body:JSON.stringify({op:"close",room,device})}),{endpoint,room,device}).catch(()=>{});
    await b.close();
  }
}
main().catch(e=>{console.error(String(e.stack||e).replace(/[a-f0-9]{64}/gi,"[redacted]"));process.exitCode=1;});
