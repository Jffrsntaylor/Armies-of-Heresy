"use strict";
// One isolated browser profile. The complete save is the local referee's
// board, while the UI on a shared device must show only the acting seat.
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
const base=process.env.PAGES_URL?new URL("campaign.html",process.env.PAGES_URL).href:pathToFileURL(resolve("index.html")).href;
const prefix="armies-of-heresy.campaign.v1.";
const privateCargo=/Amber Guard|Silver Quivers/;
const troop=(s,id)=>s.units.find(u=>u.id===id);
const warband=(s,id)=>s.fleets.find(f=>f.id===id);
async function run(){
  const browser=await chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  const p=await browser.newPage({viewport:{width:1280,height:820},hasTouch:true,isMobile:true,reducedMotion:"reduce"});
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  p.setDefaultTimeout(9000);
  const state=()=>p.evaluate(k=>JSON.parse(localStorage[k+sessionStorage[k+"open.id"]]).state,prefix);
  const button=(a,v)=>p.locator('[data-cp="'+a+'"]'+(v==null?"":'[data-v="'+v+'"]')+':visible').first();
  const act=(a,v)=>button(a,v).click();
  const dialog=p.locator("#cp-dialog[open]");
  const submit=()=>dialog.locator("[type=submit]").click();
  const field=key=>p.locator('#campaign [name="'+key+'"]');
  const set=(key,value)=>field(key).selectOption(value);
  const name=async(id,value)=>{
    const input=field("unit-"+id);
    await input.fill(value);await input.blur();
  };
  const world=id=>p.selectOption("#cp-world",id);
  const token=id=>p.locator('.cp-token-list [data-cp=inspect][data-v="'+id+'"]');
  const fit=async()=>{
    const bad=await p.evaluate(()=>Array.from(document.querySelectorAll(
      "#campaign,#cp-layout,#cp-head,#cp-panel,#cp-foot,.cp-token-list,.cp-attrition,#cp-dialog[open],#cp-dialog[open] .cp-content"))
      .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.id||e.className));
    assert.deepEqual(bad,[]);assert.deepEqual(errors,[]);
  };
  async function inspect(id,title,count){
    await token(id).first().click();
    assert.equal(await dialog.locator("h2").first().textContent(),title);
    assert((await dialog.innerText()).includes(count));
    assert.match(await dialog.innerText(),/fielded equipment/i);
    await fit();await act("dismiss");
  }
  async function tapRegiment(){
    // Observe the drawn locations for one repaint. Let the actual canvas
    // handle the touch, hit test, selection and opening the unit details.
    const capture=await p.evaluateHandle(()=>{
      const draw=CampaignPieces.draw;
      let points=[];
      CampaignPieces.draw=(...args)=>{points=draw(...args);return points;};
      return ()=>{CampaignPieces.draw=draw;return points;};
    });
    await world("w1");
    const point=await capture.evaluate(async stop=>{
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      return stop().find(t=>t.id==="w1"&&!t.stack);
    });
    await capture.dispose();
    assert(point,"Greyford had no individual regiment on the map");
    const u=troop(await state(),point.token);
    await p.locator("#cp-chart canvas").tap({position:{x:point.x,y:point.y}});
    assert.equal(await dialog.locator("h2").first().textContent(),u.name);
    assert.match(await dialog.innerText(),/fielded equipment/i);
    await act("dismiss");
  }
  async function winter(){
    // A besieged garrison and a warband in the same province, with
    // operations turned off. Characters and home troops never go below 1.
    await field("operations").uncheck();
    await set("star","blue");await set("seasonLength","1");
    await act("page",3);await set("commander","p0");
    await name("p0u1","Frost <Lances>");await name("p0u2","Gate Watch");
    await set("location-p0u2","w1");
    await set("commander","p1");await set("location-p1u2","w3");
    await act("start");await tapRegiment();
    await inspect("p0u1","Frost <Lances>","10/10");await inspect("p0u2","Gate Watch","10/10");
    const before=await state();
    assert.equal(before.star,"blue");assert(!before.operations);
    await act("end");
    const warning=await dialog.locator(".cp-attrition").innerText();
    assert.match(warning,/winter/i);assert.match(warning,/Frost <Lances>/i);
    assert.match(warning,/Gate Watch/i);assert.doesNotMatch(warning,/Chaos Warriors|Duke|Trebuchet/i);
    await fit();await act("dismiss");
    assert.deepEqual(await state(),before,"Cancelling the warning changed the campaign");
    await act("end");await submit();
    const next=await state();
    assert.equal(next.turn,"p1");assert.equal(next.star,"blue");
    for(const u of before.units){
      const after=troop(next,u.id);
      assert.equal(after.remaining,u.player==="p0"?Math.max(1,u.max-2):u.max,u.name);
    }
    await act("end");await fit();await submit();
    const spring=await state();
    assert.equal(spring.star,"white");assert.equal(spring.round,2);
    assert.equal(troop(spring,"p1u1").remaining,3,"Apply winter before changing seasons");
    assert.equal(troop(spring,"p1u2").remaining,5,"Home garrison lost strength");
    assert.equal(troop(spring,"p0u3").remaining,1);
    await world("w1");await inspect("p0u1","Frost <Lances>","8/10");
    await act("page",3);
    const journal=await p.innerText("#cp-panel");
    assert.match(journal,/Winter supply attrition at Greyford.*lost 6 models/i);
    assert.match(journal,/Winter supply attrition at Greyford.*lost 4 models/i);
    await act("page",0);await act("end");await submit();
    const later=await state();
    assert.equal(troop(later,"p0u1").remaining,7);
    assert.equal(troop(later,"p0u2").remaining,7);
    assert.equal(troop(later,"p0u3").remaining,1);
    await act("library");await act("new");
    await set("star","blue");await field("attrition").uncheck();
    await act("start");await act("end");
    assert.equal(await dialog.locator(".cp-attrition").count(),0);
    await submit();
    assert((await state()).units.every(u=>u.remaining===u.max));
    console.log("Winter losses, garrisons, unit tokens, cancellation, season boundary, last survivor and opt-out passed.");
  }
  async function handoff(){
    await act("end");await submit();
    await dialog.locator("[data-cp=handoff]").waitFor();
    assert(!await p.isVisible("#cp-panel"));
    await act("handoff");
  }
  async function march(id,from,to){
    await world(from);await act("move",id);await act("travel",id+":"+to);
    assert.equal(warband(await state(),id).world,to);
  }
  async function dispatch(id){
    await act("logistics");await act("send-unit",id);
    const menu=dialog.locator("[name=destination]");
    const destination=menu.locator("option").filter({hasText:/Briarwood.*Garrison/i});
    await menu.selectOption(await destination.getAttribute("value"));
    await fit();await submit();
  }
  async function raid(id,die){
    const before=await state();
    await act("raid-train",id);
    const preview=await dialog.innerText();
    assert.match(preview,/1 AP/i);assert.match(preview,/5\+/);
    assert.doesNotMatch(preview,privateCargo);assert.doesNotMatch(preview,/Briarwood|Highmarch/);
    await fit();
    // Limit the deterministic referee to this click on the local device.
    await dialog.locator("[type=submit]").evaluate((button,n)=>{
      const random=Math.random;
      try{Math.random=()=>(n-.5)/6;button.click();}finally{Math.random=random;}
    },die);
    const outcome=await dialog.innerText();
    assert.match(outcome,die===5?/success|destroyed/i:/failed|escaped/i);
    assert.doesNotMatch(outcome,privateCargo);assert.doesNotMatch(outcome,/Briarwood|Highmarch/);
    await fit();await act("dismiss");
    const after=await state();
    assert.equal(after.ap,before.ap-1);
    assert.equal(warband(after,id).raided,true);
    assert.equal(after.convoys.length,before.convoys.length-(die===5?1:0));
    assert.equal(after.players[0].rp,before.players[0].rp,"A raid changed the sender's RP balance");
    const report=after.log.filter(e=>e.player==="p1").at(-1).text;
    assert.match(report,new RegExp("Rolled "+die,"i"));
    assert.doesNotMatch(report,privateCargo);
    assert.equal(await p.locator('[data-cp=raid-train][data-v="'+id+'"]:enabled').count(),0);
  }
  async function supply(){
    await p.setViewportSize({width:360,height:780});
    await act("library");await act("new");
    await field("operations").check();await field("fog").check();
    await set("rp-delay","2");await act("opening","cold");
    // Remove the shortcut so Greyford is an intermediate province,
    // and add a road from the opposing army's home to the crossing.
    await act("page",1);await set("planet","w0");
    await p.uncheck('#campaign [name=link][value="w2"]');
    await set("planet","w1");await set("owner","p0");
    await p.check('#campaign [name=link][value="w3"]');
    await set("planet","w2");await set("owner","p0");
    await act("page",2);await set("commander","p1");await act("add-fleet");
    await act("page",3);await set("location-p1u2","p1f1");
    await set("commander","p0");
    await name("p0u1","Amber Guard");await name("p0u2","Silver Quivers");
    await set("location-p0u1","reserve");await set("location-p0u2","reserve");
    await act("start");await act("handoff");
    const start=await state();
    await dispatch("p0u1");await dispatch("p0u2");
    const sent=await state();
    assert.equal(sent.convoys.length,2);
    for(const c of sent.convoys)assert.deepEqual(c.route,["w0","w1","w2"]);
    assert.equal(sent.players[0].rp,start.players[0].rp-sent.convoys.reduce((n,c)=>n+c.cost,0));
    await march("p0f0","w0","w1");await handoff();
    await world("w1");
    assert.equal(await p.locator("[data-cp=raid-train]:enabled,.cp-token-list [data-cp=inspect]").count(),0);
    assert.doesNotMatch(await p.innerText("#cp-panel"),privateCargo);
    await march("p1f0","w3","w1");
    await inspect("p0u0","Duke","1/1");
    assert.equal(await token("p0u1").count(),0);
    await raid("p1f0",4);
    await march("p1f1","w3","w1");
    await raid("p1f1",5);
    const struck=await state();
    assert.deepEqual(struck.convoys.map(c=>c.unit),["p0u2"]);
    assert.equal(troop(struck,"p0u1").remaining,0);
    await act("page",3);
    const raider=await p.innerText("#cp-panel");
    assert.match(raider,/Rolled 4/i);assert.match(raider,/Rolled 5/i);
    assert.doesNotMatch(raider,privateCargo);
    await act("page",0);await handoff();
    const next=await state();
    assert(!next.fleets.some(f=>f.raided));
    await act("page",3);
    const defender=await p.innerText("#cp-panel");
    assert.match(defender,/Rolled 4/i);assert.match(defender,/Rolled 5/i);
    assert.match(defender,/Amber Guard/i);
    await act("page",0);await act("logistics");
    assert(await button("send-unit","p0u1").isEnabled());
    assert.match(await dialog.innerText(),/Silver Quivers/i);
    await fit();
    console.log("Intermediate supply road, private train raids, per-warband attempt, lost RP and redispatch passed.");
  }
  try{
    await p.goto(base+"?campaign=tow",{waitUntil:"commit"});
    await p.waitForSelector("#cp-home [data-cp=new]",{timeout:95000});await act("new");
    await winter();await supply();assert.deepEqual(errors,[]);
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
