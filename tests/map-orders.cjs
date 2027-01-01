"use strict";
// Exercise real pointer input on both canvases. Only the coordinates come
// from the renderer. No order handler, hit test or confirmation is mocked.
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {resolve}=require("node:path");
const {pathToFileURL}=require("node:url");
const base=process.env.PAGES_URL?new URL("campaign.html",process.env.PAGES_URL).href:pathToFileURL(resolve("index.html")).href;
const prefix="armies-of-heresy.campaign.v1.";
const unit=(s,id)=>s.units.find(u=>u.id===id);
const group=(s,id)=>s.fleets.find(f=>f.id===id);
const childName="Harts <North> & West";
async function run(browser,game){
  const p=await browser.newPage({viewport:{width:1366,height:860},hasTouch:true,isMobile:true,reducedMotion:"reduce"});
  const touch=await p.context().newCDPSession(p);
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  p.setDefaultTimeout(7500);
  const state=()=>p.evaluate(k=>JSON.parse(localStorage[k+sessionStorage[k+"open.id"]]).state,prefix);
  const draft=()=>p.evaluate(k=>JSON.parse(sessionStorage[k+"setup.tow"]).s,prefix);
  const field=name=>p.locator('#campaign [name="'+name+'"]');
  const set=(name,value)=>field(name).selectOption(value);
  const act=(a,id)=>p.locator('[data-cp="'+a+'"]'+(id==null?"":'[data-v="'+id+'"]')+':visible').first().click();
  const world=id=>p.selectOption("#cp-world",id);
  const dialog=p.locator("#cp-dialog[open]");
  const canvas=p.locator("#cp-chart canvas");
  const submit=()=>dialog.locator("[type=submit]").click();
  const fit=async()=>{
    const bad=await p.evaluate(()=>Array.from(document.querySelectorAll(
      "#campaign,#cp-layout,#cp-panel,#cp-rail,#cp-foot,#cp-dialog[open],#cp-dialog[open] .cp-content,.cp-order-plan"))
      .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.id||e.className));
    assert.deepEqual(bad,[]);assert.deepEqual(errors,[]);
  };
  let observer;
  // Observe what was drawn in canvas CSS pixels, including stacked pieces.
  async function watch(){
    observer=await p.evaluateHandle(()=>{
      const draw=CampaignPieces.draw;
      let layer;
      CampaignPieces.draw=(context,points,...args)=>{
        const pieces=draw(context,points,...args);
        const regions=points.map(({body,x,y,label})=>({id:body.id,
          x:label?label.x+label.w/2:x,y:label?label.y+label.h/2:y,
          units:(body.tokens||[]).map(t=>t.id)}));
        layer={pieces,regions};return pieces;
      };
      return ()=>layer;
    });
  }
  async function frame(){
    await canvas.scrollIntoViewIfNeeded();
    const data=await observer.evaluate(async read=>{
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      return read();
    });
    assert(data,"The campaign did not draw its unit layer");
    return data;
  }
  const region=(f,id)=>f.regions.find(r=>r.id===id);
  function marker(f,from,id){
    const site=region(f,from);
    assert(site?.units.includes(id),id+" missing at "+from);
    const piece=f.pieces.find(x=>x.token===id)||f.pieces.find(x=>x.id===from&&x.stack);
    assert(piece,"No individual token or stack drawn for "+id);
    return piece;
  }
  async function drag(from,id,to,action="mouse",receiver){
    const f=await frame(),start=marker(f,from,id);
    const end=receiver?marker(f,to,receiver):region(f,to);
    const rect=await canvas.boundingBox();
    const at=t=>({x:rect.x+start.x+(end.x-start.x)*t,y:rect.y+start.y+(end.y-start.y)*t});
    const a=at(0),b=at(1);
    if(action==="touch"||action==="cancel"){
      const send=(type,xy)=>touch.send("Input.dispatchTouchEvent",{type,touchPoints:xy?[{...xy,id:1}]:[]});
      await send("touchStart",a);
      for(let i=1;i<=8;i++)await send("touchMove",at(i/8));
      await send(action==="cancel"?"touchCancel":"touchEnd");
    }else{
      await p.mouse.move(a.x,a.y);await p.mouse.down();
      await p.mouse.move(b.x,b.y,{steps:10});await p.mouse.up();
    }
    if(start.stack&&await dialog.locator("[data-cp=choose-piece]").count())await act("choose-piece",id);
  }
  async function plan(mode,cost,initial=mode){
    await dialog.locator(".cp-order-plan").first().waitFor();
    assert.equal(await dialog.locator("[name=mapMode]:checked").inputValue(),initial);
    if(initial!==mode)await dialog.locator('[name=mapMode][value="'+mode+'"]').check();
    const receipt=await dialog.locator(".co-receipt b").first().innerText();
    if(cost)assert.match(receipt,new RegExp("^"+cost+"\\s*AP","i"));
    else assert.match(receipt,/no AP cost/i);
    assert(await dialog.locator("[type=submit]").isEnabled());
    await fit();
  }
  async function deploy(){
    await field("fog").check();
    await set("star","blue");await set("seasonLength","0");
    await field("actions").fill("8");await field("actions").blur();
    await act("page",2);await set("commander","p1");await set("base-p1f0","w3");
    await act("page",3);await set("all","p1f0");await set("commander","p0");
    const original=await draft();
    const handle=p.locator('#cp-panel [data-grip="@p0f0"]');
    await handle.scrollIntoViewIfNeeded();
    const start=await handle.boundingBox(),to=region(await frame(),"w2"),rect=await canvas.boundingBox();
    await p.mouse.move(start.x+start.width/2,start.y+start.height/2);await p.mouse.down();
    await p.mouse.move(rect.x+to.x,rect.y+to.y,{steps:10});
    assert(await p.locator(".co-ghost").isVisible());await p.mouse.up();
    await plan("place-fleet");await act("dismiss");assert.deepEqual(await draft(),original);
    await drag("w1","p0u0","w2");
    await plan("place-unit");await act("dismiss");
    assert.deepEqual(await draft(),original);
    await drag("w1","p0u0","w2","touch");
    await plan("place-unit");await submit();
    const placed=await draft();
    assert.equal(unit(placed,"p0u0").world,"w2");
    assert.equal(unit(placed,"p0u0").fleet,null);
    assert.equal(group(placed,"p0f0").world,"w1");
    await act("start");await act("handoff");await world("w1");
    assert(await p.locator(".co-next").isVisible());
    await act("play-guide");assert.equal(await dialog.locator(".co-step").count(),5);
    await act("dismiss");
    assert.deepEqual(region(await frame(),"w3").units,[],"An unseen army was sent to the canvas");
    console.log("Draft drag, cancellation, touch deployment and hidden opponents passed.");
  }
  async function realmOrders(){
    const before=await state();
    assert.equal(before.ap,8);
    // Thornhold is not adjacent. The second gesture is cancelled by the device.
    await drag("w1","p0u1","w3");
    assert(!await dialog.isVisible());assert.deepEqual(await state(),before);
    await drag("w1","p0u1","w2","cancel");
    assert(!await dialog.isVisible());assert.deepEqual(await state(),before);
    await drag("w1","p0u1","w2");
    await plan("move",2);await act("dismiss");
    assert.deepEqual(await state(),before);
    await p.setViewportSize({width:820,height:1080});
    await drag("w1","p0u1","w2","touch");await plan("move",2);await submit();
    const marched=await state();
    assert.equal(marched.ap,6);assert.equal(group(marched,"p0f0").world,"w2");
    assert.equal(unit(marched,"p0u0").world,"w2");
    // Tap the garrison, choose map targeting, then tap the destination.
    await p.setViewportSize({width:390,height:844});
    await world("w2");await act("fit");
    const pick=marker(await frame(),"w2","p0u0");
    await canvas.tap({position:{x:pick.x,y:pick.y}});
    if(pick.stack)await dialog.locator("[data-cp=inspect][data-v=p0u0]").click();
    await act("aim-piece");
    await act("in");await act("fit");await p.waitForSelector("[data-cp=cancel-aim]");
    const destination=region(await frame(),"w1");
    await canvas.tap({position:{x:destination.x,y:destination.y}});
    await plan("embark-move",3);await submit();
    const joined=await state();
    assert.equal(joined.ap,3);assert.equal(group(joined,"p0f0").world,"w1");
    assert.equal(unit(joined,"p0u0").fleet,"p0f0");assert.equal(unit(joined,"p0u0").world,null);
    console.log("Illegal drop, touch cancellation, winter march and tap-to-join movement passed.");

    await world("w1");await act("fit");
    await act("split","p0f0");await plan("split",1);await act("dismiss");
    assert.deepEqual(await state(),joined);
    await drag("w1","p0u1","w2","touch");await plan("split",3,"move");
    const selected=dialog.locator('[name="squad"]:checked');
    assert.deepEqual(await selected.evaluateAll(rows=>rows.map(x=>x.value)),["p0u1"]);
    const picked=dialog.locator('[name=squad][value=p0u1]');
    await picked.uncheck();
    assert(await dialog.locator("[type=submit]").isDisabled(),"Empty split was allowed");
    await picked.check();
    await dialog.locator("[name=warbandName]").fill(childName);
    await fit();await submit();
    const split=await state(),child=split.fleets.find(f=>f.name===childName);
    assert(child);assert.equal(split.ap,0);assert.equal(child.world,"w2");
    assert.equal(group(split,"p0f0").world,"w1");
    for(const f of [group(split,"p0f0"),child])assert.deepEqual([f.hull,f.max],[2,2]);
    assert.deepEqual(split.units.filter(u=>u.fleet===child.id).map(u=>u.id),["p0u1"]);
    await p.reload();await p.waitForSelector("#cp-dialog[open] [data-cp=handoff]",{timeout:65000});
    await watch();await act("handoff");await world("w2");
    assert((await p.innerText("#cp-panel")).includes(childName));
    assert.equal((await state()).ap,0);
    await act("end");await submit();await act("handoff");
    const enemy=await frame();
    for(const id of ["w1","w2"])assert.deepEqual(region(enemy,id).units,[]);
    await world("w2");
    assert(!(await p.innerText("#cp-panel")).includes(childName));
    assert(!(await canvas.getAttribute("aria-label")).includes(childName));
    await act("end");await submit();await act("handoff");
    await world("w2");await act("fit");
    await drag("w2","p0u1","w1");await plan("move",2);await submit();
    await p.setViewportSize({width:820,height:1080});
    await world("w1");await act("fit");
    await drag("w1","p0u0","w1","mouse","p0u1");await plan("transfer",1);
    assert.equal(await dialog.locator("[name=target]").inputValue(),child.id);
    await submit();
    assert.equal(unit(await state(),"p0u0").fleet,child.id);
    await world("w1");await act("merge",child.id);await plan("merge",1);await submit();
    const merged=await state();
    assert.equal(merged.ap,4);assert(!group(merged,child.id));
    assert.equal(unit(merged,"p0u0").fleet,"p0f0");
    assert.equal(unit(merged,"p0u1").fleet,"p0f0");
    assert.deepEqual([group(merged,"p0f0").hull,group(merged,"p0f0").max],[4,4]);
    console.log("Split march, cohesion, saved detachment, handoff secrecy, transfer and merge passed.");
  }
  async function newWarband(){
    await act("library");await act("home");await act("new");await act("setup-step",3);
    await set("commander","p0");await act("fit");
    await drag("w1","p0u1","w2");await plan("place-split",0,"place-unit");
    await dialog.locator("[name=warbandName]").fill("Oak Guard");await submit();
    const d=await draft(),f=group(d,unit(d,"p0u1").fleet);
    assert.equal(f.name,"Oak Guard");assert.equal(f.world,"w2");
    await act("fit");await drag("w1","p0u2","w2","mouse","p0u1");
    await plan("place-with");await submit();await act("start");
    assert.equal(unit(await state(),"p0u2").fleet,f.id);
    console.log("Created a starting warband and attached a second regiment by dropping on its token.");
  }
  try{
    await p.goto(base+"?campaign="+game,{waitUntil:"commit"});
    await p.waitForSelector("#cp-home [data-cp=new]",{timeout:95000});
    await watch();await act("new");
    if(game==="tow"){await deploy();await realmOrders();await newWarband();}
    else{
      await act("start");await world("w1");
      const before=await state();
      await drag("w1","p0u0","w2");await plan("move",1);
      assert.equal(await dialog.locator('[name=mapMode][value="split"]').count(),0);
      await submit();
      const moved=await state();
      assert.equal(moved.ap,before.ap-1);
      assert.equal(group(moved,"p0f0").world,"w2");
      assert.equal(unit(moved,"p0u0").fleet,"p0f0");
      console.log(game+" fleet drag and 1 AP movement passed.");
    }
    await fit();
  }finally{await p.close();}
}
async function main(){
  const browser=await chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  try{for(const game of ["tow","hh","fifth"])await run(browser,game);}
  finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
