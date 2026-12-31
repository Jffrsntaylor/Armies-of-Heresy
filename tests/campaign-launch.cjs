"use strict";
// Use CAMPAIGN_PREVIOUS to exercise a complete previous public build.
// The default fixture reproduces the old query-insensitive shell policy.
const {chromium}=require("playwright");
const {createServer}=require("node:http");
const {readFileSync,existsSync}=require("node:fs");
const {resolve,extname,sep}=require("node:path");
const assert=require("node:assert/strict");
const root=resolve(process.env.CAMPAIGN_SITE||"dist/site");
const previous=process.env.CAMPAIGN_PREVIOUS&&resolve(process.env.CAMPAIGN_PREVIOUS);
const prefix="/Armies-of-Heresy/";
const types={".js":"text/javascript",".html":"text/html",".css":"text/css",".svg":"image/svg+xml",
  ".woff2":"font/woff2",".png":"image/png",".webmanifest":"application/manifest+json"};
const oldIndex='<title>Previous release</title><input id="query"><script>navigator.serviceWorker.register("./sw.js")</script>';
const oldWorker=`
  self.oninstall=e=>e.waitUntil(caches.open("legacy").then(c=>c.add("./")));
  self.onactivate=e=>e.waitUntil(self.clients.claim());
  self.onfetch=e=>{
    const u=new URL(e.request.url);
    u.search="";
    if(u.href===self.registration.scope)e.respondWith(caches.match(u.href));
  };
`;
const marker="launch-regression-test";
let state="previous",leaked=false;
function serve(req,res){
  if(req.url.includes(marker)||req.headers.referer?.includes(marker))leaked=true;
  const path=new URL(req.url,"http://localhost").pathname;
  const filename=path.slice(prefix.length)||"index.html";
  const site=state==="previous"?previous:root;
  if(!path.startsWith(prefix)||state==="interrupted"&&filename==="campaign-live.js"){
    res.writeHead(503);res.end();return;
  }
  res.setHeader("Content-Type",types[extname(filename)]||"text/plain");
  if(!site)return res.end(filename==="sw.js"?oldWorker:oldIndex);
  const file=resolve(site,filename);
  if(!file.startsWith(site+sep)||!existsSync(file)){res.writeHead(404);res.end();return;}
  res.end(readFileSync(file));
}

async function main(){
  const server=createServer(serve);
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  const base="http://127.0.0.1:"+server.address().port+prefix;
  const fragment="#room="+marker+"%2Bx%3D";
  const link=game=>base+"campaign.html?campaign="+game+fragment;
  let browser;
  try{
    browser=await chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
    const errors=[];
    const context=async()=>{
      const ctx=await browser.newContext({viewport:{width:360,height:760},hasTouch:true});
      ctx.setDefaultTimeout(20000);
      // Only the local release files are relevant. No room or reference
      // servers are needed, even for the online upgrade test.
      await ctx.route(/^https:\/\//,r=>r.abort());
      ctx.on("page",p=>p.on("pageerror",e=>errors.push(e.message)));
      await ctx.addInitScript(prefix=>{
        if(location.pathname!==prefix||!location.hash)return;
        // Record what the application receives, then remove our dummy invite
        // to avoid joining a room during this isolated launch test.
        window.incoming=location.href;
        history.replaceState(null,"",location.pathname+location.search);
      },prefix);
      return ctx;
    };
    const check=async(p,game,controlled=true)=>{
      await p.waitForSelector("#cp-home [data-cp=join]");
      await p.click("#cp-home [data-cp=new]");
      await p.waitForSelector("#cp-chart canvas");
      const result=await p.evaluate(()=>[window.incoming,document.body.dataset.game,
        document.querySelector('meta[name="app-release"]').content,navigator.serviceWorker?.controller?.scriptURL]);
      const received=new URL(result[0]);
      assert.equal(received.origin+received.pathname,base);
      assert.equal(received.searchParams.get("campaign"),game);
      assert.equal(received.hash,fragment);
      assert.equal(result[1],game);
      assert.match(result[2],/^[a-f0-9]{20}$/);
      if(controlled)assert.equal(result[3],base+"sw.js?v="+result[2]);
    };
    const ctx=await context(),old=await ctx.newPage();
    await old.setViewportSize({width:1280,height:800});
    await old.goto(base);
    await old.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await old.fill("#query","Keep this edit");
    state="interrupted";
    assert.equal(await old.evaluate(async()=>!(await (await fetch("?campaign=fifth")).text()).includes("app-release")),true);
    const tab=await ctx.newPage();
    await tab.goto(link("fifth"),{waitUntil:"commit"});
    await tab.getByRole("button",{name:"Retry"}).waitFor();
    assert.equal(await old.inputValue("#query"),"Keep this edit");
    state="current";
    await tab.getByRole("button",{name:"Retry"}).click();
    await check(tab,"fifth");
    assert.equal(await old.inputValue("#query"),"Keep this edit");
    await ctx.setOffline(true);
    const offline=await ctx.newPage();
    await offline.goto(link("hh"),{waitUntil:"commit"});
    await check(offline,"hh");
    assert.equal(await offline.evaluate(()=>navigator.onLine),false);
    await ctx.close();
    const fresh=await context(),first=await fresh.newPage();
    await first.goto(link("tow"),{waitUntil:"commit"});
    await check(first,"tow");await fresh.close();
    const plain=await context();
    await plain.addInitScript(()=>Object.defineProperty(navigator,"serviceWorker",{value:undefined}));
    const basic=await plain.newPage();
    await basic.goto(link("fifth"),{waitUntil:"commit"});
    await check(basic,"fifth",false);await plain.close();
    assert(!leaked);
    assert.deepEqual(errors,[]);
    console.log("Campaign entry passed interrupted update, retry, no tab reload, offline, first launch, no worker and invite fragment checks.");
  }finally{await browser?.close();server.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
