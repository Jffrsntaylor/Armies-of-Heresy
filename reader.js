"use strict";

// Page images and search text live in the user's local data folder.
// The reader and roster use separate state so looking up a page never edits a list.
const Books = (() => {
  let cache, pages = [], current, scale = 100, matches = [], pin, pinned, changed;
  const reader = document.getElementById("reader");
  const el = id => document.getElementById(id);
  const available = () => !!db?.books?.length;
  function init() {
    if(cache === db)return;
    cache = db;
    pages = [];
    for(const [bookIndex,book] of (db.books||[]).entries()){
      for(const [i,p] of book.pages.entries()){
        pages.push({kind:"page",book:book.name,bookIndex,page:i+1,id:pages.length,
          name:p.title || book.name, info:book.name+" · "+(i+1), text:p.text,
          heading:Army.fold(p.title), words:Army.fold(p.text)});
      }
    }
    current=null;
  }
  function find(query, book="", prefer="", limit=60){
    init();
    const term=Army.fold(query);
    const words=term.split(" ");
    const list=[];
    for(const p of pages){
      if(book && p.book!==book)continue;
      const priority=p.book===prefer?0:p.book==="Rulebook"?1:2;
      const rank=!term?0:p.heading===term?0:p.heading.includes(term)?1:p.words.includes(term)?2:
                 words.length>1 && words.every(w=>p.words.includes(w))?3:4;
      if(rank<4)list.push({rank,priority,p});
    }
    return list.sort((a,b)=>a.rank-b.rank || a.priority-b.priority || a.p.id-b.p.id)
               .slice(0,limit).map(x=>x.p);
  }
  // Store only the book fingerprint and PDF page. A changed scan never
  // inherits the page number of a previous printing with the same title.
  function anchor(item,fid,kind="rule"){
    return "armies-of-heresy.page.v1."+JSON.stringify([game,kind,item.type,item.source||fid,item.name]);
  }
  function saved(id){
    if(!id)return;
    try{
      const value=JSON.parse(localStorage.getItem(id));
      const book=db.books.find(b=>b.key===value?.key);
      if(book&&Number.isInteger(value.page)&&book.pages[value.page-1])
        return {name:book.name,page:value.page};
    }catch{}
  }
  function pinnedLink(id,query){
    const value=saved(id);
    return value?link(value.name,value.page,query,"Pinned page "+value.page,id):"";
  }
  function link(book,page,query,label,id=""){
    if(!available() || !db.books.some(b=>b.name===book))return "";
    return `<button class="book-link" data-book="${esc(book)}" data-page="${page||0}" data-query="${esc(query)}" data-pin="${esc(id)}">${icon("book")}${esc(label)}</button>`;
  }
  function searchLink(item,fid,id){
    return `<button class="book-link" data-find="${esc(item.name)}" data-fid="${esc(fid)}" data-pin="${esc(id)}">${icon("book")}Find in books</button>`;
  }
  function codex(root,fid){
    if(!available())return "";
    const book=getFaction(fid)?.name;
    const id=anchor(root,fid,"unit"),number=root.pages?.[0];
    return pinnedLink(id,root.name)||
      (game==="fifth"&&!root.expansion&&link(book,number,root.name,number?"View codex entry":"Find in codex",id))||
      searchLink(root,fid,id);
  }
  function printedPage(book,number){
    // Only trust a printed-to-scan offset after checking the layout of
    // this user's copy. Other printings retain the ordinary book search.
    const layouts={
      "Rulebook":[123,84,"Feel No Pain",9],
      "Imperial Guard":[108,98,"Infantry Platoon",2],
      "Space Marines":[148,136,"Tactical Squad",2],
      "Grey Knights":[100,93,"Justicar Thawn",2],
      "Chaos Space Marines":[104,94,"Chaos Terminators",0]
    };
    if(game!=="fifth")return;
    const b=db.books?.find(b=>b.name===book),layout=layouts[book];
    if(!b||!layout||layout[0]!==b.count)return;
    const [,page,landmark,offset]=layout;
    if(b.pages[number+offset-1]&&Army.fold(b.pages[page-1].text).includes(Army.fold(landmark)))return number+offset;
  }
  function snippet(p,query){
    const simple=p.text.replace(/\s+/g," ").trim();
    const at=simple.toLowerCase().indexOf(query.toLowerCase().trim());
    const begin=Math.max(0,at-32);
    return (begin?"…":"")+simple.slice(begin,begin+105)+(simple.length>begin+105?"…":"");
  }
  function results(){
    const query=el("page-search").value;
    const scope=el("book-scope").value;
    matches=find(query,scope,getFaction(faction)?.name,Infinity);
    el("page-count").textContent=fmt(matches.length)+(matches.length===1?" page":" pages");
    el("page-list").innerHTML=matches.map(p=>`<button data-open-page="${p.id}" aria-current="${p===current}">
      <small>${esc(p.info)}</small><strong>${esc(p.name)}</strong>
      ${query?`<span>${esc(snippet(p,query))}</span>`:""}</button>`).join("")||
      "<p>No matching pages. Try a shorter phrase or select all books. Scans can contain recognition errors.</p>";
    el("page-list").scrollTop=0;
  }
  function zoom(percent) {
    scale=Math.max(65,Math.min(300,percent));
    el("scan").style.width=scale+"%";
    el("zoom-reset").textContent=scale+"%";
  }
  function display(p,scroll=true){
    if(!p)return;
    const book=db.books[p.bookIndex];
    current=p;
    if(pin)pinLabel();
    const img=el("scan");
    img.src=`data/books/${book.key}/${p.page}.jpg`;
    img.alt=p.info+" · "+p.name;
    el("scan-book").textContent=p.book;
    el("scan-page").value=p.page;
    el("scan-page").max=book.count;
    el("scan-length").textContent="/ "+book.count;
    el("prev-page").disabled=p.page===1;
    el("next-page").disabled=p.page===book.count;
    el("scan-scroll").scrollTo(0,0);
    el("page-list").querySelector('[aria-current="true"]')?.setAttribute("aria-current","false");
    const btn=el("page-list").querySelector(`[data-open-page="${p.id}"]`);
    btn?.setAttribute("aria-current","true");
    if(scroll)btn?.scrollIntoView({block:"nearest"});
    reader.classList.remove("browsing");
  }
  function go(delta){
    const next=pages[current.id+delta];
    if(next?.book===current.book)display(next);
  }
  function pinLabel(){
    const here=pinned?.name===current.book&&pinned.page===current.page;
    el("pin-page").textContent=here?"Unpin page":pinned?"Move pin here":"Pin this page";
    el("pin-page").setAttribute("aria-pressed",String(here));
  }
  function togglePin(){
    try{
      if(pinned?.name===current.book&&pinned.page===current.page)localStorage.removeItem(pin);
      else localStorage.setItem(pin,JSON.stringify({key:db.books[current.bookIndex].key,page:current.page}));
      pinned=saved(pin);changed=true;pinLabel();
    }catch{el("pin-page").textContent="Storage unavailable";}
  }
  function open(book="",page=0,query="",id="") {
    if(!available())return;
    init();
    pin=id;pinned=saved(pin);changed=false;
    reader.innerHTML=`<div class="bar"><span class="book-label">${icon("book")} Personal library</span>
      <button id="browse-pages">${icon("search")}Find</button>
      <strong id="scan-book"></strong>
      <button id="close-book" aria-label="Close viewer">${icon("close")}</button></div>
      <div class="reading">
        <div class="book-sidebar">
          <select id="book-scope" aria-label="Book"><option value="">All books</option>
          ${db.books.map(b=>`<option ${b.name===book?"selected":""}>${esc(b.name)}</option>`).join("")}</select>
          <label class="search">${icon("search")}<input type="search" id="page-search" placeholder="Search pages…" aria-label="Search pages" value="${esc(query)}"></label>
          <small id="page-count"></small>
          <div class="scroll" id="page-list"></div>
        </div>
        <div class="page-view">
          ${pin?`<div class="pin-row"><span>Page for <strong>${esc(query)}</strong></span><button id="pin-page"></button></div>`:""}
          <div class="scan-toolbar">
            <button id="prev-page" aria-label="Previous page">${icon("back")}</button>
            <label>PDF <input id="scan-page" type="number" min="1" aria-label="PDF page"></label><span id="scan-length"></span>
            <button id="next-page" aria-label="Next page">${icon("next")}</button>
            <button id="zoom-out" aria-label="Zoom out">${icon("minus")}</button>
            <button id="zoom-reset" title="Fit width">100%</button>
            <button id="zoom-in" aria-label="Zoom in">${icon("plus")}</button>
          </div>
          <div id="scan-scroll" class="scroll"><img id="scan" alt=""></div>
        </div>
      </div>`;
    reader.showModal();
    if(pin)el("pin-page").onclick=togglePin;
    results();
    const target=page?pages.find(p=>p.book===book && p.page===+page):null;
    display(target||(!book&&!query&&current)||matches[0]||pages.find(p=>p.book===book)||pages[0]);
    if(!target && !page && isMobile())reader.classList.add("browsing");
    zoom(100);
    el("page-search").oninput=results;
    el("page-search").onkeydown=e=>{if(e.key==="Enter")display(matches[0]);};
    el("book-scope").onchange=()=>{
      results();
      if(matches.length && !isMobile())display(matches[0]);
    };
    el("page-list").onclick=e=>{
      const b=e.target.closest("[data-open-page]");
      if(b)display(pages[Number(b.dataset.openPage)],false);
    };
    el("prev-page").onclick=()=>go(-1);
    el("next-page").onclick=()=>go(1);
    el("zoom-in").onclick=()=>zoom(scale+25);
    el("zoom-out").onclick=()=>zoom(scale-25);
    el("zoom-reset").onclick=()=>zoom(100);
    el("scan").onclick=()=>zoom(scale===100?175:100);
    el("scan-page").onchange=e=>go(Army.number(e.target.value,1,+e.target.max)-current.page);
    el("scan-page").onkeydown=e=>{if(e.key==="Enter")e.target.blur();};
    el("close-book").onclick=()=>reader.close();
    el("browse-pages").onclick=()=>reader.classList.toggle("browsing");
    reader.onkeydown=e=>{
      if(e.target.matches("select,input"))return;
      if(e.key==="ArrowLeft")go(-1);
      if(e.key==="ArrowRight")go(1);
    };
    reader.onclose=()=>{
      reader.replaceChildren();reader.classList.remove("browsing");
      if(!changed)return;
      const top=el("sheet").scrollTop;
      renderSheet();el("sheet").scrollTop=top;
      if(definition.open&&trail.length){
        trail.at(-1).scroll=$("#definition .paper").scrollTop;
        renderDefinition();
      }
    };
  }
  return {open,find,link,codex,available,printedPage,anchor,pinnedLink,searchLink};
})();
