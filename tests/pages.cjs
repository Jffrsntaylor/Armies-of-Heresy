"use strict";
const { chromium }=require("playwright");
const {createServer}=require("node:http");
const {readFileSync,existsSync,mkdirSync}=require("node:fs");
const {resolve,extname,sep}=require("node:path");
const assert=require("node:assert/strict");
const root=resolve("dist/site"), prefix="/Armies-of-Heresy/";
const types={".js":"text/javascript",".html":"text/html",".png":"image/png",".svg":"image/svg+xml",
  ".css":"text/css",".woff2":"font/woff2",".webmanifest":"application/manifest+json"};

function serve(req,res){
  const path=new URL(req.url,"http://localhost").pathname;
  const file=resolve(root,path.slice(prefix.length)||"index.html");
  if(!path.startsWith(prefix)||!file.startsWith(root+sep)||!existsSync(file)){
    res.writeHead(404);return res.end();
  }
  res.setHeader("Content-Type",types[extname(file)]||"text/plain");
  res.end(readFileSync(file));
}

async function test(){
  const server=createServer(serve);
  const live=process.env.PAGES_URL;
  if(!live)await new Promise(r=>server.listen(0,"127.0.0.1",r));
  const url=live||"http://127.0.0.1:"+server.address().port+prefix;
  let browser;
  try {
    browser=await chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
    const ctx=await browser.newContext({viewport:{width:1440,height:900}});
    const errors=[], warnings=[];
    ctx.on("page",p=>{
      p.on("pageerror",e=>{console.error(e);errors.push(e.message);});
      p.on("console",m=>{if(m.type()==="warning"&&m.text().includes("Reference unavailable"))warnings.push(m.text());});
    });
    const start=Date.now();
    let p=await ctx.newPage();
    const ready=async()=>{
      await p.locator("#army .card").first().waitFor();
      await p.waitForSelector("#offline[data-status=ready], #offline[data-status=partial]",{timeout:150000});
      const status=await p.locator("#offline").getAttribute("data-status");
      if(status==="partial"){
        console.error(warnings.length,warnings.slice(0,4));
        await p.click("#offline");
        console.error(await p.locator("#offline-report").innerText());
      }
      assert.equal(status,"ready");
      assert(await p.evaluate(()=>!!navigator.serviceWorker.controller));
      const counts=await p.evaluate(()=>Object.entries(window.catalogues).map(([id,d])=>[id,
        d.factions.length,Object.values(d.rules).filter(r=>r.text).length,
        Object.values(d.profiles).flatMap(x=>Object.values(x.stats)).filter(v=>v===null).length,
        !!(d.books||d.sections||Object.values(d.nodes).some(n=>n.pages))]));
      console.log("Catalogues",counts,Date.now()-start+" ms");
      assert.equal(counts.length,3);
      for(const [, ,rules,empty,privateData] of counts){
        assert(rules>1000);assert.equal(empty,0);assert.equal(privateData,false);
      }
    };
    mkdirSync(".cache",{recursive:true});
    await p.goto(url,{waitUntil:"domcontentloaded"});
    await p.locator("#army .card").first().waitFor();
    console.log("Roster visible after",Date.now()-start,"ms");
    await ready();
    const screenshot=async name=>p.screenshot({path:".cache/web-"+name+".png"});
    await screenshot("desktop");
    await p.click("#offline");
    await screenshot("status");
    await p.keyboard.press("Escape");
    for(const width of [320,390,768,920,1024,1380]){
      await p.setViewportSize({width,height:850});
      const dimensions=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth,document.querySelector("header").offsetHeight]);
      console.log("Width",dimensions);
      assert(dimensions[0]<=dimensions[1]);
      if(width===390)await screenshot("mobile");
    }
    await p.setViewportSize({width:1180,height:820});
    await p.fill("#query","Tactical Squad");
    const cards=await p.locator(".card").count();
    await p.locator(".catalog-row [data-action=add]").first().click();
    await p.close();
    await ctx.setOffline(true);
    p=await ctx.newPage();
    await p.goto(url,{waitUntil:"domcontentloaded"});
    await ready();
    assert.equal(await p.locator(".card").count(),cards+1);
    assert.equal(await p.evaluate(()=>navigator.onLine),false);
    for(const [key,rule] of [["hh","Fury of the Legion"],["tow","Stubborn"],["fifth","Gauss"]]){
      await p.click("nav [data-game="+key+"]");
      await p.locator("#look").fill(rule);
      await p.locator("#hit0").click();
      const text=await p.locator("#sheet").innerText();
      assert(text.length>90&&!text.includes("unavailable")&&!text.includes("Loading community"),text);
      assert(!await p.locator("#library-button").isVisible());
    }
    await p.setViewportSize({width:820,height:1180});
    await p.click("[data-panel=reference]");
    await screenshot("tablet");
    await p.reload();
    await ready();
    assert.equal(await p.locator("body").getAttribute("data-game"),"fifth");
    await require("./guard.cjs")(p);
    await require("./battle.cjs")(p);
    await require("./links.cjs")(p);
    await require("./codex.cjs")(p,{publicBuild:true});
    await require("./army-tools.cjs")(p);
    await require("./campaign-battle.cjs")(p,{publicBuild:true});
    await require("./campaign.cjs")(p,{publicBuild:true});
    await require("./modes-browser.cjs")(p);
    assert.deepEqual(errors,[]);
    console.log("Offline reopen, rules, layout and roster persistence passed",url);
  } finally {
    await browser?.close();
    server.close();
  }
}
test().catch(e=>{console.error(e);process.exitCode=1;});
