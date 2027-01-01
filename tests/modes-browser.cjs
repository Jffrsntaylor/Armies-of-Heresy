"use strict";

const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");

module.exports=async function modesBrowser(p){
  const el=q=>p.locator(q).first(),click=q=>el(q).click();
  const act=(a,n)=>click('[data-cp="'+a+'"]'+(n==null?"":'[data-v="'+n+'"]'));
  const battle=a=>click('[data-battle="'+a+'"]');
  const setup=n=>el('#campaign [name="'+n+'"]'),field=n=>el('#cp-dialog [name="'+n+'"]');
  const submit=()=>click("#cp-dialog [type=submit]");
  const state=()=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith("armies-of-heresy.campaign.v1."))
    .map(k=>JSON.parse(localStorage[k])).filter(c=>c?.state?.game===game).sort((a,b)=>b.at-a.at)[0]);
  const fit=async()=>{
    const bad=await p.evaluate(()=>Array.from(document.querySelectorAll(
      "#campaign,#cp-console,#cp-tabs,#cp-panel,#cp-dialog[open],#cp-dialog[open] .cp-content,.cm-objective,.cm-plan,.cm-party"))
      .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>[e.id,e.className,e.scrollWidth,e.clientWidth]));
    assert.deepEqual(bad,[]);
  };
  const fresh=async game=>{
    await click("nav [data-game="+game+"]");
    await p.waitForSelector("body[data-game="+game+"]:not(.loading) .card");
    await click("#campaign-open");await click("#cp-home [data-cp=new]");
    await act("page",2);await setup("roster").selectOption("0");await act("page",0);
  };
  const snapshot=name=>p.screenshot({path:".cache/modes-"+name+".png"});
  require("node:fs").mkdirSync(".cache",{recursive:true});
  await p.setViewportSize({width:390,height:844});await fresh("fifth");
  await setup("mode").selectOption("boarding");
  await setup("target").fill("2");await setup("target").blur();
  await act("start");await fit();
  await act("board");
  for(const [width,height] of [[320,568],[820,1180],[1280,800],[390,844]]){
    await p.setViewportSize({width,height});await fit();
  }
  await el("#cm-hull").click({position:{x:40,y:26}});
  assert(await el('[name="deck"][value="engines"]').isChecked());
  assert.match(await el("#cm-effect").innerText(),/2 hull/);
  await snapshot("engines");
  await field("everyone").uncheck();
  assert(await el("#cp-dialog [type=submit]").isDisabled());
  await p.locator("#cp-dialog .cp-check").filter({hasText:"Conscripts"}).locator("input").check();
  await submit();await p.waitForSelector(".battle-card");
  assert.equal(await p.locator(".battle-card").count(),1);
  await battle("adjust");await click("button[data-panel=catalogue]");
  assert.match(await el(".ground-brief").innerText(),/Boarding total/);
  assert.equal(await p.locator("#command .objective").count(),3);
  assert.match(await el("#command").innerText(),/Reactor core/);
  await battle("points");await p.fill('#modal [name="own"]',"4");await click("#modal [type=submit]");
  await snapshot("boarding");
  await p.reload();await p.waitForSelector("#campaign:not([hidden])");
  assert.equal((await state()).encounter.type,"board");
  await act("resume");await p.waitForSelector(".battle-card");
  assert.match(await el(".battle-card").innerText(),/19 \/ 20/);
  await battle("finish");await click("#modal [type=submit]");
  await fit();assert.match(await el("#cm-preview").innerText(),/loses 2 hull/);
  await submit();await act("dismiss");
  const save=await state();
  assert.equal(save.state.fleets[1].hull,2);
  assert.equal(save.state.players[0].score,2);
  assert.equal(save.state.units.find(u=>u.name==="Conscripts").remaining,19);
  assert.equal(save.state.units.filter(u=>u.player==="p0"&&u.battles).length,1);
  assert(await el('[data-cp="board"]').isDisabled());
  await act("undo");await act("board");
  await field("play").selectOption("manual");await submit();
  await field("own").fill("2");await submit();await act("dismiss");
  assert.notEqual((await state()).state.fleets[1].world,"w1");
  await act("undo");await act("board");await click('[name="deck"][value="hangar"]');
  await field("play").selectOption("manual");await submit();
  await field("own").fill("1");await submit();await act("dismiss");
  assert((await state()).state.units.filter(u=>u.player==="p1").every(u=>u.world==="w3"));
  await act("end");await submit();await act("end");await submit();
  assert.equal((await state()).state.winner,"p0");
  await fit();await act("exit");
  for(const [game,width] of [["hh",1280],["tow",360]]){
    await p.setViewportSize({width,height:800});await fresh(game);
    await setup("mode").selectOption("defence");
    await setup("defender").selectOption("p1");
    await setup("capital").selectOption("w2");
    assert(!await setup("target").count());
    await setup("roundLimit").fill("1");await setup("roundLimit").blur();
    await fit();await act("start");
    assert.equal((await state()).state.capital,"w2");
    assert.match(await el(".cm-objective").innerText(),game==="tow"?/Briarwood/i:/Talassar/i);
    await snapshot("defence-"+game);
    await act("end");await submit();await act("end");await submit();
    assert.equal((await state()).state.winner,"p1");
    await fit();await act("exit");
  }
  console.log("Boarding crews, deck effects, raid resume, manual VP, survivor records, capital and defence victory passed");
};
if(require.main===module)(async()=>{
  const browser=await require("playwright").chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  try{
    const p=await browser.newPage({hasTouch:true,isMobile:true}),errors=[];
    p.on("pageerror",e=>{console.error(e);errors.push(e.message);});
    p.setDefaultTimeout(4300);
    await p.goto(pathToFileURL(resolve("index.html")).href);
    await p.waitForSelector(".card");
    await module.exports(p);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
