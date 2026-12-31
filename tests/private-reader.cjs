"use strict";
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");

async function run(){
  const browser=await chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1360,height:900}});
    const click=s=>page.locator(s).first().click();
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    page.setDefaultTimeout(5000);
    await page.goto(pathToFileURL(resolve(".cache/reader-test/index.html")).href);
    for(const [game,name,term,other] of [["hh","Tactical Squad","Signal Lantern","Silver River"],
      ["tow","Paladin","Silver River","Signal Lantern"]]){
      await click("nav [data-game="+game+"]");
      await page.waitForSelector("body[data-game="+game+"]:not(.loading)");
      await page.fill("#look",name);
      await page.press("#look","Enter");
      await click(".sheet-links [data-find]");
      await page.waitForFunction(()=>document.querySelector("#scan")?.naturalWidth>0);
      assert.equal(await page.inputValue("#scan-page"),"1");
      await click("#next-page");
      await click("#pin-page");
      assert.equal(await page.innerText("#pin-page"),"Unpin page");
      await click("#close-book");
      await page.reload();
      await page.waitForSelector("#library-button");
      await page.fill("#look",name);
      await page.press("#look","Enter");
      await click(".sheet-links [data-book]");
      assert.equal(await page.inputValue("#scan-page"),"2");
      await click("#pin-page");
      await click("#close-book");
      await page.locator(".sheet-links [data-find]").waitFor();
      await page.setViewportSize({width:390,height:844});
      await click("[data-panel=reference]");
      await click("#library-button");
      await page.fill("#page-search",other);
      assert.equal(await page.innerText("#page-count"),"0 pages");
      await page.fill("#page-search",term);
      assert.equal(await page.innerText("#page-count"),"1 page");
      await click("#page-list button");
      assert.equal(await page.inputValue("#scan-page"),"2");
      await click("#close-book");
      await page.setViewportSize({width:1360,height:900});
      assert(!await page.evaluate(()=>JSON.stringify(army).includes("Rulebook")));
    }
    assert.deepEqual(errors,[]);
    console.log("Local libraries, scanned page search, page pins and game isolation passed");
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
