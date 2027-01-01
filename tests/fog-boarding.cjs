"use strict";
// Opt-in integration test. Launch with a covered seat, pause an active
// boarding engagement, restore it, then pass command to the open army.
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const base=process.env.PAGES_URL;
const app=base?new URL("campaign.html",base).href:pathToFileURL(resolve("index.html")).href;
const endpoint="https://armies-of-heresy-rooms.elegantstoat64.chatgpt.site/v1";
async function main(){
  const browser=await require("playwright").chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const errors=[];
  const act=(key,value)=>p.locator('[data-cp="'+key+'"]'+(value===undefined?"":'[data-v="'+value+'"]')+':visible').first().click();
  const battle=a=>p.locator('[data-battle="'+a+'"]:visible').first().click();
  const submit=()=>p.click("#cp-dialog[open] [type=submit]");
  const saved=()=>p.waitForResponse(r=>r.url()===endpoint&&r.ok()&&r.request().postDataJSON().op==="battle");
  const state=()=>p.evaluate(()=>{
    const prefix="armies-of-heresy.campaign.v1.";
    return JSON.parse(localStorage[prefix+sessionStorage[prefix+"open.id"]]);
  });
  p.setDefaultTimeout(18000);
  let created,closed=false;
  p.on("pageerror",e=>errors.push(e.message));
  p.on("request",r=>{
    if(r.url()!==endpoint||!r.postData())return;
    const {op,room,device}=JSON.parse(r.postData());
    if(op==="create")created={room,device};
  });
  try{
    await p.goto(app+"?campaign=fifth",{waitUntil:"commit"});
    await p.waitForSelector("#cp-home [data-cp=new]",{timeout:95000});
    await act("new");
    await p.selectOption("#campaign [name=mode]","boarding");
    await act("share-room");
    await p.check("#cp-dialog [name=roomFog]");
    await submit();await p.waitForSelector("#cp-invite");await act("dismiss");
    await act("ready");await act("reveal-room");await submit();
    await act("launch-room");await submit();await act("board");
    await p.click('[name="deck"][value="engines"]');
    await p.uncheck('#cp-dialog [name="everyone"]');
    await p.locator("#cp-dialog .cp-check").filter({hasText:"Conscripts"}).locator("input").check();
    await Promise.all([saved(),submit()]);await p.waitForSelector(".battle-card");
    await Promise.all([saved(),battle("adjust")]);
    await p.click("button[data-panel=catalogue]");
    await battle("points");await p.fill('#modal [name="own"]',"4");
    await Promise.all([saved(),p.click("#modal [type=submit]")]);
    await p.reload();
    await act("resume");await p.waitForSelector(".battle-card");
    assert.match(await p.locator(".battle-card").first().innerText(),/19 \/ 20/);
    await battle("finish");await p.click("#modal [type=submit]");
    assert.match(await p.innerText("#cm-preview"),/Imperial Guard 4 VP/);
    await submit();await p.waitForSelector("#cp-dialog h2:text-is('Boarding result')");await act("dismiss");
    const save=await state();
    assert.equal(save.encounter,null);
    assert.equal(save.state.fleets[1].hull,2);
    assert.equal(save.state.players[0].score,2);
    assert.equal(save.state.units.find(u=>u.name==="Conscripts").remaining,19);
    await act("end");await submit();
    await p.waitForSelector("#cp-live:text-matches('Covering')");
    assert.equal((await state()).state.viewer,"p1");
    assert((await state()).state.log.every(e=>e.player==="p1"&&!e.text.includes("Raid on")));
    await act("end");await submit();
    await p.waitForSelector("#cp-live:text-matches('Your turn')");
    assert.equal((await state()).state.viewer,"p0");
    assert.deepEqual(errors,[]);
    await act("share-room");await act("close-room");await submit();
    await p.waitForSelector("#cp-dialog[open] h2:text-is('Live play ended')");
    closed=true;
    console.log("Live boarding, restored battle counters, persistent casualties and open-seat perspective passed.");
  }catch(error){
    console.error(errors,await p.evaluate(()=>["#cp-live","#cp-dialog[open] h2","#cp-error","#toast:not([hidden])"].map(s=>document.querySelector(s)?.textContent)));
    throw error;
  }finally{
    if(created&&!closed)await p.evaluate(({endpoint,created})=>fetch(endpoint,{
      method:"POST",body:JSON.stringify({op:"close",...created})}),{endpoint,created}).catch(()=>{});
    await browser.close();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
