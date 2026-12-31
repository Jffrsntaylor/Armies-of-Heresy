"use strict";

// Build a printable appendix from the evaluated roster, never from a search
// of a player's library. Keep the IDs local to this document.
const CodexRules=(()=>{
  const R=typeof module!=="undefined"?require("./references.js"):References;
  const Orders=typeof module!=="undefined"?require("./battle-orders.js"):BattleOrders;
  const weapon=/^(Weapon|Weapons|Magic Weapons|Psychic Weapon)$/;
  const model=/^(Unit|Model|Base|Vehicle|Walker Vehicle|Super-Heavy Vehicle|Super-Heavy Walker|Fortification|Knights and Titans|Transport)$/;
  const prose=/^(Description|Text|Ability|Note|Notes|Oath|Power|Gift|Act of Faith|Test of Faith|Effect)$/;
  const transport=/^(Transport Capacity|Capacity|Access Points|Fire Points)$/;
  const useful=s=>s!=null&&!/^(?:[-–—]+|n\/a)?$/i.test(String(s).trim());
  const normal=s=>s.normalize("NFC").replace(/[’‘]/g,"'").replace(/[“”]/g,'"').replace(/\s+/g," ").trim().toLowerCase();
  const privateItem=item=>item.book||item.kind==="section"||item.kind==="page";
  const missingDefinition=(name,value)=>!useful(value)||R.stub(value)||normal(value)===normal(name);

  // Prose often mentions an enemy type, a worked example or an alternate
  // build. Keep direct grants and tests, in addition to the typed fields.
  function mechanic(value,{start,end,entry}){
    const name=entry.item.name;
    if(/(?:unit|sub)[- ]type$|\(x\+?\)$/i.test(name))return false;
    const before=value.slice(Math.max(0,start-180),start).split(/[.!?\n]/).at(-1);
    if(/\b(?:for example|such as|cannot|may not|does not|do not|already has|instead of|friendly model that has)\b/i.test(before))return false;
    const after=value.slice(end,end+75);
    return /\b(?:gains?|grants?|gives?|ha(?:s|ve)|confers?|causes?|subject to|counts? as|treated as|perform|becomes?|apply|uses?)\b[^.;!?]{0,60}$/i.test(before)
      || /\b(?:is|are)\s+$/i.test(before)
      || /^\s+(?:universal )?(?:special )?(?:rules?|tests?|formation)\b/i.test(after)
      || /^(?:Armour Penetration|Leadership Test|Morale Test|Invulnerable Save|Perils of the Warp|Pinning|Deep Strike Assault|Flanking Assault|Psychic Shooting Attack|Outflank|Night Fighting|Going to Ground|Twin-linked|Ignores Cover|Instant Death|Remains in Play)$/i.test(name);
  }

  function profileBody(p){
    const values=Object.entries(p.stats);
    if(model.test(p.type)){
      const details=values.filter(([k,v])=>transport.test(k)&&(useful(v)||v===null));
      if(!details.length)return;
      return {kind:"Transport",text:details.filter(([,v])=>useful(v)).map(([k,v])=>k+" · "+v).join("\n"),
        missing:details.some(([,v])=>v===null)};
    }
    const fields=values.filter(([k,v])=>prose.test(k)&&(useful(v)||v===null));
    // The unit's weapon table already prints its range, strength, AP and
    // type. Only an additional note warrants a separate weapon entry.
    if(weapon.test(p.type)&&!fields.length)return;
    const kind=weapon.test(p.type)?"Weapon":p.type==="Wargear Item"?"Wargear":p.type;
    const parts=[];
    if(p.type==="Spell"){
      const {Number:number,Type:type,"Casting Value":cast,Range:range}=p.stats;
      parts.push([useful(number)&&"Spell "+number,type,useful(cast)&&"Cast "+cast,
        useful(range)&&"Range "+range].filter(Boolean).join(" · "));
    }
    let missing=!fields.length;
    for(const [k,v] of fields){
      if(missingDefinition(p.name,v)){missing=true;continue;}
      parts.push(fields.length>1?k+" · "+v:v);
    }
    return {kind,text:parts.filter(Boolean).join("\n\n"),missing};
  }

  // Before a public catalogue has downloaded its prose, normal interactive
  // links deliberately skip empty destinations. Index the same rule names
  // separately for typed fields so the appendix can flag those gaps.
  const pendingCache=new WeakMap();
  function pendingIndex(db,refs){
    if(!db.references)return;
    if(!pendingCache.has(refs)){
      let pending;
      if(Object.values(db.rules).some(r=>!r.text)){
        const game=db.edition==="fifth"?"fifth":db.rules["guide-reserve reactions"]?"hh":"tow";
        const rules=Object.fromEntries(Object.entries(db.rules).map(([id,r])=>[id,{...r,text:r.text||"Unavailable."}]));
        pending=R.create({rules,profiles:{}},game);
      }
      pendingCache.set(refs,pending);
    }
    return pendingCache.get(refs);
  }

  function build(db,units,refs){
    const entries=[],byUnit=new Map(),primaryByUnit=new Map(),seen=new Map(),linked=new Map(),items=new Map();
    const pending=pendingIndex(db,refs);
    function links(item,value,field,force){
      if(!useful(value))return [];
      const key=JSON.stringify([item.name,item.source,force,field,value]);
      if(!linked.has(key)){
        const ctx={owner:item,field,force};
        // One hop only. Never traverse the prose of a linked keyword.
        const matches=refs.links(value,ctx).filter(m=>field||mechanic(value,m)).map(m=>m.entry);
        if(pending&&field){
          for(const {entry} of pending.links(value,ctx)){
            const original=db.rules[entry.id];
            if(original&&!original.text)matches.push({...entry,item:original});
          }
        }
        linked.set(key,matches);
      }
      return linked.get(key);
    }
    for(const unit of units){
      const ids=new Set(),force=unit.faction;
      const {rules,profiles}=unit.report;
      const officer=db.edition==="fifth"&&Orders.officer(unit);
      const allowed=new Set(officer?["Orders",...officer.orders]:[]);

      function add(item){
        if(!item?.name||privateItem(item)||(item.order&&!allowed.has(item.name)))return;
        const body=item.stats?profileBody(item):{
          kind:item.order?"Order":"Rule",text:item.text,missing:missingDefinition(item.name,item.text)
        };
        if(!body)return;
        const source=item.source||force||"Catalogue";
        let text=(body.text||"").trim();
        if(body.missing){
          if(!item.stats)text="";
          const awaitingText=db.references&&(item.stats?Object.values(item.stats).includes(null):!item.text);
          const message=awaitingText?"Definition unavailable offline. Reconnect and rebuild this codex.":"Definition unavailable in this catalogue.";
          text=text?text+"\n\n"+message:message;
        }
        if(item.origin)text=text.replace(/\s+\((?:see )?(?:C:\s*\w+,?\s*p(?:g)?\.?\s*\d+|p\d+\s+C:\w+)\)\.?$/i,".");
        // Keep distinct wordings and numeric modifiers even when names
        // coincide. Typographic apostrophes and whitespace are immaterial.
        const key=JSON.stringify([normal(item.name),normal(text),body.missing?source:""]);
        if(!seen.has(key)){
          const id="rule-"+(entries.length+1);
          seen.set(key,id);
          items.set(id,item);
          entries.push({id,name:item.name,kind:body.kind,source,text,
            ...(item.summary?{summary:true}:{}),...(body.missing?{missing:true}:{})});
        }
        ids.add(seen.get(key));
      }
      function keyword(entry){
        if(entry.kind==="rule"&&!entry.item.order)add(entry.item);
      }
      function direct(item){
        if(privateItem(item))return;
        const fields=item.stats||{Text:item.text};
        for(const [field,value] of Object.entries(fields)){
          const typed=/^(Type|Special Rules?|Unit Type|Troop Type)$/.test(field)||
            (field==="Range"&&/template|melee/i.test(value));
          if(!typed&&!prose.test(field))continue;
          // Old World reverse links list units that share this rule.
          const body=!typed&&value?value.split(/\bRelated:\s*/)[0]:value;
          for(const entry of links(item,body,typed?field:"",force)){
            if(entry.kind==="section")continue;
            // Officer menus and handbooks include examples of kit and
            // named characters that need not be fielded by this force.
            if(item.name==="Orders"&&entry.item.source==="Imperial Guard")continue;
            if(entry.kind==="profile"&&entry.item.type==="Melee Weapons")add(entry.item);
            else keyword(entry);
          }
        }
        // The interactive Guard back-links also lead to alternate loadouts,
        // characters and orders. Use only the direct mechanical exceptions.
        if(db.edition!=="fifth"||["Large Blast","Get Back in the Fight!","Never Give Up, Never Surrender!"].includes(item.name))
          refs.related(item,force).forEach(keyword);
      }
      const active=[...rules,...profiles.filter(p=>p.count!==0)];
      for(const name of allowed){
        const order=refs.resolve(name,{force})?.item;
        if(order?.order)active.push(order);
      }
      for(const item of active){
        // The Heresy catalogue lists Scoria's abilities in separate rules
        // and leaves the character's own rule empty.
        if(!item.text&&item.name==="Archmagos Anacharis Scoria"){
          const parts=refs.related(item,force).filter(e=>e.kind==="rule");
          if(parts.length===3){
            add({...item,summary:true,text:"Related rules\n"+parts.map(e=>"• "+e.item.name).join("\n")});
            parts.forEach(keyword);
            continue;
          }
        }
        add(item);
      }
      if(db.edition==="fifth"&&profiles.some(p=>/^(?:Heavy|Veteran) Weapons Team$/.test(p.name)&&p.source==="Imperial Guard"))
        add(refs.resolve("Heavy Weapons Teams",{force})?.item);
      primaryByUnit.set(unit.id,[...ids]);
      for(const item of active)direct(item);
      byUnit.set(unit.id,[...ids]);
    }
    entries.sort((a,b)=>a.name.localeCompare(b.name,"en")||a.source.localeCompare(b.source,"en"));
    return {entries,byUnit,primaryByUnit,items};
  }
  return {build};
})();
if(typeof module!=="undefined")module.exports=CodexRules;
