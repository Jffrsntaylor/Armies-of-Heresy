"use strict";
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const {mkdirSync}=require("node:fs");
const {chromium}=require("playwright");
const base=process.env.PAGES_URL?new URL("campaign.html",process.env.PAGES_URL).href:pathToFileURL(resolve("index.html")).href;
async function main(){
  mkdirSync(".cache",{recursive:true});
  const browser=await chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
  const errors=[];
  p.on("pageerror",e=>{console.error(e.message);errors.push(e.message);});
  p.setDefaultTimeout(6500);
  const btn=(a,v)=>p.locator('[data-cp="'+a+'"]'+(v===undefined?"":'[data-v="'+v+'"]')+':visible').first();
  const act=(...a)=>btn(...a).click();
  const submit=()=>p.click("#cp-dialog[open] button[type=submit]");
  const state=()=>p.evaluate(()=>JSON.parse(localStorage["armies-of-heresy.campaign.v1."+sessionStorage["armies-of-heresy.campaign.v1.open.id"]]).state);
  const fit=async()=>assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll("#cp-panel,#cp-console,#cp-layout,#cp-dialog[open],.op-card,.op-pool,.op-dice,.cp-ledger")]
    .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>[e.className,e.id,e.scrollWidth,e.clientWidth])),[]);
  const size=(width,height)=>p.setViewportSize({width,height});
  const snap=name=>p.screenshot({path:".cache/operations-"+name+".png"});
  try{
    for(const game of ["fifth","hh","tow"]){
      await p.goto(base+"?campaign="+game+"&scenario="+(game==="tow"?"greyford":"vesper"),{waitUntil:"commit"});
      await p.waitForSelector("#cp-dialog[open] [type=submit]",{timeout:100000});
      await fit();await submit();await p.waitForSelector(".op-pool");
      const original=await state();
      assert.equal(original.game,game);
      assert.equal(original.relics.length,1);
      const reserve=original.units.find(u=>u.reserve&&u.player==="p0");
      assert(reserve);
      if(game==="fifth")assert.match(reserve.name,/Pask/);
      await act("fire-mission");await fit();
      if(game==="fifth")await snap("salvo");
      await p.selectOption('#cp-dialog [name="roll"]',"6");await submit();await act("dismiss");
      assert.equal((await state()).strikes[0].bonus,4);
      await act("undo");assert.equal((await state()).players[0].rp,6);
      await act("redo");await act("land");await submit();
      await act("ground");assert.match(await p.innerText("#cp-dialog"),game==="tow"?/Banner of the White Hart/:/Banner of the Ninth/);
      assert.match(await p.innerText("#cp-dialog"),game==="tow"?/Siege bombardment adds 4 VP/:/Orbital strike adds 4 VP/);
      await act("manual");await p.fill('#cp-dialog [name=other]',"5");await submit();await act("dismiss");
      assert.equal((await state()).worlds[1].owner,"p0");
      await act("logistics");await fit();await act("send-unit",reserve.id);
      if(game==="fifth"){
        assert.match(await p.innerText("#cp-dialog"),/3 RP/);
        await snap("convoy");
      }
      await submit();
      assert.equal((await state()).convoys[0].world,"w1");
      await act("page",2);await p.waitForSelector(".cp-ledger");
      for(const [w,h] of [[320,655],[820,1180],[1280,800]]){
        await size(w,h);await fit();
      }
      await size(390,844);await p.reload();await p.waitForSelector("#cp-chart canvas",{timeout:30000});
      assert.equal((await state()).convoys.length,1);
      await act("logistics");await act("inspect",reserve.id);await act("cancel-convoy");await submit();
      assert.equal((await state()).players[0].rp,5);
      await act("undo");assert.equal((await state()).convoys.length,1);
      await act("end");await submit();await act("end");await submit();
      const next=await state();
      assert.equal(next.convoys.length,0);
      assert.equal(next.units.find(u=>u.id===reserve.id).world,"w1");
      assert.equal(next.units.find(u=>u.id===reserve.id).remaining,reserve.max);
      await act("library");await act("new");
      await p.uncheck('#campaign [name="operations"]');
      await act("start");assert.equal((await state()).operations,undefined);
      await act("extend");await submit();assert.equal((await state()).players[0].rp,6);
      console.log(game,"scenario, barrage, ground bonus, relic, forge, recall, delivery, reload and classic upgrade passed.");
    }
    assert.deepEqual(errors,[]);
  }catch(e){
    console.log(await p.evaluate(()=>document.querySelector("#cp-error")?.innerText).catch(()=>null));
    await snap("error");throw e;
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
