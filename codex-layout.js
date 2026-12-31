"use strict";

// Physical sheets are measured with the actual print fonts. The preview is
// the same DOM scaled down, so an internal page reference works on paper too.
const CodexLayout=(()=>{
  const node=(tag,cls,html="")=>{
    const e=document.createElement(tag);e.className=cls;e.innerHTML=html;return e;
  };
  const numeral=n=>String(n).padStart(2,"0");
  const title=u=>u.alias?.trim()||u.label;
  const unique=list=>[...new Set(list.filter(Boolean))];
  const plain=value=>String(value??"").replace(/\[\[([^\]]+)\]\]/g,"$1").replaceAll("**","").trim();
  const prose=value=>esc(String(value||"").replace(/\[\[([^\]]+)\]\]/g,"$1")).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>");
  function link(target,label){
    const at=label.lastIndexOf(" ")+1;
    return `<a href="#${target}">${esc(label.slice(0,at))}<span class="cd-tail">${esc(label.slice(at))}<sup data-folio="${target}">00</sup></span></a>`;
  }
  const sheetKinds={fifth:"Warhammer 40,000 · 5th edition",hh:"The Horus Heresy · 2nd edition",tow:"Warhammer · The Old World"};
  const headings={fifth:"Order of battle",hh:"Order of battle",tow:"Muster roll"};
  function table(headers,rows,cls){
    const head=headers.length?`<thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join("")}</tr></thead>`:"";
    return `<table class="${cls}">${head}<tbody>${rows.map(row=>`<tr>${row.map((v,i)=>i?`<td>${v}</td>`:`<th scope="row">${v}</th>`).join("")}</tr>`).join("")}</tbody></table>`;
  }
  function profileTables(rows,weapon,annotate){
    const groups=new Map();
    for(const p of rows){
      const keys=Object.keys(p.stats),key=JSON.stringify(keys);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push([weapon?annotate(plain(p.name),"Weapon"):esc(plain(p.name)),fmt(p.count||1),...keys.map(k=>{
        const value=plain(p.stats[k])||"–";
        if(!weapon||!["Type","Range"].includes(k))return esc(value);
        return value.split(/(,\s*)/).map(part=>annotate(part,"Rule")).join("");
      })]);
    }
    return [...groups].map(([k,list])=>table([weapon?"Weapon":"Profile","Qty",...JSON.parse(k)],list,weapon?"cd-guns":"cd-stats")).join("");
  }
  function image(u,game){
    const tile=portrait(u.report.root,u.fid);
    const sheet=game==="fifth"?"fifth-portraits":"portraits";
    return `<div class="cd-icon"><img alt="" src="assets/${sheet}.png" style="left:-${(tile%4)*100}%;top:-${Math.floor(tile/4)*100}%"></div>`;
  }
  function prepare(data){
    const {units,registry,prefs}=data;
    const labels=new Map(),names=new Map(),direct=new Set();
    for(const u of units){
      const ids=registry.primaryByUnit?.get(u.id)||registry.byUnit.get(u.id)||[];
      ids.forEach(id=>direct.add(id));
      labels.set(u.id,new Set(ids));
    }
    const entries=registry.entries.filter(e=>prefs.expanded||direct.has(e.id));
    for(const entry of entries)names.set(entry.name,(names.get(entry.name)||0)+1);
    const lookup=new Map(entries.map((entry,i)=>[entry.id,{...entry,anchor:"cd-r"+i,
      label:entry.name+(names.get(entry.name)>1&&entry.source?" ("+entry.source+")":"")}]));
    return {lookup,labels};
  }

  function compose(root,data){
    const {prefs,units,game,army,total}=data;
    const {lookup,labels}=prepare(data);
    root.replaceChildren();
    root.className=[prefs.size,game,prefs.ink?"ink":"",prefs.illustrated&&!prefs.ink?"illustrated":""].join(" ");
    const art=prefs.illustrated&&!prefs.ink;
    const factions=unique(units.map(u=>u.faction));
    let area,slot,section,columns=1,sheetNo=0,overflow=false;
    function sheet(name,count=1){
      section=name;columns=count;
      const leaf=node("section","cd-page");
      leaf.dataset.section=name;
      const header=`<div class="cd-running"><a href="#cd-start">${esc(sheetKinds[game])}</a><b>${esc(name)}</b></div>`;
      const footer=`<div class="cd-folio"><a href="#cd-start">${esc(data.title)}</a><i></i><b>${numeral(++sheetNo)} <span>/ <span class="cd-total"></span></span></b></div>`;
      leaf.innerHTML=header+`<div class="cd-area" style="--columns:${count}">`+'<div class="cd-slot"></div>'.repeat(count)+"</div>"+footer;
      root.append(leaf);
      area=leaf.querySelector(".cd-area");slot=area.firstElementChild;
      if(sheetNo===1)leaf.id="cd-start";
      return leaf;
    }
    function next(){
      if(slot.nextElementSibling)slot=slot.nextElementSibling;
      else sheet(section,columns);
    }
    function fits(){return slot.scrollHeight<=slot.clientHeight+1;}
    function warn(){
      overflow=true;slot.closest(".cd-page").classList.add("cd-overflow");
    }
    // Preserve complete table rows, repeating the column headings. For a
    // long paragraph split at a word boundary and carry the text forward.
    function split(piece){
      if(piece.tagName==="TABLE"){
        const rows=piece.tBodies[0].rows;
        const rest=piece.cloneNode(true);
        while(rows.length>1&&!fits())rows[rows.length-1].remove();
        if(!fits()){
          piece.replaceChildren(...rest.childNodes);
          return null;
        }
        const tail=rest.tBodies[0];
        for(let i=0;i<rows.length;i++)tail.deleteRow(0);
        return rest;
      }
      if(piece.tagName!=="P")return null;
      if(piece.classList.contains("cd-list")&&piece.children.length>2){
        const rest=piece.cloneNode(false);
        while(piece.children.length>2&&!fits()){
          rest.prepend(piece.lastChild);
          rest.prepend(piece.lastChild);
        }
        if(!fits()){piece.append(...rest.childNodes);return null;}
        rest.firstChild.replaceWith(piece.firstChild.cloneNode(true)," ");
        return rest;
      }
      const text=piece.textContent;
      let lo=0,hi=text.length;
      while(lo<hi){
        const mid=Math.ceil((lo+hi)/2);
        piece.textContent=text.slice(0,mid);
        if(fits())lo=mid;else hi=mid-1;
      }
      const end=text.slice(0,lo).search(/\s+\S*$/);
      const cut=end>lo*.55?end:lo;
      if(cut<25){piece.textContent=text;return null;}
      piece.textContent=text.slice(0,cut);
      const rest=piece.cloneNode(false);rest.textContent=text.slice(cut).trimStart();
      return rest;
    }
    function place(cls,id,heading,content){
      const card=node("section",cls,heading(false)+content);
      card.id=id;
      slot.append(card);
      if(fits())return;
      // A normal card that fits on a fresh sheet should never be cut in two.
      if(slot.childElementCount>1 && (card.offsetHeight<=slot.clientHeight || slot.clientHeight-card.offsetTop<130)){
        card.remove();next();slot.append(card);
        if(fits())return;
      }
      const pieces=Array.from(card.children).slice(1);
      card.replaceChildren();
      let part=card;
      part.innerHTML=heading(false);
      while(pieces.length){
        const piece=pieces.shift();
        part.append(piece);
        if(fits())continue;
        const tail=split(piece);
        if(tail)pieces.unshift(tail);
        else if(part.childElementCount>2){
          piece.remove();pieces.unshift(piece);
        }else if(slot.childElementCount>1){
          part.remove();next();slot.append(part);
          if(!fits())pieces.unshift(split(piece));
          if(pieces[0]===null){pieces.shift();warn();}
          continue;
        }else{warn();continue;}
        next();
        part=node("section",cls+" cd-continued",heading(true));
        slot.append(part);
      }
    }
    // The register doubles as the title page and a linked table of contents.
    sheet(headings[game]);
    const intro=node("div","cd-intro",`
      ${art?`<div class="cd-panorama"><img alt="" src="assets/${game==="fifth"?"imperium":"battles"}.png"></div>`:""}
      <div class="cd-heraldry"><span></span>${esc(army.side)}<span></span></div>
      <h1>${esc(data.title)}</h1><div class="cd-factions">${esc(factions.join("  •  "))}</div>
      ${prefs.commander.trim()?`<p class="cd-leader">Commanded by ${esc(prefs.commander.trim())}</p>`:""}
      ${prefs.motto.trim()?`<p class="cd-motto">“${esc(prefs.motto.trim())}”</p>`:""}
      ${prefs.notes.trim()?`<p class="cd-opening">${esc(prefs.notes.trim())}</p>`:""}
      <div class="cd-totals"><span><strong>${fmt(total)}</strong> / ${fmt(army.limit)} pts</span><span><strong>${units.length}</strong> ${units.length===1?"entry":"entries"}</span><span><strong>${factions.length}</strong> ${factions.length===1?"force":"forces"}</span></div>`);
    slot.append(intro);
    if(!fits())warn();
    const appendix=prefs.rules&&lookup.size;
    function register(continued){
      const links=[appendix?link("cd-r0","Rules & equipment"):"",prefs.record?link("cd-record","Battle record"):""];
      return node("div","cd-register",`<div class="cd-contents"><h2>${esc(section)}${continued?" · continued":""}</h2>${links.join("")}</div>
        <div class="cd-index cd-index-head"><span>No.</span><span>Unit</span><span>Role</span><span>Pts</span><span>Page</span></div>`);
    }
    let listing=register(false);
    slot.append(listing);
    function addLine(row,remaining){
      listing.append(row);
      if(fits())return;
      // Try narrower row spacing before sending a short tail to another page.
      if(remaining<=2){
        listing.classList.add("cd-compact");
        if(fits())return;
      }
      row.remove();
      if(listing.children.length===2)listing.remove();
      next();listing=register(true);slot.append(listing);listing.append(row);
      if(!fits())warn();
    }
    units.forEach((u,i)=>{
      const row=node("a","cd-index",`<span>${numeral(i+1)}</span>
        <strong>${esc(title(u))}${factions.length>1?`<small>${esc(u.faction)}</small>`:""}</strong>
        <span>${esc(u.role)}</span><b>${fmt(u.cost)}</b><b data-folio="cd-u${i}">00</b>`);
      row.href="#cd-u"+i;addLine(row,units.length-i);
    });
    sheet("Unit profiles");
    units.forEach((u,i)=>{
      if(prefs.single&&i)sheet("Unit profiles");
      const name=title(u);
      const context=unique([u.faction,u.role,u.group,u.report.root.name]).filter(t=>t!==name);
      const head=continued=>`<div class="cd-unit-title">
        ${art&&!continued?image(u,game):""}<div><small>${numeral(i+1)} · ${esc(context.join("  /  "))}</small>
        <h2>${esc(name)}${continued?" · continued":""}</h2></div>
        <b>${fmt(u.cost)} <small>pts</small></b></div>`;
      const list=[...labels.get(u.id)].map(k=>lookup.get(k)).filter(Boolean);
      const ref=e=>prefs.rules?link(e.anchor,e.label):esc(e.label);
      const kit=new Map(list.map(e=>[References.key(e.name),e]));
      const linked=(data.registry.byUnit.get(u.id)||[]).map(id=>lookup.get(id)).filter(Boolean);
      const keyword=s=>References.key(s.replace(/-/g," "));
      const annotation=new Map(linked.map(e=>[e.kind+keyword(e.name),e]));
      const printed=new Set();
      function annotate(text,kind){
        const item=annotation.get(kind+keyword(text))||annotation.get(kind+keyword(text.replace(/ \d+$/,"")));
        if(!item)return esc(text);
        printed.add(item.id);
        return prefs.rules?link(item.anchor,text):esc(text);
      }
      const tables=profileTables(u.stats,false)+profileTables(u.weapons,true,annotate);
      const gear=u.gear.filter(t=>!t.startsWith("Available spells — ")||!list.some(e=>e.kind==="Spell")).map(text=>{
        const name=text.replace(/^\d+\s*×\s*/,"");
        const item=kit.get(References.key(name))||kit.get(References.key(name.replace(/ \([^)]+\)$/,"")));
        if(!item)return esc(text);
        printed.add(item.id);
        return prefs.rules?link(item.anchor,text):esc(text);
      });
      for(const x of u.extras)gear.push(esc(x.qty+"× "+x.name+" ("+fmt(x.qty*x.cost)+" pts)"));
      const sections=new Map();
      for(const e of list){
        if(printed.has(e.id))continue;
        const group=e.kind==="Order"?"Command":e.kind==="Spell"?"Available spells":e.kind==="Transport"?"Transport":"Rules & abilities";
        if(!sections.has(group))sections.set(group,[]);
        sections.get(group).push(ref(e));
      }
      const line=(key,values)=>values.length?`<p class="cd-list"><b>${key}</b> ${values.map(v=>`<span>${v}</span>`).join(" · ")}</p>`:"";
      let body=tables+line("Equipment",gear);
      for(const [key,values] of sections)body+=line(key,values);
      if(u.comment?.trim())body+=`<p class="cd-inscription">${esc(u.comment.trim())}</p>`;
      if(!body)body='<p>No choices selected.</p>';
      place("cd-card","cd-u"+i,head,body);
    });
    if(appendix){
      sheet("Rules & equipment",2);
      for(const e of lookup.values()){
        const head=continued=>`<h3>${esc(e.name)}${continued?" · continued":""}</h3>`;
        const content=References.blocks(e.text||"").map(part=>{
          if(part.text!==undefined)return part.text.split(/\n{2,}/).map(s=>s.trim()).filter(Boolean).map(s=>`<p>${prose(s)}</p>`).join("");
          return table(part.head.map(plain),part.rows.map(r=>r.map(prose)),"cd-rule-table");
        }).join("");
        const meta=unique([e.kind,e.summary?"Play summary":"",e.source]).join(" · ");
        place("cd-def"+(e.missing?" cd-unavailable":""),e.anchor,head,
          content+`<small${e.missing?' class="cd-missing"':""}>${esc(meta)}</small>`);
      }
    }
    if(prefs.record){
      const leaf=sheet("Battle record");leaf.id="cd-record";
      slot.innerHTML=`<div class="cd-log"><h2>${esc(data.title)}</h2>
        <div class="cd-blanks"><span>Opponent</span><span>Date</span><span>Mission</span><span>First turn</span></div>
        ${table(["Round","Our VP","Their VP","Objectives, casualties and events"],Array.from({length:8},(_,i)=>[i+1,"","",""]),"cd-score")}
        <h3>After the battle</h3><div class="cd-lines">${"<i></i>".repeat(5)}</div></div>`;
      if(!fits())warn();
    }
    const targets=new Map();
    Array.from(root.children).forEach((p,i)=>{
      p.querySelector(".cd-total").textContent=numeral(sheetNo);
      for(const el of p.querySelectorAll("[id]"))targets.set(el.id,i+1);
      if(p.id)targets.set(p.id,i+1);
    });
    for(const ref of root.querySelectorAll("[data-folio]"))ref.textContent=numeral(targets.get(ref.dataset.folio));
    for(const column of root.querySelectorAll(".cd-slot")){
      if(column.scrollHeight>column.clientHeight+1||column.scrollWidth>column.clientWidth+1){
        slot=column;warn();
      }
    }
    return {overflow};
  }
  return {compose};
})();
