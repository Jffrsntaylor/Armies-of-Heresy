"use strict";

// Only user preferences and personal notes are stored in the army. Pages are
// rebuilt from the same selected entries used by the roster and battle views.
const Codex=(()=>{
  const panel=document.querySelector("#codex");
  const field=s=>panel.querySelector(s);
  const pages=field("#cd-pages"),view=field("#cd-view"),jump=field("#cd-jump");
  const active=()=>!panel.hidden;
  const limits={title:70,commander:60,motto:110,notes:420,alias:52,comment:280};
  const trim=(key,s)=>typeof s==="string"?s.slice(0,limits[key]):"";
  const pageStyle=document.createElement("style");
  const media=matchMedia("(max-width: 780px)");
  let prefs,model,registry,selected=0,page=0,zoom=false,ratio=1,timer,focusBefore,oldTitle,edited;
  function preferences(input={}){
    const clean={};
    for(const key of ["title","commander","motto","notes"])clean[key]=trim(key,input?.[key]);
    return {...clean,size:input?.size==="letter"?"letter":"a4",ink:input?.ink===true,
      illustrated:input?.illustrated!==false,rules:input?.rules!==false,expanded:input?.expanded!==false,record:input?.record===true,
      single:input?.single===true};
  }
  function inscriptions(input){
    const clean={};
    for(const [path,item] of Object.entries(input)){
      if(path!==""&&(!path.startsWith("/")||path.length>1024))continue;
      const alias=trim("alias",item?.alias),comment=trim("comment",item?.comment);
      if(alias||comment)clean[path]={alias,comment};
    }
    return clean;
  }
  function owner(u){return army.units.find(x=>x.key===u.key);}
  function note(u){return owner(u)?.inscriptions?.[u.slot]||{};}
  function input(key,label,placeholder="",text=prefs[key],rows=0){
    const attrs=`name="${key}" maxlength="${limits[key]}" placeholder="${esc(placeholder)}"`;
    return `<label>${esc(label)}${rows?`<textarea rows="${rows}" ${attrs}>${esc(text)}</textarea>`:
      `<input ${attrs} value="${esc(text)}">`}</label>`;
  }
  function unitOptions(){
    const u=model.units[selected],entry=note(u);
    field("#cd-unit-form").innerHTML=input("alias","Display name",u.label,entry.alias||"")+
      input("comment","Unit notes","Tactics, honours or history",entry.comment||"",3);
  }
  function options(){
    const check=(key,label)=>`<label class="cd-check"><input type="checkbox" name="${key}"${attr(prefs[key],"checked")}>${label}</label>`;
    field("#cd-options").innerHTML=`<h3>${icon("flag")}Army identity</h3>
      ${input("title","Codex title",army.name)}
      ${input("commander","Commander","Optional name or title")}
      ${input("motto","Motto","Your army’s battle cry")}
      ${input("notes","Introduction","Campaign, heraldry or army history",prefs.notes,3)}
      <h3>${icon("print")}Print settings</h3>
      <label>Paper size<select name="size"><option value="a4">A4</option><option value="letter"${attr(prefs.size==="letter")}>US Letter</option></select></label>
      ${check("illustrated","Cover art and portraits")}
      ${check("ink","Low ink")}
      ${check("rules","Rules and equipment appendix")}
      ${check("expanded","Include linked definitions")}
      ${check("single","Start each unit on a new page")}
      ${check("record","Blank battle record")}
      <h3>${icon("edit")}Unit inscriptions</h3>
      <label>Unit<select id="cd-unit">${model.units.map((u,i)=>`<option value="${i}">${i+1}. ${esc(u.label)}</option>`).join("")}</select></label>
      <div id="cd-unit-form"></div>
      <p>Personal text saves with this roster and travels in roster JSON. Names here apply to the codex only.</p>
      <p>Choose the same paper size in the print dialog and turn off browser headers and footers.</p>
      <button data-cd="preview" class="primary">View pages</button>`;
    unitOptions();
  }
  function load(){
    model=CodexData.build(db,army);
    registry=CodexRules.build(db,model.units,refs);
  }
  function refresh(){
    if(!active())return;
    load();schedule();
  }
  function info(message){
    field("#cd-info").textContent=message;
    field("#cd-info").hidden=!message;
  }
  function open(){
    if(!army.units.length||active())return;
    focusBefore=document.activeElement;
    oldTitle=document.title;
    hideHits();selected=page=0;zoom=false;edited=false;
    prefs=preferences(army.codex);
    panel.hidden=false;document.body.classList.add("codex-open");
    document.head.append(pageStyle);
    panel.classList.remove("editing");
    pages.replaceChildren();
    field('[data-cd="print"]').disabled=true;
    info("Preparing your codex…");
    try{load();options();}
    catch(e){fail(e);return;}
    field("#cd-options").scrollTop=0;
    field('[data-cd="close"]').focus();
    Promise.all([document.fonts.load("600 20px Cinzel"),document.fonts.load("400 14px Source"),
      document.fonts.load("700 15px Source")]).catch(()=>{}).then(()=>{if(active())layout();});
  }
  function close(){
    clearTimeout(timer);timer=null;
    panel.hidden=true;document.body.classList.remove("codex-open");
    pageStyle.remove();document.title=oldTitle;
    pages.replaceChildren();jump.replaceChildren();field("#cd-options").replaceChildren();
    model=registry=null;
    (focusBefore?.matches("button")&&focusBefore.isConnected?focusBefore:$('[data-action="export"]')).focus({preventScroll:true});
  }
  function fail(e){
    console.error(e);
    field('[data-cd="print"]').disabled=true;
    info("This codex could not be laid out. Try a different paper size or return to the roster.");
  }
  function schedule(){
    clearTimeout(timer);timer=setTimeout(layout,180);
    field('[data-cd="print"]').disabled=true;
  }
  function layout(){
    clearTimeout(timer);timer=null;
    if(!active()||!model)return;
    try{
      const previous=pages.children[page]?.dataset.section;
      const where=previous?Array.from(pages.children).slice(0,page).filter(n=>n.dataset.section===previous).length:0;
      const title=prefs.title.trim()||army.name;
      document.title=title+" · Personalised codex";
      pageStyle.textContent="@page{size:"+(prefs.size==="letter"?"letter":"A4")+" portrait;margin:0}";
      const units=model.units.map(u=>({...u,...note(u)}));
      const result=CodexLayout.compose(pages,{...model,units,title,prefs,registry,army,game});
      const missing=pages.querySelectorAll(".cd-missing").length;
      field('[name="expanded"]').disabled=!prefs.rules;
      field('[name="illustrated"]').disabled=prefs.ink;
      const message=prefs.rules&&(window.Offline?.missing()||missing)?
        window.Offline?.missing()||`${missing} reference${missing===1?" is":"s are"} missing a definition. See the marked entries in the appendix.`:"";
      info(result.overflow?"A section is too large to print. Check the marked page or choose a different paper size.":message);
      field('[data-cd="print"]').disabled=result.overflow;
      const all=Array.from(pages.children);
      jump.innerHTML=all.map((leaf,i)=>`<option value="${i}">${i+1} / ${all.length} · ${esc(leaf.dataset.section)}</option>`).join("");
      const same=all.map((leaf,i)=>leaf.dataset.section===previous?i:-1).filter(i=>i>=0);
      page=same[Math.min(where,same.length-1)]??Math.min(page,all.length-1);
      resize();
    }catch(e){fail(e);}
  }
  function resize(){
    if(!active()||!pages.firstElementChild||!view.clientWidth)return;
    const w=pages.offsetWidth,h=pages.offsetHeight;
    ratio=zoom?1:Math.min(1,(view.clientWidth-26)/w);
    pages.style.transform=`scale(${ratio})`;
    const frame=field("#cd-frame");
    frame.style.width=Math.ceil(w*ratio)+"px";
    frame.style.height=Math.ceil(h*ratio)+"px";
    field('[data-cd="zoom"] span').textContent=zoom?"Fit":"100%";
    go(page);
  }
  function indexOf(id){
    const leaf=document.getElementById(id)?.closest(".cd-page");
    return leaf?Array.prototype.indexOf.call(pages.children,leaf):-1;
  }
  function setPage(i){
    page=Math.max(0,Math.min(i,pages.children.length-1));
    jump.value=String(page);
    field('[data-cd="prev"]').disabled=!page;
    field('[data-cd="next"]').disabled=page>=pages.children.length-1;
  }
  function go(i,id){
    if(!pages.children.length)return;
    setPage(i);
    view.scrollLeft=0;
    const at=pages.children[page];
    const goal=id&&document.getElementById(id);
    const offset=goal?Math.max(0,goal.getBoundingClientRect().top-at.getBoundingClientRect().top-48):0;
    view.scrollTop=at.offsetTop*ratio+offset;
    if(goal&&zoom)goal.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  function preview(){
    panel.classList.remove("editing");
    if(timer)layout();else resize();
  }
  view.addEventListener("scroll",()=>{
    if(!active()||!pages.children.length)return;
    const el=pages.children[1];
    if(el)setPage(Math.floor((view.scrollTop+Math.min(110,view.clientHeight/4))/(el.offsetTop*ratio)));
  });
  panel.addEventListener("input",e=>{
    const el=e.target,key=el.name;
    if(!key)return;
    // One undo step per visit, even when a note takes many keystrokes.
    if(!edited){recordChange();edited=true;}
    if(key==="alias"||key==="comment"){
      const u=model.units[selected],raw=owner(u);
      raw.inscriptions??={};
      const entry={...note(u),[key]:trim(key,el.value)};
      if(entry.alias||entry.comment)raw.inscriptions[u.slot]=entry;
      else delete raw.inscriptions[u.slot];
    }else{
      prefs[key]=el.type==="checkbox"?el.checked:el.value;
      army.codex={...prefs};
    }
    save();schedule();
  });
  panel.addEventListener("change",e=>{
    if(e.target===jump)go(+jump.value);
    if(e.target.id==="cd-unit"){
      selected=+e.target.value;unitOptions();
      if(timer)layout();
      go(indexOf("cd-u"+selected));
    }
  });
  panel.addEventListener("click",e=>{
    const a=e.target.closest("a[href^='#cd-']");
    if(a){
      e.preventDefault();
      const id=a.getAttribute("href").slice(1);
      go(indexOf(id),id);return;
    }
    const b=e.target.closest("[data-cd]");
    if(!b)return;
    switch(b.dataset.cd){
      case "close":close();break;
      case "customise":panel.classList.toggle("editing");resize();break;
      case "preview":preview();break;
      case "print":preview();if(!b.disabled)window.print();break;
      case "prev":go(page-1);break;
      case "next":go(page+1);break;
      case "zoom":zoom=!zoom;resize();break;
    }
  });
  document.addEventListener("keydown",e=>{
    if(!active())return;
    if(e.key==="Escape"){
      e.preventDefault();e.stopImmediatePropagation();
      if(panel.classList.contains("editing"))preview();else close();
      return;
    }
    if(e.target.matches("input,textarea,select"))return;
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();go(page+(e.key==="ArrowLeft"?-1:1));}
  });
  window.addEventListener("resize",resize);
  window.addEventListener("beforeprint",()=>{if(active()&&timer)layout();});
  media.addEventListener("change",()=>{panel.classList.remove("editing");resize();});
  return {open,active,preferences,inscriptions,refresh};
})();
