"use strict";
// Opt-in deployment test. Four independent profiles compare their maps.
// In the Guard scenario the last profile watches the host cover an open seat.
const {chromium}=require("playwright"),assert=require("node:assert/strict");
const entry=process.env.PAGES_URL?new URL("campaign.html",process.env.PAGES_URL).href:require("node:url").pathToFileURL(require("node:path").resolve("index.html")).href;
const endpoint="https://armies-of-heresy-rooms.elegantstoat64.chatgpt.site/v1";
async function run(game,players=4){
  const b=await chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  let p,create,closed=false;
  const act=(x,a)=>x.locator('[data-cp="'+a+'"]:visible').first().click();
  try{
    const group=await Promise.all([1260,390,320,740].map(width=>b.newPage({viewport:{width,height:810},isMobile:width<780,hasTouch:width<780})));
    p=group[0];
    const errors=[];
    group.forEach((x,i)=>x.on("pageerror",e=>errors.push([i,e.message])));
    p.on("request",r=>{if(r.url()===endpoint&&r.postData()){const {op,device,room}=JSON.parse(r.postData());if(op==="create")create={device,room};}});
    await p.goto(entry+"?campaign="+game);
    await act(p,"new");await p.fill('[name=pointsLimit]',"2500");await p.click('[data-cp=page][data-v="2"]');
    await act(p,'add-player');await act(p,'add-player');
    const loc=["w4","w5","w2","w3"];
    if(players===3){
      await p.selectOption("[name=base-p3f0]",loc[3]);
      await p.click('[data-cp=page][data-v="3"]');
      await p.selectOption("[name=all]",loc[3]);
    }
    await act(p,'share-room');
    // The invite also supports direct scenarios without a Forces tab.
    await p.locator(".cp-room-zone summary").first().click();
    await p.uncheck('[name=area-0][value=w5]');
    const submit=()=>p.click("#cp-dialog [type=submit]");
    await submit();await p.waitForSelector("#cp-invite");
    const link=new URL(await p.inputValue("#cp-invite"));
    await act(p,"dismiss");
    await Promise.all(group.slice(1).map(async (x,i)=>{
        await x.goto(entry+link.search+link.hash);
        if(i+1===players)return;
        await x.click('[data-cp=claim][data-v="'+(i+1)+'"]');
        await x.waitForSelector(".cl-mine");
    }));
    const all=fn=>Promise.all(group.map(fn));
    const seated=fn=>Promise.all(group.slice(0,players).map(fn));
    const map=x=>x.evaluate(()=>{
      const prefix="armies-of-heresy.campaign.v1.";
      return JSON.parse(localStorage[prefix+sessionStorage[prefix+"open.id"]]).state;
    });
    await all(x=>x.waitForFunction(n=>document.querySelectorAll('.cp-lobby-seat[data-taken=true]').length===n,players));
    await all(async(x,i)=>assert.equal(await x.locator('.cp-lobby-seat[data-hidden="true"]').count(),i<players?3:4));
    await seated(x=>act(x,"deploy-army"));
    assert.equal(await p.locator('[name=place-fleet] option[value=w5]').count(),0);
    const runStep=async fn=>{await seated(fn);await seated(x=>x.waitForSelector("[name=place-fleet]:enabled"));};
    await runStep((x,i)=>x.selectOption("[name=place-fleet]",loc[i]));
    await runStep((x,i)=>x.selectOption("[name=place-active]","world/"+loc[i]));
    await seated(async(x,i)=>{
      const s=await map(x);
      const mine=s.players[i].id;
      assert(s.units.some(u=>u.player===mine&&u.world===loc[i]));
      assert(s.units.every(u=>u.player===mine||!u.world&&u.fleet));
      assert.equal(await x.locator(".cl-manifest").count(),0);
    });
    await seated(x=>act(x,"ready"));
    if(players===3){
      await p.waitForSelector("[data-cp=reveal-room]:enabled");
      const observer=group[3];
      await observer.waitForSelector('[data-cp=claim][data-v="3"]');
      assert.equal(await p.locator("[data-cp=launch-room]:enabled").count(),0);
      assert.equal(await observer.locator("[data-cp=reveal-room]").count(),0);
      assert((await map(observer)).units.every(u=>!u.world&&u.fleet));
      await act(p,"reveal-room");await submit();
    }
    await p.waitForSelector("[data-cp=launch-room]:enabled");
    await all(async x=>{
      await x.waitForSelector('.cp-lobby[data-revealed="true"]');
      assert.equal(await x.locator(".cl-manifest").count(),4);
      assert.equal(await x.locator("[data-cp=unready],[data-cp=release],[data-cp=deploy-army],[data-cp=claim]").count(),0);
      const s=await map(x);
      for(const [i,a] of s.players.entries())assert(s.units.filter(u=>u.player===a.id).every(u=>u.world===loc[i]));
    });
    await act(p,"launch-room");await submit();
    await all(async x=>{
        await x.waitForSelector("#cp-tabs button");
        const state=await map(x);
        assert.equal(state.pointsLimit,2500);
        assert.equal(state.players.length,4);
        assert.equal(state.players[0].deployWorlds.includes("w5"),false);
        for(const [i,a] of state.players.entries()){
            assert(state.fleets.filter(f=>f.player===a.id).every(f=>f.world===loc[i]));
            assert(state.units.filter(u=>u.player===a.id).every(u=>u.world===loc[i]));
        }
    });
    assert.deepEqual(errors,[]);
    await act(p,"share-room");await act(p,"close-room");await submit();
    await p.waitForSelector("#cp-dialog[open] h2:text-is('Live play ended')");closed=true;
    console.log(game,players,"commanders, simultaneous deployments, private maps,",players===3?"host covering open seat,":"automatic reveal,","four consistent maps and closure passed.");
  }finally{
    if(create&&!closed)await p.evaluate(({endpoint,room,device})=>fetch(endpoint,{method:"POST",body:JSON.stringify({room,device,op:"close"})}),{endpoint,room:create.room,device:create.device}).catch(()=>{});
    await b.close();
  }
}
(async()=>{await run("fifth",3);for(const game of ["hh","tow"])await run(game)})().catch(e=>{console.error(String(e.stack||e).replace(/[a-f0-9]{64}/gi,"[redacted]"));process.exitCode=1;});
