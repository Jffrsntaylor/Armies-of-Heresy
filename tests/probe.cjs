"use strict";
// node tests/probe.cjs --local uses a single offline phone. Without --local
// use three fresh profiles and close the temporary live room on completion.
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const local=process.argv.includes("--local");
const entry=process.env.PAGES_URL?new URL("campaign.html",process.env.PAGES_URL).href:pathToFileURL(resolve("index.html")).href;
const endpoint="https://armies-of-heresy-rooms.elegantstoat64.chatgpt.site/v1";
const prefix="armies-of-heresy.campaign.v1.";
const state=p=>p.evaluate(k=>JSON.parse(localStorage[k+sessionStorage[k+"open.id"]]).state,prefix);
const act=(p,a,v)=>p.locator('[data-cp="'+a+'"]'+(v===undefined?"":'[data-v="'+v+'"]')+':visible').first().click();
const world=(p,id)=>p.selectOption("#cp-world",id);
const submit=p=>p.click("#cp-dialog[open] [type=submit]");
const fit=async p=>assert.deepEqual(await p.evaluate(()=>Array.from(document.querySelectorAll(
  "#campaign,#cp-head,#cp-layout,#cp-panel,#cp-foot,#cp-dialog[open],#cp-dialog[open] .cp-content,.cp-sightings,.cp-scan,.cp-scan-counts,.cp-intercept"))
  .filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>x.id||x.className)),[]);
const names=["Redoubt Watch","Talon Cargo","Distant Lookout","Sleeping Reserve"];
const probes="[data-cp=probe],[data-cp=probe-here]";
async function draft(p,fog){
  await p.goto(entry+"?campaign=fifth",{waitUntil:"commit"});
  await p.waitForSelector("#cp-home [data-cp=new]",{timeout:95000});
  await act(p,"new");
  assert(!await p.isChecked("#campaign [name=fog]"));
  if(!fog)return;
  await p.check("#campaign [name=fog]");
  const set=(field,value)=>p.selectOption('#campaign [name="'+field+'"]',value);
  await act(p,"page",2);await set("commander","p1");await set("base-p1f0","w2");
  await act(p,"page",3);await set("all","w2");
  for(const [index,n] of [0,1,2,7].entries()){
    const input=p.locator('#campaign [name="unit-p1u'+n+'"]');
    await input.fill(names[index]);await input.blur();
  }
  await set("location-p1u1","p1f0");
  await set("location-p1u2","w3");
  await set("location-p1u7","reserve");
}

async function openRoom(host,guest,watcher){
  await act(host,"share-room");
  assert(await host.isChecked("#cp-dialog [name=roomFog]"));
  await submit(host);await host.waitForSelector("#cp-invite");
  const url=new URL(await host.inputValue("#cp-invite"));
  await act(host,"dismiss");
  await Promise.all([guest,watcher].map(async p=>{
    await p.goto(entry+url.search+url.hash,{waitUntil:"commit"});
    await p.waitForSelector("#cp-panel .cp-lobby",{timeout:95000});
  }));
  await act(guest,"claim",1);
  await guest.waitForSelector(".cl-mine");
  await guest.click("#cp-foot [data-cp=ready]");
  await host.waitForSelector('.cp-lobby-seat[data-seat="1"][data-ready="true"]');
  await host.click("#cp-foot [data-cp=ready]");
  await host.waitForSelector('.cp-lobby[data-fog="true"][data-revealed="true"]');
  await act(host,"launch-room");await submit(host);
  for(const p of [host,guest,watcher])await p.waitForSelector("#cp-tabs button");
}

