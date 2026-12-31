"use strict";
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");

// Isolate the tactical controls from the strategic orders. Use real roster
// and relic lookups, including the same labels and IDs used to resume play.
module.exports=async function relicBattle(page){
  const first=q=>page.locator(q).first();
  const action=a=>first('[data-battle="'+a+'"]').click();
  const modal=k=>first('#modal [name="'+k+'"]');
  const submit=()=>first("#modal [type=submit]").click();
  const cancel=()=>first("#modal [data-action=cancel]").click();
  const card=name=>page.locator(".battle-card").filter({hasText:name}).first();
  const dice=async(a,b)=>{
    await modal("d1").selectOption(String(a));await modal("d2").selectOption(String(b));
  };
  const log=()=>page.evaluate(()=>window.checkSave.state.log.at(-1)?.text);
  const enter=async(game,boarding=false)=>assert(await page.evaluate(async({game,boarding})=>{
    await switchGame(game);
    const draft=CampaignData.preset(db,game);
    if(boarding)CampaignData.setMode(draft,"boarding");
    else for(const u of draft.units)CampaignData.place(u,"w1");
    CampaignSupport.defaults(draft);
    const relic=(world,player,name)=>Object.assign(world,{site:"shrine",relic:name,
      bearer:draft.units.find(u=>u.player===player.id).id});
    relic(draft.worlds[1],draft.players[0],"The <Watch> & Wheel");
    if(boarding)relic(draft.worlds[4],draft.players[1],"The Ninth Bell");
    const s=CampaignState.create(draft);
    const [own,other]=s.players;
    const e={fleet:s.fleets[0].id,enemy:s.fleets[1].id,deck:"hangar",first:"own",saved:null};
    const b=boarding?CampaignState.board(s,e):CampaignState.ground(s,"w1",other.id);
    if(boarding&&CampaignModes.create({}).options(s,{...e,units:[b.own[1].id]}).morale.own)return false;
    const opts=boarding?CampaignModes.create({}).options(s,e):{
      roster:own.roster,opponent:other.name,forces:b.own,enemyRoster:other.roster,enemyForces:b.enemy,
      mission:"Battle for Vesper",briefing:"Morning assault.",morale:CampaignSupport.morale(s,b)
    };
    window.checkOptions=opts;
    window.checkSave=null;
    window.checkResult=null;
    return Battle.startCampaign(opts,save=>window.checkSave=save,result=>window.checkResult=result);
  },{game,boarding}));
  const resume=()=>page.evaluate(()=>{
    const opts={...window.checkOptions,saved:window.checkSave};
    return Battle.validCampaign(opts)&&Battle.startCampaign(opts,save=>window.checkSave=save,result=>window.checkResult=result);
  });
  const size=async width=>page.setViewportSize({width,height:width===320?568:800});
  const fit=async()=>assert.deepEqual(await page.evaluate(()=>Array.from(document.querySelectorAll("#modal,.morale,.morale-roll,.morale-lead,#morale-result,.ground-brief"))
    .filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+1).map(el=>el.className||el.id)),[]);
  await size(390);
  await enter("fifth");
  const original=await page.evaluate(()=>JSON.stringify(window.checkSave.state.units));
  await card("Conscripts").locator(".battle-unit").click();
  await card("Conscripts").locator('[data-battle="morale"]').click();
  assert.equal(await modal("ld").inputValue(),"5");
  assert.equal(await first("#morale-target").innerText(),"Target 6");
  assert(await first("#modal [type=submit]").isDisabled());
  assert.match(await first("#morale-bonus").innerText(),/The <Watch> & Wheel/);
  await dice(4,2);
  assert.match(await first("#morale-result").innerText(),/Passed · 6 vs Ld 6/);
  for(const width of [320,820,1280,390]){await size(width);await fit();}
  require("node:fs").mkdirSync(".cache",{recursive:true});
  await page.screenshot({path:".cache/relic-morale.png"});
  await submit();
  assert.match(await log(),/Conscripts.*Tabletop 2D6.*Base Ld 5.*Target 6.*Passed/);
  await action("undo");assert.equal(await log(),undefined);
  await action("redo");assert.match(await log(),/Passed/);
  await first("button[data-panel=catalogue]").click();
  assert.match(await first(".ground-brief .morale-relic").innerText(),/The <Watch> & Wheel/);
  assert.equal(await first(".ground-brief .morale-relic").locator("watch").count(),0);
  await action("morale");
  assert.equal(await first("#morale-result").locator("circle").count(),0);
  await modal("team").selectOption("enemy");
  assert.equal(await modal("ld").inputValue(),"10");
  await modal("ld").fill("5");await dice(4,2);
  assert.match(await first("#morale-result").innerText(),/Failed · 6 vs Ld 5/);
  await submit();
  assert.match(await log(),/Chaos Lord.*Base Ld 5.*Failed/);
  assert.doesNotMatch(await log(),/Wheel/);
  await action("morale");await modal("ld").fill("");
  assert(await first("#modal [type=submit]").isDisabled());
  await modal("ld").fill("10");
  assert.equal(await first("#morale-target").innerText(),"Target 10");
  await first("#morale-roll").click();
  for(const key of ["d1","d2"])assert.match(await modal(key).inputValue(),/^[1-6]$/);
  await submit();assert.match(await log(),/Rolled 2D6.*Base Ld 10.*Target 10/);
  assert.equal(await page.evaluate(()=>JSON.stringify(window.checkSave.state.units)),original);
  await action("leave");assert(await resume());
  await action("report");
  const report=await first(".report-text").innerText();
  assert.match(report,/The <Watch> & Wheel/);
  assert.match(report,/Morale.*Conscripts/);
  assert.match(report,/Morale.*Chaos Lord/);
  await cancel();
  await size(1280);
  const hq=card("Company Command Squad");
  await hq.locator(".battle-unit").click();
  await hq.locator('[data-battle="models"]').first().click();
  const creed=page.locator(".model-row").filter({hasText:"Lord Castellan Creed"});
  const harm=creed.locator('[data-amount="-1"]');
  for(let i=0;i<10&&await harm.isEnabled();i++)await harm.click();
  await submit();await action("morale");
  assert.equal(await modal("ld").inputValue(),"8");
  assert.match(await first("#morale-source").innerText(),/Kell/);
  await cancel();
  const loss=hq.locator('[data-battle="adjust"][data-amount="-1"]');
  for(let i=0;i<8&&await loss.isEnabled();i++)await loss.click();
  await card("Conscripts").locator(".battle-unit").click();
  await card("Conscripts").locator('[data-battle="morale"]').click();
  assert.equal(await first("#morale-target").innerText(),"Target 5");
  await cancel();await action("leave");
  for(const game of ["hh","tow"]){
    await enter(game,true);
    assert.match(await first(".ground-brief").innerText(),/Ninth Bell/);
    await action("morale");await modal("team").selectOption("enemy");
    assert.match(await first("#morale-bonus").innerText(),/Ninth Bell/);
    await modal("bearer").selectOption("lost");
    assert.equal(await first("#morale-bonus").innerText(),"");
    await modal("bearer").selectOption("active");
    await modal("ld").fill("9");await dice(6,4);await submit();
    assert.match(await log(),/Ninth Bell.*Target 10.*Passed/);
    await action("leave");
    assert(await resume());await action("leave");
  }
  console.log("Morale relics, both sides, officer losses, manual and rolled dice, cap, undo, resume and reports passed");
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
