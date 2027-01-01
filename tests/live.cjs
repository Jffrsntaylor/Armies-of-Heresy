"use strict";
// Opt-in integration test. Uses a new temporary room, synthetic starters
// and three isolated browser profiles. No access to the user's saves.
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const base=process.env.PAGES_URL;
const local=pathToFileURL(resolve("index.html")).href;
const launch=base?new URL("campaign.html",base).href:local;
const endpoint="https://armies-of-heresy-rooms.elegantstoat64.chatgpt.site/v1";
const act=(p,a,n)=>p.locator('[data-cp="'+a+'"]'+(n==null?"":'[data-v="'+n+'"]')+':visible').first().click();
const submit=p=>p.click("#cp-dialog[open] [type=submit]");
const ready=p=>p.waitForSelector("#cp-live[data-online=true]:visible");
const synced=p=>p.waitForFunction(()=>document.querySelector("#cp-live")?.textContent.startsWith("Live "));
const fit=async p=>assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll(
  "#campaign,#cp-head,#cp-live,#cp-console,#cp-dialog[open],#cp-dialog[open] .cp-content,#cp-foot")]
  .filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>x.id||x.className)),[]);
const state=p=>p.evaluate(()=>{
  const prefix="armies-of-heresy.campaign.v1.";
  return JSON.parse(localStorage[prefix+sessionStorage[prefix+"open.id"]]);
});
async function until(p,check){
  for(let i=0;i<75;i++){
    if(check(await state(p)))return;
    await new Promise(r=>setTimeout(r,250));
  }
  throw Error("Did not receive "+String(check));
}
async function main(){
  const b=await require("playwright").chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  let room,device,host,closed=false;
  const errors=[],requests=[];
  try{
    const profile=async(width,height)=>{
      const p=await b.newPage({viewport:{width,height},hasTouch:width<1000,isMobile:width<1000});
      p.setDefaultTimeout(20000);
      p.on("pageerror",e=>errors.push(e.message));
      p.on("request",r=>{if(r.url()===endpoint)requests.push(r.postData());});
      return p;
    };
    host=await profile(1280,840);
    const phone=await profile(320,720),tablet=await profile(820,1180);
    await host.goto(launch+"?campaign=fifth",{waitUntil:"commit"});
    await host.waitForSelector("#cp-home [data-cp=new]",{timeout:95000});
    await act(host,"new");
    await host.waitForSelector("#cp-chart canvas",{timeout:95000});
    await act(host,"page",2);await host.selectOption('#campaign [name="roster"]',"0");await act(host,"page",0);
    await host.selectOption('#campaign [name="mode"]',"boarding");
    const setting=(name,value)=>host.selectOption('#campaign [name="'+name+'"]',value);
    await host.fill('#campaign [name="actions"]',"9");await host.locator('#campaign [name="actions"]').blur();
    await act(host,"page",1);await setting("planet","w1");await setting("bearer","p0u4");
    await act(host,"page",3);await setting("location-p0u2","reserve");
    await setting("commander","p1");await setting("location-p1u0","w1");
    await act(host,"start");await act(host,"share-room");await submit(host);
    await host.waitForSelector("#cp-invite");
    const invite=new URL(await host.inputValue("#cp-invite"));
    assert.equal(invite.pathname,"/Armies-of-Heresy/campaign.html");
    const [id,secret]=invite.hash.slice(6).split(".");
    assert.equal(secret.length,64);room=id;
    device=await host.evaluate(id=>localStorage["aoh.rooms.v1.device."+id],id);
    await fit(host);
    await act(host,"dismiss");
    const visit=async p=>{
      await p.goto(base?invite.href:local+invite.search+invite.hash,{waitUntil:"commit"});
      await p.waitForSelector("#cp-panel .cp-lobby",{timeout:95000});
      assert(!new URL(p.url()).hash);
      await fit(p);
    };
    await Promise.all([visit(phone),visit(tablet)]);
    await act(phone,"claim",1);
    await phone.click("#cp-panel [data-cp=pick-army]");
    assert.equal(await phone.inputValue("#cp-army-choice"),"keep");
    await submit(phone);
    await phone.waitForSelector("#cp-panel .cp-deployment");
    await phone.click("#cp-foot [data-cp=ready]");
    await host.waitForSelector('.cp-lobby-seat[data-seat="1"][data-ready="true"]');
    await tablet.waitForSelector('.cp-lobby-seat[data-seat="1"][data-ready="true"]');
    for(const p of [phone,tablet]){
      assert.equal((await state(p)).state.units.some(u=>u.reserve),false);
      assert.equal(await p.locator(".cl-manifest").count(),0);
    }
    assert((await state(host)).state.units.find(u=>u.id==="p0u2").reserve);
    assert.equal((await state(host)).state.units.find(u=>u.id==="p1u0").world,null);
    await host.click("#cp-panel [data-cp=deploy-army]");
    await host.waitForSelector("#cp-panel .cp-deployment");
    await host.click("#cp-foot [data-cp=ready]");
    for(const p of [host,phone,tablet]){
      await p.waitForSelector('.cp-lobby[data-revealed="true"]');
      const s=(await state(p)).state;
      assert(s.units.find(u=>u.id==="p0u2").reserve);
      assert.equal(s.units.find(u=>u.id==="p1u0").world,"w1");
      assert.equal(await p.locator('.cl-reserves [data-unit="p0u2"]').count(),1);
      assert.equal(await p.locator('[data-world="w1"] .cl-ground [data-unit="p1u0"]').count(),1);
    }
    await act(host,"launch-room");await submit(host);
    await Promise.all([phone,tablet,host].map(p=>p.waitForSelector(".cp-lobby",{state:"detached"})));
    await Promise.all([phone,tablet,host].map(fit));
    assert.equal(await tablet.locator("[data-cp=end]").count(),0);
    assert.equal(await phone.locator("[data-cp=move]").count(),0);
    console.log("The host, second commander and spectator joined from desktop, phone and tablet profiles.");
    await act(host,"logistics");await act(host,"send-unit","p0u2");await submit(host);
    await until(phone,d=>d.state.convoys.length===1);
    assert.equal((await state(phone)).state.players[0].rp,5);
    // The neutral lobby starts on the first world. Both fleets deploy at Vesper.
    assert.deepEqual((await state(host)).state.fleets.map(f=>f.world),["w1","w1"]);
    await host.selectOption("#cp-world","w1");
    await act(host,"board");await host.click('[name="deck"][value="engines"]');
    await host.uncheck('#cp-dialog [name="everyone"]');
    await host.locator("#cp-dialog .cp-check").filter({hasText:"Conscripts"}).locator("input").check();
    await submit(host);await host.waitForSelector(".battle-card");
    await host.click('.battle-card [data-battle="morale"]');
    await host.selectOption('#modal [name="d1"]',"4");await host.selectOption('#modal [name="d2"]',"2");
    assert.match(await host.innerText("#morale-result"),/Passed/);await host.click("#modal [type=submit]");
    await host.locator("[data-battle=adjust]").first().click();
    if(await host.isVisible("button[data-panel=catalogue]"))await host.click("button[data-panel=catalogue]");
    await host.click("[data-battle=points]");await host.fill('#modal [name="own"]',"4");await host.click("#modal [type=submit]");
    await until(phone,d=>d.encounter?.saved?.state.score.own===4);
    assert((await state(phone)).encounter.saved.state.log.some(e=>/Morale.*Passed/.test(e.text)));
    assert.match(await phone.innerText(".cp-alert"),/4 – 0 VP/);
    await tablet.reload();await ready(tablet);await act(tablet,"dismiss");
    assert.equal((await state(tablet)).encounter.saved.state.score.own,4);
    await host.click("[data-battle=finish]");await host.click("#modal [type=submit]");await submit(host);await act(host,"dismiss");
    await until(tablet,d=>!d.encounter&&d.state.players[0].score===2);
    assert.equal((await state(tablet)).state.fleets[1].hull,2);
    assert.equal((await state(tablet)).state.units.find(u=>u.name==="Conscripts").remaining,19);
    console.log("Live shipboard scores, spectator reload, hull damage and Conscript losses reached other devices.");
    await act(host,"relic-order");await submit(host);
    await until(phone,d=>d.state.relics[0].unit==="p0u0");
    await act(host,"duel");
    for(const [name,value] of Object.entries({die:"3",other:"4",tactic:"intercept",counter:"broadside"}))
      await host.selectOption('#cp-dialog [name="'+name+'"]',value);
    await submit(host);await act(host,"dismiss");
    await act(host,"fire-mission");await host.selectOption('#cp-dialog [name="mission"]',"precision");
    await submit(host);await act(host,"dismiss");
    await until(tablet,d=>d.state.strikes[0]?.bonus===2);
    await act(host,"land");await submit(host);
    await act(host,"ground");await act(host,"manual");await submit(host);await act(host,"dismiss");
    await until(phone,d=>d.state.worlds[1].owner==="p0"&&!d.state.strikes.length);
    assert.equal((await state(phone)).state.players[0].rp,3);
    console.log("Convoy, morale roll, transferred relic, orbital strike and ground capture synchronised.");
    await act(host,"move");await act(host,"travel");
    const target=(await state(host)).state.fleets[0].world;
    assert.notEqual(target,"w1");
    await until(phone,d=>d.state.fleets[0].world===target);
    await act(host,"end");await submit(host);await synced(host);
    await phone.waitForSelector("[data-cp=end]");
    assert.equal(await host.locator("[data-cp=end]").count(),0);
    await phone.reload();await phone.waitForSelector("[data-cp=end]");await fit(phone);
    await tablet.context().setOffline(true);
    await tablet.waitForSelector("#cp-live[data-online=false]");
    await act(phone,"move");await phone.locator('[data-cp=travel]:not([data-v$=":w0"])').first().click();await synced(phone);
    const dest=(await state(phone)).state.fleets[1].world;
    await until(host,d=>d.state.fleets[1].world===dest);
    await tablet.context().setOffline(false);
    await until(tablet,d=>d.state.fleets[1].world===dest);
    await ready(tablet);
    // Transfer the current turn to another browser without changing the map.
    await act(host,"share-room");await act(host,"release",1);
    await phone.waitForSelector("[data-cp=end]",{state:"detached"});
    await act(tablet,"share-room");await act(tablet,"claim",1);
    await tablet.waitForSelector("[data-cp=release]");
    await act(tablet,"dismiss");await tablet.waitForSelector("[data-cp=end]");
    await host.waitForSelector("[data-cp=release]");
    assert.equal(await host.locator("[data-cp=end]").count(),0);
    await act(tablet,"end");await submit(tablet);
    await until(phone,d=>d.state.round===2);
    const next=(await state(phone)).state;
    assert.equal(next.players[0].rp,6);
    assert.equal(next.convoys.length,0);
    assert.equal(next.units.find(u=>u.id==="p0u2").remaining,10);
    assert(requests.every(body=>!body.includes(secret)&&!/Conscripts|Imperial Guard|Chenkov|[.]pdf|<html/i.test(body)));
    assert(!JSON.stringify(await state(host)).includes(id));
    assert(!JSON.stringify(await state(host)).includes(secret));
    assert.deepEqual(errors,[]);
    await act(host,"close-room");await submit(host);
    await phone.waitForSelector("#cp-dialog[open] h2:text-is('Live play ended')");
    assert.equal((await state(phone)).state.fleets[1].world,dest);
    closed=true;
    console.log("Fleet movements, turn handoff, offline catch-up, seat transfer, local copy and room closure passed.");
  }catch(e){
    if(host)console.log("Host status",await host.evaluate(()=>[document.querySelector("#cp-dialog-title")?.innerText,document.querySelector("#cp-error")?.innerText,document.querySelector("#cp-live")?.innerText]).catch(()=>null));
    if(errors.length)console.log(errors.map(redact));
    throw e;
  }finally{
    if(!closed&&room&&device)await host.evaluate(({endpoint,room,device})=>fetch(endpoint,{method:"POST",body:JSON.stringify({op:"close",room,device})}),{endpoint,room,device}).catch(()=>{});
    await b.close();
  }
}
const redact=value=>String(value).replace(/[a-f0-9]{64}/gi,"[redacted]");
main().catch(e=>{console.error(redact(e.stack||e));process.exitCode=1;});
