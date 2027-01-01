"use strict";
// Exercise the fantasy campaign through real controls. Check captions,
// option labels and private results in addition to the visible map.
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
const base=process.env.PAGES_URL?new URL("campaign.html",process.env.PAGES_URL).href:pathToFileURL(resolve("index.html")).href;
const sciFi=/\b(?:planets?|planetary|orbits?|orbital|fleets?|ships?|aboard|embark\w*|hull|boarding|warp|broadside|decks?|hangar|probe[s]?|space battle|star system|jump|Vesper|Nightfall|Talassar|orbital strike|spaceport|cargo|scans?|ground VP|ground battle|surface|vox relay|engines|worlds)\b/i;
async function run(){
  const b=await chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  const p=await b.newPage({viewport:{width:1366,height:862},hasTouch:true,isMobile:true,reducedMotion:"reduce"});
  const errors=[];
  p.on("pageerror",e=>{console.error(e);errors.push(e.message);});
  p.setDefaultTimeout(8500);
  const act=(a,v)=>p.locator('[data-cp="'+a+'"]'+(v==null?'':'[data-v="'+v+'"]')+':visible').first().click();
  const set=(key,v)=>p.selectOption('#campaign [name="'+key+'"]',v);
  const box=(key,v)=>p.selectOption('#cp-dialog [name="'+key+'"]',v);
  const submit=()=>p.click("#cp-dialog[open] [type=submit]");
  const size=(width,height)=>p.setViewportSize({width,height});
  const snap=async name=>{
    await p.evaluate(()=>document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())))));
    await p.screenshot({path:".cache/realm-"+name+".png"});
    if(name==="orders")await p.screenshot({path:".cache/realm-preview.jpg",quality:90});
  };
  async function check(re){
    const {bad,content}=await p.evaluate(()=>{
      const sections=Array.from(document.querySelectorAll("#campaign,#cp-dialog[open]"));
      const content=sections.flatMap(el=>[el.innerText,...Array.from(el.querySelectorAll("[aria-label],[title],option"),x=>x.getAttribute("aria-label")||x.title||x.textContent)]).join("\n");
      const bad=Array.from(document.querySelectorAll("#campaign,#cp-strip,#cp-rail,#cp-console,#cp-panel,#cp-tabs,#cp-layout,#cp-foot,#cp-dialog[open],#cp-dialog[open] .cp-content,.cm-plan,.op-pool,.cp-scan"))
        .filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>x.id||x.className);
      return {bad,content};
    });
    assert.deepEqual(bad,[]);assert.doesNotMatch(content,sciFi);assert.match(content,re);
    assert.deepEqual(errors,[]);
  }
  try{
    require("node:fs").mkdirSync(".cache",{recursive:true});
    await p.goto(base+"?campaign=tow",{waitUntil:"commit"});
    await p.waitForSelector("#cp-home [data-cp=new]",{timeout:95000});
    await check(/Siege of Greyford/i);await snap("home");
    await act("new");await check(/Realm map/i);await snap("setup");
    await act("help");await check(/Shield wall/i);await act("dismiss");
    await act("share-room");await check(/Starting provinces/i);await act("dismiss");
    await set("star","blue");await snap("winter");await set("star","gold");
    await act("page",1);await check(/Woodland/i);
    await act("page",2);await check(/Cohesion/i);
    await act("page",3);await check(/Garrison/i);
    await act("start");await check(/warbands/i);await snap("orders");
    for(const [i,re] of [[1,/Gilded Lances/i],[2,/standings/i],[3,/initiative/i],[0,/warbands/i]]){
      await act("page",i);await check(re);
    }
    await act("move");await check(/march/i);await act("cancel-move");
    await act("duel");await check(/Charge/i);
    await box("tactic","intercept");await box("counter","broadside");
    await box("die","6");await box("other","1");await snap("duel");
    await submit();await check(/Field battle result/i);await act("dismiss");
    await act("land");await check(/Deploy troops/i);await submit();
    await act("ground");await check(/Settlement battle/i);await act("manual");
    await p.fill("#cp-dialog [name=own]","6");await submit();await check(/Settlement battle result/i);await act("dismiss");
    await act("page",3);await check(/cohesion/i);
    console.log("Provinces, roads, deployment, field and settlement battles, journal and standings passed.");
    await size(360,800);await act("library");await act("new");
    await set("mode","defence");await check(/Capital defence/i);
    await set("mode","boarding");await check(/Camp raids/i);
    await act("start");await act("board");
    for(const k of ["bridge","hangar","engines"]){
      await p.check('#cp-dialog [name=deck][value="'+k+'"]');await check(/Supply wagons/i);
    }
    await snap("camp");await submit();await p.waitForSelector(".battle-card");
    await p.click("button[data-panel=catalogue]");
    assert.match(await p.innerText(".ground-brief"),/Raid total/i);
    assert.match(await p.innerText("#command"),/Grain cart/i);
    assert.doesNotMatch(await p.innerText("#command"),sciFi);
    await p.reload();await p.waitForSelector("#campaign [data-cp=resume]",{timeout:65000});await check(/Raiding/i);
    await act("resume");await p.waitForSelector(".battle-card");
    await p.locator('[data-battle=finish]:visible').first().click();
    assert.match(await p.innerText(".report-text"),/Camp raid result/i);
    await p.click("#modal [type=submit]");await check(/Resolve camp raid/i);await submit();await check(/Camp raid result/i);await act("dismiss");
    console.log("Camp raids, raid objectives, Battle Mode reload and results passed.");
    await size(320,715);await act("library");await act("new");
    await p.check("#campaign [name=fog]");
    await act("page",2);await set("commander","p1");await set("base-p1f0","w2");
    await act("page",3);await set("all","w2");await act("start");await act("handoff");
    await p.selectOption("#cp-world","w2");
    for(const die of [4,5]){
      await act("probe-here","w2");await check(/Mounted scouts/i);
      await p.locator("#cp-dialog [type=submit]").evaluate((el,d)=>{
        const random=Math.random;
        try{Math.random=()=>(d-.5)/6;el.click();}finally{Math.random=random;}
      },die);
      await check(die===4?/Scouts’ report/i:/Scouts intercepted/i);
      await snap("patrol-"+die);await act("dismiss");await check(/Scouts · Round/i);
    }
    await act("page",3);await check(/riders/i);
    await act("help");await check(/patrols/i);await act("dismiss");
    await act("page",0);await act("fit");await snap("mobile");
    await act("library");await check(/Siege of Greyford/i);
    await act("vesper");await check(/Banner of the White Hart/i);await submit();
    await act("fire-mission");await check(/Siege bombardment/i);await act("dismiss");
    await act("logistics");await check(/Reinforcement/i);await act("dismiss");
    await act("page",3);await check(/Greyford/i);
    console.log("Mounted scouts, interception, last known sightings, Greyford, siege and reinforcements passed.");
    // An older campaign may use 3D coordinates and include names that
    // resemble commands. Importing must never rewrite those strings.
    const prior=await p.evaluate(()=>{
      const prefix="armies-of-heresy.campaign.v1.";
      const save=JSON.parse(localStorage[prefix+sessionStorage[prefix+"open.id"]]);
      save.state.worlds[1].name="Vesper";
      save.state.worlds[1].z=.17;
      save.state.fleets[0].name="Fleet <North> & Banner";
      save.state.log.push({round:1,player:"p0",text:"Keep my original fleet note."});
      return save;
    });
    await p.setInputFiles("#cp-import",{name:"old.campaign.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(prior))});
    await p.waitForSelector('#cp-head h2:text-matches("imported","i")');
    assert.match(await p.getAttribute("#cp-chart canvas","aria-label"),/Realm map.*Vesper/i);
    assert.match(await p.innerText("#cp-panel"),/Fleet <North> & Banner/);
    await act("page",3);assert.match(await p.innerText("#cp-panel"),/Keep my original fleet note/);
    assert.deepEqual(errors,[]);
    console.log("Older positions, names and notes survived import.");
  }catch(error){
    await snap("error").catch(()=>{});throw error;
  }finally{await b.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
