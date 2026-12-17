"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {join}=require("node:path");
const root=join(__dirname,"..","dist","site");
const A=require(join(root,"engine.js"));
global.window={catalogues:{}};

test("Pages contains only the app and three public graphs",()=>{
  const all=fs.readdirSync(root,{recursive:true}).map(p=>p.replaceAll("\\","/"));
  assert.deepEqual(all.filter(p=>p.startsWith("data/")).sort(),["data/fifth.js","data/hh.js","data/tow.js"]);
  assert(!all.some(p=>/books|\.pdf|\.jpg|\.py$|\.army\.json|\.cache|\.zip$/i.test(p)));
  const worker=fs.readFileSync(join(root,"sw.js"),"utf8");
  assert(!worker.includes("__VERSION__")&&!worker.includes("__FILES__"));
  for(const p of all)if(p!=="sw.js"&&fs.statSync(join(root,p)).isFile())assert(worker.includes('"'+p+'"'),p);
});

for(const [game,lists] of [["hh",29],["fifth",22],["tow",47]]){
  test(game+" has public starting selections and verified reference pointers",()=>{
    require(join(root,"data",game+".js"));
    const db=window.catalogues[game];
    assert.equal(db.factions.length,lists);
    assert(!db.books&&!db.sections);
    assert(!Object.values(db.nodes).some(n=>n.pages));
    assert(!Object.values(db.rules).some(r=>r.text));
    let count=0;
    for(const file of db.references){
      assert.equal(new URL(file.url).origin,"https://raw.githubusercontent.com");
      assert(file.url.includes("/"+db.revision+"/"));
      assert.match(file.sha,/^[a-f0-9]{64}$/);
      assert.match(file.key,/^[a-f0-9]{64}$/);
      for(const [start,size,targets] of file.spans){
        assert(start>=0&&size>0);
        for(const [id,name] of targets){
          if(name===undefined){assert(db.rules[id]);count++;}
          else assert.equal(db.profiles[id].stats[name],null);
        }
      }
    }
    assert(count>1000);
    for(const faction of db.factions)for(const id of faction.units){
      const r=A.evaluate(db,{id});
      if(r.root.role==="Army Options")continue;
      assert(r.cost>0&&Number.isFinite(r.cost),r.root.name);
      assert.deepEqual(r.warnings,[],r.root.name);
    }
  });
}
