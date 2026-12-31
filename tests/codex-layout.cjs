"use strict";
// Stress the actual browser layout with one of every unit in each army.
// These are intentionally over-budget rosters for typesetting checks.
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const {resolve}=require("node:path");
const {chromium}=require("playwright");
async function run(){
  const browser=await chromium.launch({channel:process.env.CHANNEL||"chrome",headless:true});
  try{
    const page=await browser.newPage();
    await page.goto(pathToFileURL(resolve("index.html")).href);
    await page.waitForSelector(".card");
    const issues=[];
    for(const key of ["fifth","hh","tow"]){
      const count=await page.evaluate(async key=>{
        await switchGame(key);
        Codex.open();
        await document.fonts.ready;
        return db.factions.length;
      },key);
      await page.waitForSelector(".cd-page");
      let total=0,sheets=0;
      for(let i=0;i<count;i++){
        const result=await page.evaluate(i=>{
          const f=db.factions[i];
          const roster={name:f.name,game,side:f.side,forces:[f.id],limit:99999,units:f.units.map(id=>unit(f.id,id))};
          const data=CodexData.build(db,roster);
          const registry=CodexRules.build(db,data.units,refs);
          const root=document.getElementById("cd-pages");
          const issues=[];
          let sheets=0;
          for(const size of ["letter","a4"]){
            const prefs=Codex.preferences({size,record:true});
            const result=CodexLayout.compose(root,{...data,army:roster,title:roster.name,prefs,game,registry});
            sheets+=root.children.length;
            if(result.overflow)for(const s of root.querySelectorAll(".cd-overflow .cd-slot")){
              if(s.scrollHeight>s.clientHeight+1||s.scrollWidth>s.clientWidth+1)issues.push([f.name,size,
                s.scrollHeight-s.clientHeight,s.scrollWidth-s.clientWidth,s.firstChild?.textContent.slice(0,40),
                s.lastChild?.textContent.slice(0,40)]);
            }
            if(root.querySelectorAll(".cd-card[id]").length!==data.units.length||
              root.querySelectorAll(".cd-def[id]").length!==registry.entries.length||
              [...root.querySelectorAll("[data-folio]")].some(ref=>!(Number(ref.textContent)>0)))
              issues.push([f.name,size,"Missing card, definition or reference"]);
          }
          return {issues,count:data.units.length,sheets};
        },i);
        total+=result.count;sheets+=result.sheets;
        issues.push(...result.issues);
        if(result.issues.length)console.log(result.issues.slice(0,4));
      }
      console.log(key,count,"lists",total,"cards",sheets,"sheets");
      if(key==="fifth"){
        const stress=await page.evaluate(()=>{
          const root=document.getElementById("cd-pages");
          const data=CodexData.build(db,army);
          const u=data.units[0];
          u.alias="W".repeat(52);
          u.comment="Notes ".repeat(46);
          u.stats=Array.from({length:210},(_,i)=>({...u.stats[0],name:"Profile "+i}));
          u.extras=Array.from({length:120},(_,i)=>({qty:1,cost:0,name:"Custom item "+i+" "+"A".repeat(80)}));
          const prefs=Codex.preferences({size:"letter",notes:"Borderlands ".repeat(35),record:true});
          const registry=CodexRules.build(db,[u],refs);
          const story=Array.from({length:1600},(_,i)=>"passage"+i);
          registry.entries[0].text=story.join(" ");
          const result=CodexLayout.compose(root,{...data,units:[u],title:"W".repeat(70),prefs,game,registry,army});
          return [result.overflow,root.querySelectorAll(".cd-stats tbody tr").length,
            root.textContent.match(/Custom item /g)?.length,root.textContent.match(/passage\d+/g)?.length,
            root.querySelectorAll(".cd-continued table:not(:has(thead))").length];
        });
        assert.deepEqual(stress,[false,210,120,1600,0]);
      }
      await page.click('[data-cd="close"]');
    }
    assert.equal(issues.length,0);
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