async function handoff(p){
  await p.waitForSelector("#cp-dialog[open] [data-cp=handoff]");
  assert(!await p.isVisible("#cp-panel"));
  await act(p,"handoff");await p.waitForSelector("#cp-chart canvas");
}
async function launch(p,to,kind,roll){
  if(kind==="full"){
    await world(p,"w1");await act(p,"probe","p0f0");
    const menu=p.locator("#cp-dialog[open] [name=probeTo]");
    assert.deepEqual(await menu.locator("option").evaluateAll(rows=>rows.map(r=>r.value).filter(Boolean).sort()),["w0","w2"]);
    await menu.selectOption(to);
  }else{
    await world(p,to);await act(p,"probe-here",to);
  }
  const dialog=p.locator("#cp-dialog[open]");
  assert.match(await dialog.locator("[type=submit]").innerText(),/Launch probe.*1 AP/i);
  assert.doesNotMatch(await dialog.innerText(),/Distant Lookout|Sleeping Reserve/);
  await fit(p);
  const before=await state(p);
  if(local){
    // Only the offline referee runs inside this click. No overrides are
    // installed on the live client or retained for subsequent orders.
    const rolled=await dialog.locator("[type=submit]").evaluate((button,die)=>{
      const random=Math.random;
      let calls=0;
      try{
        Math.random=()=>{calls++;return (die-.5)/6;};
        button.click();
        return calls;
      }finally{Math.random=random;}
    },roll??6);
    assert.equal(rolled,kind==="full"?1:0);
  }else await submit(p);
  await dialog.locator('h2:text-is("Probe report"),h2:text-is("Probe shot down")').waitFor();
  const after=await state(p);
  const entry=after.log.filter(e=>e.player==="p0").at(-1);
  assert.equal(after.ap,before.ap-1);
  assert.match(entry.text,/probe/i);
  if(kind==="full"){
    assert(Number.isInteger(entry.probeRoll)&&entry.probeRoll>=1&&entry.probeRoll<=6);
    if(local)assert.equal(entry.probeRoll,roll);
  }else assert.equal(entry.probeRoll,undefined);
  const lost=entry.probeRoll>=5;
  assert.equal(await dialog.locator("h2").first().textContent(),lost?"Probe shot down":"Probe report");
  const result=dialog.locator(".cp-intercept");
  if(kind==="full"){
    assert(await result.isVisible());
    assert.equal(await result.getAttribute("data-lost"),String(lost));
    assert.equal(await result.locator("b").innerText(),String(entry.probeRoll));
    assert.match(await result.innerText(),/5\+ to hit/i);
  }else assert.equal(await result.count(),0);
  assert.equal(await dialog.locator(".cp-scan").count(),lost?0:1);
  const text=await dialog.innerText();
  assert.doesNotMatch(text,/Distant Lookout|Sleeping Reserve/);
  if(lost){
    assert.match(entry.text,/shot down/i);
    assert.doesNotMatch(text+" "+entry.text,/Redoubt Watch|Nightfall|Talon Cargo/);
    assert.equal(await dialog.locator(".cp-sightings").count(),0);
    assert.deepEqual(scans(after),scans(before));
    assert.deepEqual(history(after),history(before));
  }else if(kind==="empty"){
    assert.match(text,/No enemy forces detected/i);
    assert.doesNotMatch(text,/Redoubt Watch|Nightfall|Talon Cargo/);
  }else{
    assert.match(text,/Redoubt Watch/);
    if(kind==="full"){
      assert.match(text,/Nightfall/);assert.match(text,/Talon Cargo/);
    }else assert.doesNotMatch(text,/Nightfall|Talon Cargo/);
  }
  assert.equal(await dialog.locator("[data-cp=inspect],[data-cp=cargo]").count(),0);
  await fit(p);await act(p,"dismiss");
  if(lost)await world(p,to);
  else assert.equal(await p.inputValue("#cp-world"),to);
  const caption=await p.getAttribute("#cp-chart canvas","aria-label");
  assert.match(caption,/Fog of war/i);
  if(lost&&!history(before).length)assert.doesNotMatch(caption,/Probe ·|Last seen/i);
  else if(kind==="empty")assert.match(caption,/Probe · Round 1 · No enemy forces detected/i);
  else if(kind==="full")assert.match(caption,/Last seen · Round 1 · Turn 1.*1 fleet · 6 units/i);
  else assert.match(caption,new RegExp("Last seen · Round "+after.round+" · Turn 1.*0 fleets · 5 units","i"));
  await fit(p);
  return lost;
}
const byWorld=(a,b)=>a.world.localeCompare(b.world);
const scans=s=>(local?s.probes:s.scans)??[];
const history=s=>(local?s.sightings?.[0]:s.lastSeen)??[];
const empty={world:"w0",turn:"p0",round:1,fleets:0,ground:0,embarked:0};
const occupied={world:"w2",turn:"p0",round:1,fleets:1,ground:5,embarked:1};
async function privateReport(p,expected){
  const s=await state(p);
  assert.deepEqual(scans(s).slice().sort(byWorld),expected);
  assert.equal(s.fleets.find(f=>f.id==="p0f0").world,"w1");
  const journal=s.log.filter(e=>e.player==="p0"&&/probe/i.test(e.text)).map(e=>e.text);
  if(expected.includes(empty))assert(journal.some(text=>/Karsk.*No enemy forces detected/i.test(text)));
  if(!local){
    assert.deepEqual(s.sight,["w1"]);
    assert.equal(s.fleets.length,1);
    assert(s.units.every(u=>u.player==="p0"));
    assert.equal(s.players[1].roster.units.length,0);
    assert.doesNotMatch(JSON.stringify(s),/Distant Lookout|Sleeping Reserve/);
  }
  const reports=history(s).filter(r=>!r.cleared);
  const scan=expected.find(r=>r.world==="w2");
  await world(p,"w2");
  if(!scan){
    assert.deepEqual(history(s),[]);
    assert.equal(await p.locator("#cp-panel .cp-sightings,#cp-panel .cp-scan").count(),0);
    assert.doesNotMatch(await p.innerText("#cp-panel"),/Nightfall|Redoubt Watch|Talon Cargo/);
    if(!local)assert.doesNotMatch(JSON.stringify(s),/Nightfall|Redoubt Watch|Talon Cargo/);
    return history(s);
  }
  assert(journal.some(text=>/Talassar.*ground unit/i.test(text)));
  assert.equal(reports.length,scan.fleets+scan.embarked+scan.ground);
  assert(reports.every(r=>r.player==="p1"&&r.world==="w2"&&r.turn==="p0"&&r.round===scan.round));
  assert.equal(reports.find(r=>r.name===names[0]).fleet,null);
  if(scan.fleets){
    const ship=reports.find(r=>r.kind==="fleet"&&r.name==="Nightfall");
    assert.equal(reports.find(r=>r.name===names[1]).fleet,ship.id);
  }
  assert.match(await p.getAttribute("#cp-chart canvas","aria-label"),/Fog of war/i);
  assert.match(await p.innerText("#cp-panel .cp-scan"),new RegExp("Probe · Round "+scan.round+" · Turn 1","i"));
  assert.deepEqual(await p.locator("#cp-panel .cp-scan-counts b").allTextContents(),
    [scan.fleets,scan.ground,scan.embarked].map(String));
  const orders=await p.innerText("#cp-panel");
  assert.match(orders,/Redoubt Watch/);
  assert.doesNotMatch(orders,/Distant Lookout|Sleeping Reserve/);
  if(scan.fleets)assert.match(orders,/Talon Cargo/);
  else assert.doesNotMatch(orders,/Nightfall|Talon Cargo/);
  assert.equal(await p.locator("#cp-panel [data-cp=inspect],#cp-panel [data-cp=cargo]").count(),0);
  await fit(p);
  return history(s);
}
function defenderNotices(log,losses){
  const notices=log.filter(e=>e.player==="p1"&&/probe/i.test(e.text));
  assert.equal(notices.length,losses);
  for(const e of notices){
    assert.match(e.text,/shot down/i);
    assert.match(e.text,/Talassar/);
    assert.doesNotMatch(e.text,/Vesper|Resolute|Imperial Guard|Karsk/i);
    assert.equal(e.probeRoll,undefined);
  }
}
async function play(host,guest,watcher){
  let losses=0;
  const sync=(turn,round,ap)=>Promise.all([host,guest,watcher].filter(Boolean).map(async p=>{
    await p.waitForFunction(({prefix,turn,round,ap})=>{
      const s=JSON.parse(localStorage[prefix+sessionStorage[prefix+"open.id"]]).state;
      return s.turn===turn&&s.round===round&&s.ap===ap;
    },{prefix,turn,round,ap},{polling:200});
    const s=await state(p);
    if(p===host){
      if(local)defenderNotices(s.log,losses);
      else assert(s.log.every(e=>e.player==="p0"));
      return;
    }
    assert.deepEqual(s.scans,[]);assert.deepEqual(s.lastSeen,[]);
    assert.equal(s.probes,undefined);assert.equal(s.sightings,undefined);
    assert(!s.log.some(e=>e.player==="p0"||e.probeRoll!==undefined));
    if(p===guest)defenderNotices(s.log,losses);
    else assert.deepEqual(s.log,[]);
    assert(!await p.isVisible("#cp-dialog[open]"));
    assert.equal(await p.locator("#cp-panel .cp-scan").count(),0);
    if(p===watcher){
      assert.deepEqual(s.sight,[]);
      assert.doesNotMatch(JSON.stringify(s),/Nightfall|Talon Cargo|Redoubt Watch/);
    }
  }));
  const end=async p=>{await act(p,"end");await submit(p);if(local)await handoff(p);};
  await sync("p0",1,5);
  await world(host,"w1");
  assert.equal(await host.locator("[data-cp=probe-here]:enabled").count(),0);
  if(guest){
    await world(guest,"w2");
    assert.equal(await guest.locator("[data-cp=probe]:enabled").count(),0);
    assert.equal(await watcher.locator(probes).count(),0);
  }
  await world(host,"w3");
  assert.equal(await host.locator("[data-cp=probe-here]:enabled").count(),0);
  await world(host,"w2");
  assert.doesNotMatch(await host.innerText("#cp-panel"),/Nightfall|Redoubt Watch|Talon Cargo/);
  if(local){
    assert(await launch(host,"w2","full",5));losses++;
    await sync("p0",1,4);await privateReport(host,[]);
  }
  // A live room owns its die. Accept either result, then check precisely
  // who received a report and what persists after a reload.
  const lost=await launch(host,"w2","full",local?4:undefined);
  if(lost)losses++;
  await sync("p0",1,local?3:4);
  const seen=lost?[]:[occupied];
  const initial=await privateReport(host,seen);
  await launch(host,"w0","empty");await sync("p0",1,local?2:3);
  const rolls=s=>s.log.filter(e=>e.player==="p0"&&e.probeRoll!==undefined).map(e=>e.probeRoll);
  const recorded=rolls(await state(host));
  assert.equal(recorded.length,local?2:1);
  await host.reload();
  if(local)await handoff(host);else await host.waitForSelector("#cp-live[data-online=true]");
  assert.deepEqual(rolls(await state(host)),recorded);
  await world(host,"w0");
  assert.match(await host.innerText("#cp-panel .cp-scan"),/No enemy forces detected/i);
  assert.deepEqual(await privateReport(host,[empty,...seen]),initial);
  console.log("Guard probe, interception roll, 1 AP cost, empty scan and reload passed.",lost?"Probe intercepted.":"Probe returned.");
  // The enemy departs unobserved. The original return must stay frozen
  // until the Guard deliberately rescan the planet or regain direct sight.
  await end(host);await sync("p1",1,5);
  const enemy=guest||host;
  if(local){
    // A second-round failure must not refresh the first round's timestamp,
    // remove the original contacts or repeat them in the result dialog.
    await end(enemy);await sync("p0",2,5);
    assert(await launch(host,"w2","full",6));losses++;
    await sync("p0",2,4);
    assert.deepEqual(await privateReport(host,[empty,occupied]),initial);
    await end(host);await sync("p1",2,5);
  }
  await act(enemy,"page",3);
  const alerts=await enemy.locator("#cp-panel .cp-log").filter({hasText:/probe/i}).allInnerTexts();
  assert.equal(alerts.length,losses);
  for(const alert of alerts){
    assert.match(alert,/shot down/i);
    assert.doesNotMatch(alert,/Vesper|Resolute|Karsk/i);
  }
  await act(enemy,"page",0);
  await world(enemy,"w2");
  assert.equal(await enemy.locator("#cp-panel .cp-sightings,#cp-panel .cp-scan").count(),0);
  await act(enemy,"move","p1f0");await act(enemy,"travel","p1f0:w3");
  const round=local?3:2;
  await sync("p1",round-1,4);
  await end(enemy);await sync("p0",round,5);
  assert.deepEqual(await privateReport(host,[empty,...seen]),initial);
  await launch(host,"w2","ground");await sync("p0",round,4);
  await privateReport(host,[empty,{...occupied,round,fleets:0,embarked:0}]);
  await world(host,"w1");await act(host,"move","p0f0");await act(host,"travel","p0f0:w2");
  await sync("p0",round,3);
  const s=await state(host);
  assert.deepEqual(scans(s),[empty]);
  assert(history(s).every(r=>r.cleared));
  if(!local)assert.deepEqual(s.sight,["w2"]);
  await world(host,"w2");
  assert.doesNotMatch(await host.getAttribute("#cp-chart canvas","aria-label"),/Fog of war|Last seen/i);
  assert.equal(await host.locator("#cp-panel .cp-sightings,#cp-panel .cp-scan").count(),0);
  await fit(host);
}

