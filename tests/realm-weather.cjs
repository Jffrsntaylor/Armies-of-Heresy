"use strict";
// Exercise the Old World campaign through setup, orders, scout reports
// and score previews. All campaigns stay on one isolated device.
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
const base=process.env.PAGES_URL?new URL("campaign.html",process.env.PAGES_URL).href:pathToFileURL(resolve("index.html")).href;
const prefix="armies-of-heresy.campaign.v1.";
const seasons={white:"Spring",gold:"Summer",red:"Autumn",blue:"Winter"};

async function run(){
  const browser=await chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  const p=await browser.newPage({viewport:{width:1280,height:820},hasTouch:true,isMobile:true,reducedMotion:"reduce"});
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  p.setDefaultTimeout(9000);
  const state=()=>p.evaluate(k=>JSON.parse(localStorage[k+sessionStorage[k+"open.id"]]).state,prefix);
  const button=(a,v)=>p.locator('[data-cp="'+a+'"]'+(v==null?"":'[data-v="'+v+'"]')+':visible').first();
  const act=(a,v)=>button(a,v).click();
  const submit=()=>p.click("#cp-dialog[open] [type=submit]");
  const set=async(key,value)=>{
    const field=p.locator('#campaign [name="'+key+'"]');
    if(await field.evaluate(e=>e.tagName==="SELECT"))await field.selectOption(String(value));
    else{await field.fill(String(value));await field.blur();}
  };
  const box=(key,value)=>p.selectOption('#cp-dialog [name="'+key+'"]',value);
  const world=id=>p.selectOption("#cp-world",id);
  const chart=()=>p.getAttribute("#cp-chart canvas","aria-label");
  const fresh=async()=>{
    await act("library");await act("new");
  };
  const end=async(fog=false)=>{
    await act("end");await submit();if(fog)await act("handoff");
  };
  const fit=async()=>{
    const bad=await p.evaluate(()=>Array.from(document.querySelectorAll(
      "#campaign,#cp-strip,#cp-head,#cp-rail,#cp-layout,#cp-panel,#cp-foot,.cp-season,.cp-terrain,#cp-dialog[open],#cp-dialog[open] .cp-content"))
      .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.id||e.className));
    assert.deepEqual(bad,[]);assert.deepEqual(errors,[]);
  };
  async function season(round,star,turn="p0"){
    const s=await state();
    assert.deepEqual([s.round,s.turn,s.star],[round,turn,star]);
    assert.match(await p.innerText(".cp-season"),new RegExp(seasons[star],"i"));
    await fit();
  }
  async function march(id,from,to,cost,{disabled=false,confirm=false,destination=to}={}){
    const before=await state();
    await world(from);await act("move",id);
    const target=button("travel",id+":"+to);
    assert.match(await target.innerText(),new RegExp(cost+"\\s*AP","i"));
    assert.equal(await target.isDisabled(),disabled);
    const route=await chart();
    assert.match(route,new RegExp(before.worlds.find(w=>w.id===to).name+" · March "+cost+" AP","i"));
    await fit();
    if(disabled){
      assert.match(route,/Not enough AP/i);
      await world(to);
      assert.equal(await p.locator("#cp-dialog[open] [type=submit]:enabled").count(),0);
      assert.match(await p.innerText("#cp-dialog[open]"),/1 AP left/i);
      await fit();await act("dismiss");await act("cancel-move");
      assert.deepEqual(await state(),before);
      return;
    }
    if(confirm){
      await world(to);assert.match(await p.innerText("#cp-dialog[open]"),new RegExp(cost+"\\s*AP","i"));
      await submit();
    }else await target.click();
    const after=await state();
    assert.equal(after.ap,before.ap-cost);
    assert.equal(after.fleets.find(f=>f.id===id).world,destination);
  }
  async function calendar(){
    assert.equal(await p.inputValue('#campaign [name=seasonLength]'),"1");
    await set("star","white");await set("actions",3);await set("target",0);
    await act("page",1);await set("planet","w0");
    for(const [type,effect] of [
      ["ice",/Snow pass.*\+2 VP/is],["forge",/Mountain hold.*\+1 in field/is],
      ["hive",/Walled city.*\+1 VP/is],["desert",/Heath.*Charge.*\+1/is],
      ["volcanic",/Badlands.*Flank.*\+1/is],["ocean",/Riverlands.*Shield wall.*\+1/is],
      ["garden",/Woodland.*ambush/is],["gas",/Marsh.*2 AP/is]
    ]){
      await set("type",type);
      assert.match(await p.innerText("#cp-panel .cp-terrain"),effect);
    }
    await act("start");await season(1,"white");
    await p.click(".cp-season");
    const reference=await p.innerText("#cp-dialog[open]");
    for(const name of Object.values(seasons))assert.match(reference,new RegExp(name,"i"));
    assert.match(reference,/Summer begins in round 2/i);
    await fit();await act("dismiss");
    await world("w1");
    assert.match(await p.innerText(".cp-terrain"),/Riverlands/i);
    await march("p0f0","w1","w0",2,{confirm:true});
    assert.match(await p.innerText(".cp-terrain"),/Marsh/i);
    assert.equal((await state()).ap,1);
    // Costs cap at the turn budget, never at the AP left this turn.
    await march("p0f0","w0","w1",2,{disabled:true});
    await end();await season(1,"white","p1");
    await end();await season(2,"gold");
    await march("p0f0","w0","w1",1);
    await march("p0f0","w1","w0",1);
    await end();await end();await season(3,"red");
    await march("p0f0","w0","w1",1);
    await march("p0f0","w1","w0",2);
    await end();await end();await season(4,"blue");
    await march("p0f0","w0","w1",2);
    await march("p0f0","w1","w2",2,{disabled:true});
    await end();await end();await season(5,"white");
    await p.reload();await p.waitForSelector(".cp-season",{timeout:65000});
    await season(5,"white");
    console.log("Spring river crossing, marsh roads, winter costs, disabled route, season rotation and reload passed.");
    await p.setViewportSize({width:360,height:790});await fresh();
    await set("star","blue");await set("seasonLength",2);await set("actions",1);
    await act("start");await season(1,"blue");
    await march("p0f0","w1","w2",1);
    await end();await end();await season(2,"blue");
    await end();await end();await season(3,"white");
    console.log("Two-round calendar and single-order campaign passed.");
  }
  async function battle(){
    await fresh();await set("star","red");await set("seasonLength",0);
    await act("page",1);await set("planet","w1");await set("type","forge");await set("defence",3);
    await act("start");await end();await end();await season(2,"red");
    await world("w1");
    assert.match(await p.innerText(".cp-terrain"),/Mountain hold/i);
    await act("duel");
    // Both warbands have 2 attack + 2 armour. Flank adds 1 in autumn,
    // then the defending owner gains 1 for the mountain pass.
    await box("tactic","intercept");await box("counter","intercept");
    await box("die","6");await box("other","1");
    assert.equal(await p.innerText("#cp-tactic"),"6 + 5");
    assert.equal(await p.innerText("#cp-counter"),"1 + 6");
    await fit();await submit();
    assert.match(await p.innerText("#cp-dialog[open]"),/6 \+ 5 = 11.*1 \+ 6 = 7/i);
    await act("dismiss");await act("land");await submit();await act("ground");
    const bonuses=await p.locator("#cp-dialog .cp-line strong").allInnerTexts();
    assert.deepEqual(bonuses,["+2 VP","+5 VP"]); // field support vs 3 defence + 2 terrain
    await act("manual");await p.fill("#cp-dialog [name=own]","4");
    assert.match(await p.innerText("#cp-total"),/6\s*–\s*5/);
    await fit();await submit();await act("dismiss");
    assert.equal((await state()).worlds[1].owner,"p0");
    console.log("Fixed autumn, Flank and Mountain hold field and settlement modifiers passed.");
  }
  async function woodland(die,rout=false){
    await fresh();await p.check("#campaign [name=fog]");
    await act("page",2);await set("commander","p0");await set("base-p0f0","w2");
    if(rout){await set("commander","p1");await set("max-p1f0",1);}
    await act("page",3);await set("commander","p1");await set("all","p1f0");
    await act("start");await act("handoff");await world("w2");
    assert.match(await p.innerText(".cp-terrain"),/Woodland/i);
    await act("ambush","p0f0");
    assert.match(await p.innerText("#cp-dialog[open]"),/1 AP/i);
    await fit();await submit();
    const laid=await state();
    assert.equal(laid.ap,laid.actions-1);assert.equal(laid.fleets[0].ambush,true);
    assert.match(await chart(),/Ambush set/i);
    await end(true);await world("w1");await act("move","p1f0");
    assert.doesNotMatch(await chart(),/Ambush set/i);
    assert.doesNotMatch(await button("travel","p1f0:w2").innerText(),/Ambush set|Gilded Lances/i);
    await act("cancel-move");await world("w2");await act("probe-here","w2");
    // Only the local referee's one patrol check is fixed.
    await p.locator("#cp-dialog [type=submit]").evaluate((button,roll)=>{
      const random=Math.random;
      try{Math.random=()=>(roll-.5)/6;button.click();}finally{Math.random=random;}
    },die);
    const caught=die>=5;
    assert.match(await p.innerText("#cp-dialog[open]"),caught?/Scouts intercepted/i:/Scouts’ report/i);
    await act("dismiss");
    const probed=await state();
    assert.equal(!!probed.fleets[0].ambush,caught);
    assert.equal(probed.ap,probed.actions-1);
    await march("p1f0","w1","w2",1,{destination:rout?probed.players[1].home:"w2"});
    if(caught){
      assert.match(await p.innerText("#cp-dialog[open]"),/ambush/i);
      await fit();await act("dismiss");
    }else assert(!await p.isVisible("#cp-dialog[open]"));
    const arrived=await state();
    assert(!arrived.fleets[0].ambush);
    assert.equal(arrived.fleets[1].hull,arrived.fleets[1].max-(caught?1:0));
    if(rout){
      // Interception followed by an immediate rout never grants sight.
      assert.deepEqual(arrived.sightings?.[1]||[],[]);
      await world("w2");
      assert.match(await chart(),/Fog of war/i);
      assert.doesNotMatch(await chart(),/Last seen|Gilded Lances|Ambush set/i);
      assert.doesNotMatch(await p.innerText("#cp-panel"),/Gilded Lances/i);
    }
    await fit();
  }
  try{
    await p.goto(base+"?campaign=tow",{waitUntil:"commit"});
    await p.waitForSelector("#cp-home [data-cp=new]",{timeout:95000});await act("new");
    await calendar();await battle();
    await p.setViewportSize({width:320,height:750});
    await woodland(5);await woodland(4);await woodland(6,true);
    console.log("Hidden woodland ambush, intercepted and successful scouts, cohesion and mobile layout passed.");
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
