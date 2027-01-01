"use strict";
// Opt-in deployment test. Four independent profiles each command a starter
// army and place it on a different planet, then compare all four maps.
const {chromium}=require("playwright"),assert=require("node:assert/strict");
const entry=process.env.PAGES_URL?new URL("campaign.html",process.env.PAGES_URL).href:require("node:url").pathToFileURL(require("node:path").resolve("index.html")).href;
const endpoint="https://armies-of-heresy-rooms.elegantstoat64.chatgpt.site/v1";
async function run(game){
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
    await act(p,'add-player');await act(p,'add-player');await act(p,'share-room');
    const submit=()=>p.click("#cp-dialog [type=submit]");
    await submit();await p.waitForSelector("#cp-invite");
    const link=new URL(await p.inputValue("#cp-invite"));
    await act(p,"dismiss");
    await Promise.all(group.slice(1).map(async (x,i)=>{
        await x.goto(entry+link.search+link.hash);
        await x.click('[data-cp=claim][data-v="'+(i+1)+'"]');
        await x.waitForSelector(".cl-mine");
    }));
    const all=fn=>Promise.all(group.map(fn));
    await all(x=>x.waitForFunction(()=>document.querySelectorAll('.cp-lobby-seat[data-taken=true]').length===4));
    await all(x=>act(x,"deploy-army"));
    const loc=["w4","w5","w2","w3"];
    const runStep=async fn=>{await all(fn);await all(x=>x.waitForSelector("[name=place-fleet]:enabled"));};
    await runStep((x,i)=>x.selectOption("[name=place-fleet]",loc[i]));
    await runStep((x,i)=>x.selectOption("[name=place-active]","world/"+loc[i]));
    await all(x=>act(x,"ready"));
    await p.waitForSelector("[data-cp=launch-room]:enabled");
    await act(p,"launch-room");await submit();
    await all(async x=>{
        await x.waitForSelector("#cp-tabs button");
        const state=await x.evaluate(()=>{
        const prefix="armies-of-heresy.campaign.v1.";
        return JSON.parse(localStorage[prefix+sessionStorage[prefix+"open.id"]]).state;
      });
        assert.equal(state.pointsLimit,2500);
      assert.equal(state.players.length,4);
        for(const [i,a] of state.players.entries()){
            assert(state.fleets.filter(f=>f.player===a.id).every(f=>f.world===loc[i]));
            assert(state.units.filter(u=>u.player===a.id).every(u=>u.world===loc[i]));
        }
    });
    assert.deepEqual(errors,[]);
    await act(p,"share-room");await act(p,"close-room");await submit();
    await p.waitForSelector("#cp-dialog[open] h2:text-is('Live play ended')");closed=true;
    console.log(game,"4-way join, simultaneous fleet orders and group deployments, four ready, four consistent maps, closure passed.");
  }finally{
    if(create&&!closed)await p.evaluate(({endpoint,room,device})=>fetch(endpoint,{method:"POST",body:JSON.stringify({room,device,op:"close"})}),{endpoint,room:create.room,device:create.device}).catch(()=>{});
    await b.close();
  }
}
(async()=>{for(const game of ["hh","tow"])await run(game)})().catch(e=>{console.error(String(e.stack||e).replace(/[a-f0-9]{64}/gi,"[redacted]"));process.exitCode=1;});
