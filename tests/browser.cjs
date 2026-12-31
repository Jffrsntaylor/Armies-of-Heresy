"use strict";
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {existsSync,mkdirSync}=require("node:fs");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
async function run(){
  const browser=await chromium.launch({channel:process.env.CHANNEL || "chrome",headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    page.setDefaultTimeout(4500);
    const errors=[];
    page.on("pageerror",e=>{errors.push(e.message);console.error(e);});
    const $=s=>page.locator(s).first();
    const click=s=>$(s).click();
    const action=a=>click('[data-action="'+a+'"]');
    const shot=async name=>{
      await page.evaluate(()=>document.fonts.ready);
      await page.screenshot({path:".cache/"+name+".png"});
    };
    const selectArmy=async name=>{
      const id=await page.locator("#force option").evaluateAll((opts,n)=>opts.find(o=>o.textContent===n)?.value,name);
      assert(id,"Missing army "+name);
      await $("#force").selectOption(id);
      await click('dialog [type=submit]');
    };
    const add=async name=>{
      await $("#query").fill(name);
      await click('.catalog-row [data-action="add"]');
    };
    mkdirSync(".cache",{recursive:true});
    await page.goto(pathToFileURL(resolve("index.html")).href);
    const hasHH=existsSync("data/hh.js");
    if(hasHH){
      await $("#army .unit").waitFor();
      await shot("hh");
      await click("#army .selected .unit-name");
      await shot("squad");
      console.log("Heresy roster",await $("#army").innerText().then(s=>s.slice(0,420)));
      await $("#look").fill("fury of the legion");
      await click('#hit0');
      assert((await $("#sheet").innerText()).length>100);
      await action("back");
      await action("new");
      await $("#side").selectOption("Traitor");
      await selectArmy("Sons of Horus");
      await add("Tactical Squad");
      await action("allies");await selectArmy("Solar Auxilia");
      await add("Infantry Tercio");
      await shot("ally");
      assert.equal(await page.locator(".card").count(),2);
      await action("allies");await selectArmy("Daemons of the Ruinstorm");
      await click('dialog [type=submit]');
      await add("Lesser Daemons");
      assert.equal(await page.locator(".card").count(),2);
      await page.reload();
      await $("#army .unit").waitFor();
      assert.equal(await page.locator(".card").count(),2);
      await action("export");
      const [file]=await Promise.all([page.waitForEvent("download"),action("json")]);
      await action("library");
      await $("#import").setInputFiles(await file.path());
      await page.locator("h1").filter({hasText:"imported"}).waitFor();
      assert.equal(await page.locator(".card").count(),2);
      await action("unit-menu");await action("duplicate");
      assert.equal(await page.locator(".card").count(),3);
      await action("undo");assert.equal(await page.locator(".card").count(),2);
    }
    await click('nav [data-game=tow]');
    await $(".card").waitFor();
    await shot("tow");
    await click("#army .selected .unit-name");
    await shot("tow-edit");
    await action("new");await selectArmy("The Empire of Man");
    await add("State Troops");
    const qty=await $('.step input');
    const orig=await qty.inputValue();
    assert.equal(+orig,10);
    await action("plus");
    assert.equal(await qty.inputValue(),"11");
    assert.equal(await $(".budget b").textContent(),"55");
    await action("undo");assert.equal(await qty.inputValue(),"10");
    await action("redo");assert.equal(await qty.inputValue(),"11");
    await action("extra");
    await $("dialog input[name=name]").fill("Campaign upgrade");
    await $("dialog input[name=cost]").fill("5");
    await click('dialog [type=submit]');
    assert.equal(await $(".budget b").textContent(),"60");
    await $("#look").fill("stubborn");
    await $("#look").press("Enter");
    assert((await $("#sheet").innerText()).length>90);
    await page.setViewportSize({width:390,height:844});
    await shot("mobile");
    for(const panel of ["catalogue","reference","roster"]){
      await click("button[data-panel="+panel+"]");
      assert(await $("#"+panel).isVisible());
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    if(existsSync("data/fifth.js")){
      await page.setViewportSize({width:1440,height:900});
      await click('nav [data-game=fifth]');
      await page.locator("#sheet h2").filter({hasText:"Tactical Squad"}).waitFor();
      await shot("fifth");
      const standardBooks=await page.evaluate(()=>{
        const books=window.catalogues.fifth.books||[];
        return books.some(b=>b.name==="Space Marines"&&b.count===148)&&books.some(b=>b.name==="Rulebook"&&b.count===123);
      });
      if(standardBooks){
        await click(".sheet-links [data-book]");
        const loaded=()=>page.waitForFunction(()=>document.querySelector("#scan")?.naturalWidth>0);
        await loaded();
        assert.equal(await $("#scan-book").innerText(),"Space Marines");
        assert.equal(await $("#scan-page").inputValue(),"136");
        await shot("reader");
        await click("#next-page");
        assert.equal(await $("#scan-page").inputValue(),"137");
        await click("#prev-page");await click("#zoom-in");
        assert.equal(await $("#zoom-reset").innerText(),"125%");
        await page.keyboard.press("Escape");
        await $("#look").fill("Feel No Pain");await $("#look").press("Enter");
        assert((await $("#sheet").innerText()).length>120);
        await click("#sheet [data-book]");
        await loaded();
        assert.equal(await $("#scan-page").inputValue(),"84");
        await click("#close-book");
        await action("back");
        await action("gear");
        await click("#gear-title + details summary");
        await click('#gear-title + details .term');
        assert.equal(await $("#definition-title").textContent(),"Rapid Fire");
        await action("close-rule");
        await click("#gear-title + details > .definition > [data-find]");
        await loaded();await click("#close-book");
      }
      await require("./guard.cjs")(page);
      await require("./battle.cjs")(page);
      await action("new");await $("#side").selectOption("Xenos");
      await selectArmy("Necrons");await add("Necron Warriors");
      assert.equal(await $(".budget b").textContent(),"65");
      await page.reload();await $("#army .unit").waitFor();
      assert.equal(await $(".budget b").textContent(),"65");
      await page.setViewportSize({width:390,height:844});
      await click("button[data-panel=reference]");
      await shot("mobile-fifth");
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await click('#gear-title + details summary');
      await page.locator('#gear-title + details .term').filter({hasText:"Gauss"}).click();
      assert((await $('#definition .full-text').innerText()).length>100);
      await action("close-rule");
      if(standardBooks){
        await action("books");
        await $("#book-scope").selectOption({label:"Rulebook"});
        await $("#page-search").fill("vehicle damage table");
        await click("#page-list button");
        await $("#scan").waitFor();
        await page.waitForFunction(()=>document.querySelector("#scan")?.naturalWidth>0);
        await shot("mobile-reader");
        await click("#close-book");
      }
      await require("./links.cjs")(page);
      await require("./codex.cjs")(page);
      await require("./army-tools.cjs")(page);
      await require("./campaign-battle.cjs")(page);
      await require("./campaign.cjs")(page);
      await require("./modes-browser.cjs")(page);
    }
    assert.deepEqual(errors,[]);
    console.log("Browser checks passed");
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
