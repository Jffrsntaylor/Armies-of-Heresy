"use strict";
const assert=require("node:assert/strict");

// Run after the three personalised codex examples have been imported.
module.exports=async function checkArmyTools(page){
  const first=s=>page.locator(s).first(),click=s=>first(s).click({timeout:5000});
  const query=async name=>{
    await page.fill("#look",name);
    assert((await first("#hit0 span").textContent()).includes(name),name);
    await page.press("#look","Enter");
  };
  const assertWidth=async selector=>assert(await first(selector).evaluate(e=>e.scrollWidth<=e.clientWidth+1),selector);
  for(const [game,rule,unit,weapon] of [
    ["fifth","For the Honour of Cadia!","Winter Levy","Lasgun"],
    ["hh","Fury of the Legion","Rhino Transport","Twin-linked Bolter"],
    ["tow","Storm Call","Peasant Bowmen","Longbow"]
  ]){
    await page.setViewportSize({width:1440,height:900});
    await click("nav [data-game="+game+"]");
    await page.locator("body[data-game="+game+"]:not(.loading)").waitFor();
    await click("[data-scope=roster]");
    await query(rule);
    assert.equal(await first("#sheet h2").textContent(),rule);
    await click("#sheet .favourite");
    await page.reload();
    await page.waitForSelector("#army .unit");
    if(await page.locator("#offline:not([hidden])").count())
      await page.waitForSelector("#offline[data-status=ready]",{timeout:30000});
    await click("[data-scope=saved]");
    assert.equal(await page.locator("#hits button").count(),1);
    await click("#hit0");
    assert.equal(await first("#sheet h2").textContent(),rule);
    await click("#sheet .favourite");
    await click("[data-scope=roster]");
    await query(unit);
    assert.match(await first("#sheet").innerText(),new RegExp(unit));
    await page.setViewportSize({width:360,height:790});
    await click("[data-panel=roster]");
    await click("#checks");
    await assertWidth("#modal");
    assert(await first("#modal .slot").isVisible(),game);
    await page.screenshot({path:".cache/checks-"+game+".png"});
    await click("#modal .slot");
    assert(await page.locator("#catalogue:visible,#roster:visible").count());
    await click("[data-panel=roster]");
    await click("#battle-open");
    await click("#modal [type=submit]");
    await click("[data-panel=reference]");
    await click("[data-scope=roster]");
    await query(unit);
    await assertWidth("#lookup");
    await assertWidth("#sheet");
    assert((await first(".fire-table").innerText()).includes(weapon));
    if(game==="hh"){
      assert.match(await first(".field-readout").innerText(),/3 \/ 3 HP/);
      await click("[data-panel=roster]");
      await click('.battle-card.selected [data-battle=single][data-amount="-1"]');
      await click("[data-panel=reference]");
      assert.match(await first(".field-readout").innerText(),/2 \/ 3 HP/);
    }
    await page.screenshot({path:".cache/battle-reference-"+game+".png"});
    await click("[data-battle=leave]");
    await click("#battle-open");
    assert((await first(".battle-card.selected").innerText()).includes(unit));
    if(game==="hh")assert.match(await first(".battle-card.selected").innerText(),/2 \/ 3 HP/);
    await click("[data-battle=leave]");
    console.log(game,"army checks, roster search, favourites, selected weapon and battle resume passed");
  }
  // A separate squadron tests that UI edits, JSON, and the battle snapshot
  // agree on which vehicle carries which weapons.
  await page.setViewportSize({width:1440,height:900});
  await click("nav [data-game=hh]");
  await click('[data-action="new"]');
  await page.selectOption("#force",{label:"Blood Angels"});
  await click("#modal [type=submit]");
  await page.fill("#query","Predator Squadron");
  await click('[aria-label="Add Predator Squadron"]');
  await click('[aria-label="Add one Predator"]');
  const tank=i=>page.locator(".editor .individual").nth(i);
  for(const [i,name] of ["Lascannon","Volkite Culverin"].entries()){
    const row=tank(i);
    const open=row.locator(".opt-row [data-action=expand]").first();
    if(await open.getAttribute("aria-expanded")!=="true")await open.click();
    await row.locator("[data-action=expand]").filter({hasText:"Sponson Mounted Weapons"}).last().click();
    await row.locator(".pick").filter({hasText:name}).first().click();
  }
  const before=await first(".budget b").innerText();
  await click("[data-action=export]");
  const file=page.waitForEvent("download");
  await click("[data-action=json]");
  await page.setInputFiles("#import",await (await file).path());
  await page.locator("#mast h1").filter({hasText:"(imported)"}).waitFor();
  assert.equal(await first(".budget b").innerText(),before);
  await click("[data-scope=roster]");
  await query("Predator");
  assert.match(await first("#sheet").textContent(),/Lascannon/);
  assert.doesNotMatch(await first("#sheet").textContent(),/Volkite Culverin/);
  await click("#battle-open");
  await click("#modal [type=submit]");
  assert.equal(await page.locator(".battle-card").count(),2);
  assert.match(await first(".fire-table").innerText(),/2× Lascannon/);
  await page.locator(".battle-unit").nth(1).click();
  assert.match(await first(".fire-table").innerText(),/2× Volkite Culverin/);
  assert.doesNotMatch(await first(".fire-table").innerText(),/Lascannon/);
  await click("[data-battle=leave]");
  console.log("Separate Heresy sponsons and imported battle loadouts passed");
};
if(require.main===module)(async()=>{
  const browser=await require("playwright").chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  try{
    const p=await browser.newPage();
    p.on("pageerror",e=>console.error(e));
    p.setDefaultTimeout(5000);
    await p.goto(require("node:url").pathToFileURL(require("node:path").resolve("index.html")).href);
    await p.waitForSelector(".card");
    await require("./codex.cjs")(p);
    await module.exports(p);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
