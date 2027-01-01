"use strict";
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const {mkdirSync}=require("node:fs");
module.exports=async function campaignTest(p,{publicBuild=false}={}){
  const el=q=>p.locator(q).first(),click=selector=>el(selector).click();
  const act=(a,v)=>click('[data-cp="'+a+'"]'+(v===undefined?"":'[data-v="'+v+'"]'));
  const field=n=>el('#campaign [name="'+n+'"]');
  const submit=()=>click("#cp-dialog [type=submit]");
  const inBox=name=>el('#cp-dialog [name="'+name+'"]');
  const tab=n=>act("page",n);
  const battle=name=>click('[data-battle="'+name+'"]');
  const snap=async name=>{
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    await p.screenshot({path:".cache/campaign-"+name+".png"});
  };
  const state=()=>p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith("armies-of-heresy.campaign.v1."))
    .map(k=>JSON.parse(localStorage[k])).filter(c=>c.state.game===game).sort((a,b)=>b.at-a.at)[0]);
  const fit=async()=>{
    const bad=await p.evaluate(()=>[...document.querySelectorAll("#campaign,#cp-head,#cp-console,#cp-tabs,#cp-panel,#cp-layout,#cp-foot,#cp-strip,#cp-dialog[open],#cp-rail")]
      .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>[e.id,e.scrollWidth,e.clientWidth]));
    assert.deepEqual(bad,[]);
  };
  const prepare=async game=>{
    await click("nav [data-game="+game+"]");
    await p.waitForSelector("body[data-game="+game+"]:not(.loading) .card");
    const builder=await p.evaluate(()=>JSON.stringify(army));
    await click("#campaign-open");
    await click("#cp-home [data-cp=new]");
    await el("#cp-chart canvas").waitFor();
    await tab(2);
    await field("roster").selectOption("0");
    await field("commander").selectOption("p1");
    await field("roster").selectOption("1");
    await tab(0);
    return builder;
  };
  const controls=async(w,h)=>{
    await p.setViewportSize({width:w,height:h});
    await fit();
    const bounds=await el("#cp-chart canvas").boundingBox();
    assert(bounds.width>200&&bounds.height>120);
    await act("in");await act("out");await act("fit");
  };
  const duel=async(die,other)=>{
    await act("duel");await fit();
    await inBox("tactic").selectOption("intercept");
    await inBox("counter").selectOption("broadside");
    await inBox("die").selectOption(""+die);await inBox("other").selectOption(""+other);
    await click("#cp-seal");assert(!await inBox("tactic").isVisible());
    await submit();await act("dismiss");
  };
  const before=await prepare("fifth");
  for(const [w,h] of [[1440,900],[1024,768],[820,1180],[700,364],[320,568],[390,844]]){
    await controls(w,h);await snap("setup-"+w);
  }
  await act("full");
  await snap("fullscreen");
  await act("full");
  await field("name").fill("Siege of Vesper");await field("name").blur();
  await field("pointsLimit").fill("755");await field("pointsLimit").blur();
  await field("roundLimit").fill("1");await field("roundLimit").blur();
  await p.reload();
  assert.equal(await field("name").inputValue(),"Siege of Vesper");
  assert.equal(await field("pointsLimit").inputValue(),"755");
  assert.equal(await field("roundLimit").inputValue(),"1");
  await tab(2);
  await field("commander").selectOption("p0");
  await act("zone-only","w1");await fit();
  await tab(3);
  await field("commander").selectOption("p0");
  await field("location-p0u2").selectOption("omit");
  await act("start");
  const init=await state();
  assert.equal(init.state.name,"Siege of Vesper");
  assert.equal(init.state.pointsLimit,755);
  assert.deepEqual(init.state.players[0].deployWorlds,["w1"]);
  assert.equal(init.state.players[0].omitted.length,1);
  assert.equal(init.state.units.filter(u=>u.player==="p0").length,6);
  assert(await el('[data-cp="land"]').isDisabled());
  await duel(1,6);
  // A starting zone must not prevent retreat after launch.
  assert.notEqual((await state()).state.fleets[0].world,"w1");
  await act("undo");await duel(6,1);
  await act("land");
  await act("toggle-units","none");
  const troops=p.locator('#cp-dialog [name="squad"]');
  for(const i of [0,1,3,5])await troops.nth(i).check();
  await submit();
  assert.equal((await state()).state.units.find(u=>u.name==="Conscripts").world,"w1");
  await act("ground");await submit();
  await p.waitForSelector(".battle-card");
  assert.equal(await p.locator(".battle-card").count(),4);
  const levy=p.locator(".battle-card").filter({hasText:"Conscripts"}).first();
  await levy.locator('[data-battle=adjust][data-amount="-1"]').first().click();
  await click("button[data-panel=catalogue]");
  await battle("points");
  await p.fill('#modal [name="own"]',"3");
  await p.fill('#modal [name="enemy"]',"4");
  await click("#modal [type=submit]");
  await snap("ground");
  assert.match(await el(".ground-brief").innerText(),/5 – 4/);
  await p.reload();
  await p.waitForSelector("#campaign:not([hidden])");
  if(publicBuild)await p.waitForSelector("#offline[data-status=ready]",{state:"attached",timeout:30000});
  await act("resume");await p.waitForSelector(".battle-card");
  assert.match(await levy.innerText(),/19 \/ 20/);
  await battle("finish");await click("#modal [type=submit]");
  await fit();await submit();await snap("result");
  assert.match(await el("#cp-dialog").innerText(),/takes Vesper/);
  await act("dismiss");
  const after=(await state()).state,conscripts=after.units.find(u=>u.name==="Conscripts");
  assert.equal(after.worlds[1].owner,"p0");assert.equal(conscripts.remaining,19);
  assert.equal(conscripts.wins,1);assert.equal(conscripts.battles,1);
  assert.equal(after.ap,2);
  await act("undo");await act("redo");
  await tab(1);await act("inspect",conscripts.id);await act("replace");
  assert.equal((await state()).state.units.find(u=>u.id===conscripts.id).remaining,20);
  await act("end");await submit();
  await act("end");await submit();
  assert.equal((await state()).state.winner,"p0");
  await tab(3);await snap("journal");
  await act("library");
  const ready=p.waitForEvent("download");await click('#cp-dialog [data-cp="export"]');
  const file=await ready;
  assert.match(file.suggestedFilename(),/\.campaign\.json$/);
  const chunks=[];for await(const chunk of await file.createReadStream())chunks.push(chunk);
  const buffer=Buffer.concat(chunks);
  assert.doesNotMatch(buffer.toString(),/data\/books|"(profiles|books|sections|nodes|report|pages)":/);
  const broken=JSON.parse(buffer);broken.state.units[0].source="missing";
  await act("library");
  await p.setInputFiles("#cp-import",{name:"bad.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(broken))});
  await p.waitForSelector("#cp-error:not(:empty)");
  await p.setInputFiles("#cp-import",{name:"copy.campaign.json",mimeType:"application/json",buffer});
  await p.waitForSelector("#cp-dialog",{state:"hidden"});
  assert.equal((await state()).state.pointsLimit,755);
  assert.deepEqual((await state()).state.players[0].deployWorlds,["w1"]);
  assert.equal((await state()).state.winner,"p0");
  await act("exit");
  assert.equal(await p.evaluate(()=>JSON.stringify(army)),before);
  await click("#campaign-open");
  await p.selectOption("#cp-home [name=cp-edition]","hh");
  await p.waitForSelector("body[data-game=hh]:not(.loading) #cp-home");
  await p.locator("#cp-home [data-cp=load]").filter({hasText:"Siege of Vesper (imported)"}).first().click();
  await el("#cp-chart canvas").waitFor();
  assert.equal(await p.getAttribute("body","data-game"),"fifth");
  assert.match(await el("#cp-head").innerText(),/Siege of Vesper \(imported\)/);
  await act("exit");
  await click("#campaign-open");
  await p.selectOption("#cp-home [name=cp-edition]","tow");
  await p.waitForSelector("body[data-game=tow]:not(.loading) #cp-home");
  await p.setInputFiles("#cp-import",{name:"guard.campaign.json",mimeType:"application/json",buffer});
  await el("#cp-chart canvas").waitFor();
  assert.equal(await p.getAttribute("body","data-game"),"fifth");
  assert.equal((await state()).state.winner,"p0");
  await act("exit");
  console.log("Guard orbital loss, victory, selective landing, Battle Mode resume, 5–4 capture, replacement, final scoring, import and export passed");
  for(const game of ["hh","tow"]){
    await p.setViewportSize({width:game==="hh"?1280:360,height:800});
    const armyBefore=await prepare(game);
    await field("count").fill("9");await field("count").blur();
    await field("star").selectOption("blue");
    if(game==="tow"){
      // Four orders at Ninth Reach, then a two-point winter march.
      await field("actions").fill("6");await field("actions").blur();
    }
    await tab(1);await field("wname").fill("Ninth Reach");await field("wname").blur();
    await field("type").selectOption("ocean");
    await tab(2);await act("add-player");await act("add-fleet");await fit();
    await tab(0);await act("start");await snap(game+"-orders");
    const st=(await state()).state;
    assert.equal(st.players.length,3);assert.equal(st.fleets.length,4);
    assert.equal(st.worlds.length,9);assert.equal(st.worlds[1].name,"Ninth Reach");
    await duel(6,1);await act("land");await submit();await act("ground");await act("manual");
    await inBox("own").fill("3");await inBox("other").fill("4");await submit();
    assert.match(await el("#cp-dialog").innerText(),/takes Ninth Reach/);
    await act("dismiss");
    await act("embark");await submit();await act("move");
    if(game==="hh"){
      await el("#cp-world").selectOption("w0");await submit();
    }else{
      assert.equal((await state()).state.ap,2);
      assert.match(await el('[data-cp="travel"]').innerText(),/2 AP/);
      await act("travel");
      assert.equal((await state()).state.ap,0);
    }
    assert.notEqual((await state()).state.fleets[0].world,"w1");
    await act("exit");assert.equal(await p.evaluate(()=>JSON.stringify(army)),armyBefore);
    console.log(game,"custom system, third player, fourth fleet, manual resolution and onward travel passed");
  }
};
if(require.main===module)(async()=>{
  mkdirSync(".cache",{recursive:true});
  const browser=await require("playwright").chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  try{
    const page=await browser.newPage({hasTouch:true,isMobile:true}),errors=[];
    page.on("pageerror",e=>{console.error(e);errors.push(e.message);});
    page.setDefaultTimeout(4200);
    await page.goto(pathToFileURL(resolve("index.html")).href);
    await page.waitForSelector(".card");
    await module.exports(page);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