async function main(){
  const browser=await chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  const errors=[];
  let host,room,device,closed=false;
  try{
    const profile=async(width,height)=>{
      const p=await browser.newPage({viewport:{width,height},hasTouch:width<1000,isMobile:width<1000});
      p.setDefaultTimeout(25000);
      p.on("pageerror",e=>errors.push(e.message));
      if(local)await p.route(endpoint,r=>{errors.push("Unexpected room request");return r.abort();});
      return p;
    };
    if(local){
      const open=await profile(360,780);
      await draft(open,false);await act(open,"start");
      for(const site of ["w1","w2"]){
        await world(open,site);assert.equal(await open.locator(probes).count(),0);
      }
      await open.close();
      host=await profile(320,740);
      await draft(host,true);await act(host,"start");await handoff(host);
      await play(host);
    }else{
      host=await profile(390,844);
      const guest=await profile(1280,820),watcher=await profile(820,1180);
      host.on("request",r=>{
        if(r.url()!==endpoint||!r.postData())return;
        const d=r.postDataJSON();
        if(d.op==="create"){room=d.room;device=d.device;}
      });
      await draft(host,true);await openRoom(host,guest,watcher);
      await play(host,guest,watcher);
      await act(host,"share-room");await act(host,"close-room");await submit(host);
      await guest.waitForSelector("#cp-dialog[open] h2:text-is('Live play ended')");
      closed=true;
    }
    assert.deepEqual(errors,[]);
    console.log("Hidden movement, refreshed reports, direct contact and "+(local?"offline handoff and fog-off mode":"commander and spectator privacy")+" passed.");
  }finally{
    if(!closed&&room&&device)await host.evaluate(({endpoint,room,device})=>fetch(endpoint,{
      method:"POST",body:JSON.stringify({op:"close",room,device})}),{endpoint,room,device}).catch(()=>{});
    await browser.close();
  }
}
main().catch(e=>{console.error(String(e.stack||e).replace(/[a-f0-9]{64}/gi,"[redacted]"));process.exitCode=1;});
