"use strict";

const assert=require("node:assert/strict");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
const makeExample=require("./codex-examples.cjs");
const BattleUnits=require("../battle-units.js");

module.exports=async function campaignBattle(page,{publicBuild=false}={}){
  global.window={catalogues:{}};
  const buttons=(selector,root=page)=>root.locator(selector);
  const action=(name,root=page)=>buttons('[data-battle="'+name+'"]',root).first().click();
  const card=name=>buttons(".battle-card").filter({has:buttons(".battle-unit strong").filter({hasText:name})});
  const submit=()=>buttons("#modal [type=submit]").click();
  const back=()=>buttons('#modal [data-action="cancel"]').click();
  const storage=()=>page.evaluate(()=>[JSON.stringify(army),localStorage.getItem("armies-of-heresy.v1"),
    localStorage.getItem("armies-of-heresy.battle.v1."+army.key),sessionStorage.getItem("armies-of-heresy.battle.v1.active")]);
  const start=async options=>assert(await page.evaluate(opts=>{
    window.exitResult="active";window.savedGame=null;
    return Battle.validCampaign(opts)&&Battle.startCampaign(opts,save=>window.savedGame=save,r=>window.exitResult=r);
  },options));
  const finish=async game=>{
    await action("finish");
    assert.match(await buttons(".report-text").innerText(),game==="tow"?/Settlement total/:/Ground total/);
    if(game==="fifth"){
      const file=page.waitForEvent("download");
      await action("download");
      const chunks=[];
      for await(const c of await (await file).createReadStream())chunks.push(c);
      const report=Buffer.concat(chunks).toString();
      assert.match(report,/Ground total · 5 – 3 VP/);
      assert.match(report,/North watch · 16 \/ 20/);
      assert.doesNotMatch(report,/In progress|First Section|data\/books/);
    }
    await submit();
    return page.evaluate(()=>window.exitResult);
  };
  for(const [game,names] of [
    ["fifth",["Winter Levy","Company Command Squad","Frost Command","Chimera"]],
    ["hh",["Rhino Transport"]],["tow",["Men-At-Arms"]]
  ]){
    await page.setViewportSize({width:1366,height:800});
    await page.evaluate(key=>switchGame(key),game);
    const original=await storage();
    const path=resolve(publicBuild?"dist/site/data":"data",game+".js");
    delete require.cache[path];require(path);
    const db=window.catalogues[game],roster=makeExample(db,game);
    const all=BattleUnits.build(db,roster);
    const forces=names.map((name,i)=>{
      const u=all.find(x=>x.label===name);
      return {source:u.id,name:i?name:"North watch",remaining:!i&&game==="fifth"?17:u.max,damage:null};
    });
    const opts={roster,opponent:"Devourers",mission:"The battle of Arcona",
      briefing:game==="tow"?"We hold the field. The enemy still holds the citadel.":"Our fleet has orbital control. The enemy still holds the citadel.",
      ownBonus:2,enemyBonus:1,forces};
    await start(opts);
    await page.evaluate(()=>refreshDescriptions());
    assert.equal(await buttons(".battle-card").count(),forces.length);
    assert.match(await buttons(".ground-brief").innerText(),game==="tow"?/Settlement total · 2 – 1 VP/:/Ground total · 2 – 1 VP/);
    const north=card("North watch");
    if(game==="fifth"){
      for(const width of [320,390,621,820,1280]){
        await page.setViewportSize({width,height:830});
        if(width<=900)await buttons("button[data-panel=catalogue]").click();
        for(const selector of ["header","#command-body",".ground-brief"]){
          assert(await buttons(selector).evaluate(el=>el.scrollWidth<=el.clientWidth+1),selector+" at "+width);
        }
        assert(await buttons('[data-battle="finish"] span').isVisible());
        if(width<=900)await buttons("button[data-panel=roster]").click();
      }
      assert.match(await north.innerText(),/17 \/ 20/);
      assert(await buttons('[data-battle="adjust"][data-amount="1"]',north).isDisabled());
      await action("adjust",north);
      await action("undo");
      assert.match(await north.innerText(),/17 \/ 20/);
      await action("redo");
      await action("next");
      await buttons("#command .officer").filter({hasText:"Creed"}).click();
      await submit();
      assert.match(await buttons("#command-body").innerText(),/Creed →/);
      await action("select",card("Chimera"));
      await action("status",card("Chimera"));
      await buttons('[data-status="Immobilised"]').click();
      await buttons(".disabled-guns button").first().click();
      await back();
      await action("select",north);
      await action("status",north);
      await buttons('[data-status="In reserve"]').click();
      await back();
      await action("points");
      await page.fill('#modal [name="own"]',"3");
      await page.fill('#modal [name="enemy"]',"2");
      await submit();
      assert.match(await buttons(".ground-brief").innerText(),/Ground total · 5 – 3 VP/);
    }else if(game==="hh"){
      await action("single",north);
      assert.match(await north.innerText(),/2 \/ 3 HP/);
    }else{
      await action("adjust",north);
      assert.match(await north.innerText(),/24 \/ 25/);
    }
    await action("leave");
    assert.equal(await page.evaluate(()=>window.exitResult),null);
    assert.deepEqual(await storage(),original);
    opts.saved=await page.evaluate(()=>window.savedGame);
    assert.doesNotMatch(JSON.stringify(opts.saved),/profiles|data\/books|catalogues|roster/);
    // Reject bad indexes, stray units, deployment changes and unknown fields.
    assert(await page.evaluate(o=>{
      const invalid=edit=>{const copy=structuredClone(o);edit(copy);return !Battle.validCampaign(copy);};
      const id=o.forces[0].source;
      return invalid(c=>c.saved.state.units[id].damage["-1"]=1)&&
        invalid(c=>c.saved.state.units[id].damage["0"]=900)&&
        invalid(c=>c.saved.state.units[id].status.push("Unknown"))&&
        invalid(c=>c.saved.state.units[id].other={})&&
        invalid(c=>c.saved.state.units.stray=c.saved.state.units[id])&&
        invalid(c=>c.saved.state.score.own=-1)&&
        invalid(c=>c.saved.state.objectives.push({owner:'a" autofocus',label:"X"}))&&
        invalid(c=>c.forces.push(c.forces[0]))&&
        invalid(c=>c.forces[0].source="missing");
    },opts));
    await start(opts);
    if(game==="fifth")assert.match(await north.innerText(),/In reserve/);
    const result=await finish(game);
    assert.equal(result.losses.length,forces.length);
    assert.equal(result.own,game==="fifth"?3:0);
    assert.equal(result.enemy,game==="fifth"?2:0);
    assert.equal(result.losses[0].remaining,game==="fifth"?16:game==="hh"?1:24);
    assert.deepEqual(result.losses[0].damage.status,[]);
    for(const loss of result.losses){
      const u=all.find(t=>t.id===loss.source);
      assert(await page.evaluate(([entry,row,left])=>Battle.validDamage(entry,row,left)&&
        !Battle.validDamage(entry,{damage:{"0":10000},status:[]},left)&&
        !Battle.validDamage(entry,{damage:{},status:["In reserve"]},left)&&
        !Battle.validDamage(entry,null,entry.max+1),[u,loss.damage,loss.remaining]));
    }
    if(game==="fifth"){
      assert.equal(result.losses[1].damage,null);
      assert.equal(result.losses[3].damage.status.length,2);
    }
    opts.saved=null;
    opts.forces=forces.map((f,i)=>({...f,...result.losses[i]}));
    await start(opts);
    if(game==="fifth"){
      assert.doesNotMatch(await north.innerText(),/In reserve/);
      assert.match(await north.innerText(),/16 \/ 20/);
      await action("select",card("Chimera"));
      await action("status",card("Chimera"));
      assert(await buttons('[data-status="Immobilised"]').isDisabled());
      assert(await buttons(".disabled-guns button").first().isDisabled());
      await back();
      await action("select",north);
      await action("status",north);
      await buttons('[data-status="Destroyed"]').click();await back();
      assert(await page.evaluate(o=>Battle.validCampaign({...o,saved:window.savedGame}),opts));
      for(let i=0;i<6;i++)await action("next");
      await action("wave",north);await submit();
      assert.match(await north.innerText(),/16 \/ 20/);
    }else if(game==="hh"){
      assert.match(await north.innerText(),/2 \/ 3 HP/);
      assert(await buttons('[data-battle="single"][data-amount="1"]').isDisabled());
      await action("status",north);
      await buttons('[data-status="Destroyed"]').click();
      await buttons('[data-status="Destroyed"]').click();await back();
      assert.match(await north.innerText(),/2 \/ 3 HP/);
    }else assert.match(await north.innerText(),/24 \/ 25/);
    await action("leave");
    assert.deepEqual(await storage(),original);
    console.log(game,"campaign ground battle, bonuses, losses, resume, file validation and isolation passed");
  }
};

if(require.main===module)(async()=>{
  const browser=await require("playwright").chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  try{
    const page=await browser.newPage(),errors=[];
    page.on("pageerror",error=>errors.push(error));
    page.setDefaultTimeout(5000);
    await page.goto(pathToFileURL(resolve("index.html")).href);
    await page.waitForSelector(".card");
    await module.exports(page);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
