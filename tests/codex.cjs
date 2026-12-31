"use strict";
const assert=require("node:assert/strict");
const {mkdirSync,writeFileSync}=require("node:fs");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
const makeExample=require("./codex-examples.cjs");

async function checkCodex(p,{pdf=false,publicBuild=false}={}){
  const sel=s=>p.locator(s).first(),click=s=>sel(s).click();
  const ready=async()=>{
    await p.waitForFunction(()=>document.querySelector("#cd-pages .cd-page")&&
      (!document.querySelector('[data-cd=print]').disabled||document.querySelector(".cd-overflow")));
    const problems=await p.evaluate(()=>Array.from(document.querySelectorAll(".cd-overflow .cd-slot"),s=>
      [s.parentNode.parentNode.querySelector(".cd-folio b").textContent,s.scrollHeight-s.clientHeight,
        s.scrollWidth-s.clientWidth,s.firstChild?.textContent.slice(0,48),s.lastChild?.textContent.slice(0,48)]));
    assert.deepEqual(problems,[]);
  };
  const open=async()=>{
    await click('[data-action=export]');
    await click('[data-action=codex]');
    await ready();
  };
  const verify=async()=>{
    await ready();
    const broken=await p.evaluate(()=>{
      const pages=[...document.querySelectorAll("#cd-pages .cd-page")];
      return [...document.querySelectorAll("#cd-pages [data-folio]")].filter(ref=>{
        const page=document.getElementById(ref.dataset.folio)?.closest(".cd-page");
        return !page||pages.indexOf(page)+1!==Number(ref.textContent)
          ||ref.closest("a").hash!=="#"+ref.dataset.folio;
      }).map(ref=>ref.dataset.folio);
    });
    assert.deepEqual(broken,[]);
    assert.equal(await p.locator(".cd-card:not(.cd-continued)").count(),
      await p.locator("#cd-pages.hh").count()?10:9);
    assert.equal(await p.locator(".cd-missing").count(),0);
    assert.equal(await p.locator("#cd-info").innerText(),"");
    assert.doesNotMatch(await sel("#cd-pages").innerText(),/undefined|NaN|\[object Object\]|data\/books\//);
    return p.locator(".cd-page").count();
  };
  const render=async path=>{
    if(!pdf)return;
    await p.evaluate(()=>Promise.all([...document.querySelectorAll("#cd-pages img")].map(i=>i.decode())));
    await p.pdf({path:resolve("dist",path+".pdf"),preferCSSPageSize:true,printBackground:true});
  };
  await p.setViewportSize({width:1440,height:900});
  global.window={catalogues:{}};
  for(const [game,name,alias,rule] of [
    ["fifth","Imperial-Guard-Codex","Bastonne’s Sappers","For the Honour of Cadia!"],
    ["hh","Horus-Heresy-Codex","Squad Varo","Fury of the Legion"],
    ["tow","Old-World-Codex","Ysabeau of the Ford","Storm Call"]
  ]){
    require((publicBuild?"../dist/site/data/":"../data/")+game+".js");
    const roster=makeExample(window.catalogues[game],game);
    Object.assign(roster.codex,{title:roster.name,record:true,size:game==="hh"?"letter":"a4"});
    const buffer=Buffer.from(JSON.stringify({format:"armies/v1",...roster},null,2));
    if(pdf)writeFileSync(resolve("dist",name+".army.json"),buffer);
    await p.setInputFiles("#import",{name:"sample.army.json",mimeType:"application/json",buffer});
    await p.waitForFunction(n=>typeof army!=="undefined"&&army?.name===n+" (imported)",roster.name);
    await open();
    const count=await verify();
    assert.equal(await p.locator(".cd-register").count(),1,"keep the example's contents on the cover");
    const text=await sel("#cd-pages").innerText();
    for(const value of [alias,rule,roster.codex.commander,roster.codex.notes])assert(text.includes(value),value);
    assert.equal(await p.locator("#cd-record").count(),1);
    const entries=await p.locator(".cd-def").count();
    console.log(game,count,"pages,",entries,"rule sections");
    await render(name);
    if(game==="fifth"){
      await p.screenshot({path:".cache/codex-preview.png"});
      const levy=sel(".cd-card:has-text('Winter Levy')");
      assert.match(await levy.innerText(),/Lasgun\s+20/);
      await click(".cd-index[href='#cd-u0']");
      assert.equal(await sel("#cd-jump").inputValue(),"1");
      await click("#cd-u0 .cd-list a");
      assert.match(await sel("#cd-jump option:checked").innerText(),/Rules & equipment/);
      await sel("#cd-unit").selectOption("2");
      await p.fill("[name=alias]","The 14th <Watch>");
      await p.fill("[name=comment]","Hold the bridge & wait.");
      await p.fill("#cd-options [name=title]","The Karsk Relief Column · Reserve");
      await click("[name=expanded]");
      await verify();
      assert(await p.locator(".cd-def").count()<=entries);
      await sel("#cd-options [name=size]").selectOption("letter");
      await click("[name=ink]");
      await click("[name=rules]");
      await click("[name=single]");
      assert.equal(await verify(),11);
      assert.equal(await p.locator("#cd-pages img,.cd-def").count(),0);
      await render("Guard-low-ink");
      await p.setViewportSize({width:390,height:844});
      await click("[data-cd=customise]");
      await click("[name=record]");
      await click("[data-cd=preview]");
      assert.equal(await verify(),10);
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
        document.querySelector("#cd-start").getBoundingClientRect().right<=innerWidth));
      await click("[data-cd=zoom]");
      await click("[data-cd=close]");
      await p.setViewportSize({width:1440,height:900});
      await click('[data-action=undo]');
      assert.equal(await p.evaluate(()=>army.codex.title),roster.name);
      await click('[data-action=redo]');
      assert.equal(await p.evaluate(()=>army.codex.size),"letter");
      await p.reload();
      await p.waitForSelector(".card");
      if(publicBuild)await p.waitForSelector("#offline[data-status=ready]",{timeout:30000});
      await open();
      assert.match(await sel("#cd-u2").innerText(),/The 14th <Watch>/);
      assert.match(await sel("#cd-u2").innerText(),/Hold the bridge & wait\./);
      assert.equal(await sel(".cd-intro h1").innerText(),"The Karsk Relief Column · Reserve");
      assert.equal(await sel("#cd-options [name=size]").inputValue(),"letter");
    }
    await p.keyboard.press("Escape");
    await sel("#codex").waitFor({state:"hidden"});
  }
}
module.exports=checkCodex;
if(require.main===module)(async()=>{
  const browser=await require("playwright").chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  try{
    mkdirSync("dist",{recursive:true});mkdirSync(".cache",{recursive:true});
    const p=await browser.newPage();
    p.on("pageerror",e=>console.error(e));
    p.on("console",msg=>{if(msg.type()==="error")console.error(msg.text());});
    p.setDefaultTimeout(6000);
    await p.goto(pathToFileURL(resolve("index.html")).href);
    await p.waitForSelector(".card");
    await checkCodex(p,{pdf:true});
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
