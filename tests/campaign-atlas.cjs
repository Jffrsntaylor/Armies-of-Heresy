"use strict";
const assert=require("node:assert/strict");
const {mkdirSync}=require("node:fs");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");

// Prepare a legal campaign in a fresh test profile with one active strike,
// a relic aboard a ship and a convoy travelling to the commander's home.
function scenario(){
  const c=CampaignData.preset(db,game);
  if(game==="tow"){
    CampaignData.resize(c,12,"ring","web");
    c.players[0].name="W".repeat(48);
    c.worlds[4].name="V".repeat(38);
  }
  CampaignSupport.defaults(c);
  c.operations.start=30;
  const [player,enemy]=c.players,[ship,hostile]=c.fleets;
  const own=c.units.filter(u=>u.player===player.id);
  const reserve=own.find(u=>u.name==="Conscripts")||own[1];
  reserve.reserve=true;
  c.worlds[1].bearer=own[0].id;
  c.worlds[1].relic="The <Watch> & the Light";
  hostile.world=enemy.home;
  let state=CampaignState.create(c);
  state=CampaignState.apply(state,{type:"dispatch",unit:reserve.id,world:player.home});
  state=CampaignState.apply(state,{type:"strike",kind:"precision",fleet:ship.id,enemy:enemy.id});
  CampaignState.validate(state);
  localStorage.setItem("armies-of-heresy.campaign.v1.atlas-"+game,JSON.stringify({
    format:"campaign/v1",at:Date.now(),selected:ship.world,encounter:null,state
  }));
  const snapshot=JSON.stringify(state),ledger=CampaignAtlas.ledger(state);
  const cut=structuredClone(state);
  cut.round=2;cut.worlds[0].owner=null;
  const gone=structuredClone(state);
  gone.fleets[0].world=player.home;gone.strikes=[];
  const symbols=["depot","forge","bastion","relay","shrine","strike","convoy","relic","none"];
  return {
    unchanged:JSON.stringify(state)===snapshot,
    classic:CampaignAtlas.ledger({})===""&&CampaignAtlas.markers({}).length===0,
    icons:new Set(symbols.map(k=>CampaignAtlas.icon(k,state))).size,
    escaped:!ledger.includes("<Watch>")&&ledger.includes("&lt;Watch&gt;"),
    blocked:CampaignAtlas.ledger(cut).includes("Held"),
    moved:CampaignAtlas.ledger(gone).includes(c.worlds[0].name+(game==="tow"?" · With ":" · Aboard ")+ship.name),
    reserve:reserve.name,rp:state.players[0].rp
  };
}

async function run(){
  const browser=await require("playwright").chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  try{
    mkdirSync(".cache",{recursive:true});
    for(const game of ["fifth","hh","tow"]){
      const page=await browser.newPage({viewport:{width:1366,height:850},hasTouch:true,reducedMotion:"reduce"});
      page.setDefaultTimeout(6500);
      const errors=[];
      page.on("pageerror",e=>{errors.push(e.message);console.error(e);});
      await page.goto(pathToFileURL(resolve("index.html")).href);
      await page.waitForSelector(".card");
      await page.click("nav [data-game="+game+"]");
      await page.waitForSelector("body[data-game="+game+"]:not(.loading) .card");
      const stats=await page.evaluate(scenario);
      for(const k of ["unchanged","classic","escaped","blocked","moved"])assert.equal(stats[k],true,k);
      assert.equal(stats.icons,9);
      await page.click("#campaign-open");
      await page.click("#cp-home [data-cp=load]");
      const chart=page.locator("#cp-chart canvas");
      const caption=await chart.getAttribute("aria-label");
      assert.match(caption,/Holy relic present/);
      assert.match(caption,game==="tow"?/Siege bombardment active/:/Orbital strike active/);
      const standings=page.locator('[data-cp="page"][data-v="2"]');
      await standings.click();
      const ledger=page.locator(".cp-ledger");
      assert.equal(await ledger.locator(".ca-entry").count(),game==="tow"?17:9);
      assert.deepEqual(await ledger.locator("tbody tr:first-child td").allTextContents(),[String(stats.rp),"+3"]);
      assert.match(await ledger.locator('.ca-idle[data-v="w1"]').innerText(),/is with/);
      assert((await ledger.innerText()).includes(stats.reserve));
      assert.match(await ledger.innerText(),/The <Watch> & the Light/);
      assert.equal(await ledger.locator(".ca-strike").count(),1);
      assert.equal(await ledger.locator(".ca-relic").count(),game==="tow"?3:1);
      for(const [width,height] of [[1366,850],[768,1024],[700,364],[390,844],[320,568]]){
        await page.setViewportSize({width,height});
        await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
        const bad=await ledger.evaluate(root=>[root,...root.querySelectorAll("button,table"),root.parentElement]
          .filter(b=>b.scrollWidth>b.clientWidth+1||b.tagName==="BUTTON"&&b.clientHeight<44).map(b=>b.className));
        assert.deepEqual(bad,[],game+" at "+width);
        if(game==="fifth"&&(width===1366||width===320)){
          await chart.screenshot({path:".cache/atlas-map-"+width+".png"});
          await ledger.evaluate(root=>root.scrollIntoView({block:"start"}));
          await page.screenshot({path:".cache/atlas-ledger-"+width+".png"});
          await ledger.locator(".ca-entry").last().evaluate(button=>button.scrollIntoView({block:"end"}));
          await page.screenshot({path:".cache/atlas-sites-"+width+".png"});
        }
      }
      await ledger.locator(".ca-convoy").tap();
      assert.equal(await page.inputValue("#cp-world"),"w0");
      assert.match(await chart.getAttribute("aria-label"),game==="tow"?/Muster hall active/:/Muster depot active/);
      assert.match(await chart.getAttribute("aria-label"),game==="tow"?/1 inbound supply train/:/1 inbound convoy/);
      await standings.click();await ledger.locator('.ca-relic[data-v="w1"]').tap();
      assert.equal(await page.inputValue("#cp-world"),"w1");
      assert.deepEqual(errors,[]);
      await page.close();
    }
    console.log("All three campaign charts, site effects, live income, strikes, convoys and relic links passed from 320 to 1366px.");
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
