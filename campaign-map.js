"use strict";

// Shared by the planetary chart and the realm atlas. The etched faces are
// also used on the corresponding accessible unit buttons under Orders.
const CampaignPieces=(()=>{
  const common={
    cavalry:"M4 22V19L7 17Q12 14 11 10L9 12L5 14L2 11L8 4V1L12 3L14 1L15 4Q22 7 21 17L18 14L20 19V22ZM8 7L7 9L10 8V7ZM15 7Q17 10 15 16L18 17Q18 10 15 7",
    commander:"M2 6L8 11L12 2L16 11L22 6L19 17H5ZM5 19H19V22H5ZM10 13L12 15L14 13L12 10Z",
    monster:"M1 2L7 7L10 5L12 1L14 5L17 7L23 2L21 10L19 12V16L16 17L15 22H9L8 17L5 16V12L3 10ZM6 10L8 14H11L10 12ZM18 10L16 14H13L14 12ZM12 15L10 18H14Z"
  };
  const realm={
    infantry:"M2 9V5L12 1L22 5V9Q22 18 12 23Q2 18 2 9ZM11 5V9H6V12H11V19H13V12H18V9H13V5Z",
    artillery:"M2 10L4 9L3 7L19 2L21 1L23 7L20 7L12 11L17 15H22V18H15A6 6 0 1 1 6 10L3 12ZM5 16A3 3 0 1 0 11 16A3 3 0 1 0 5 16",
    armour:"M3 7L4 4L12 1L20 4L21 7L19 10V18L13 22V10L19 7V6L12 7L5 6V7L11 10V22L5 18V10ZM7 12V16L9 17V13ZM17 12L15 13V17L17 16Z",
    flying:"M1 2Q8 3 12 10Q16 3 23 2L21 8L17 10L21 10L18 14L14 15L13 17L16 22L12 21L8 22L11 17L10 15L6 14L3 10L7 10L3 8Z"
  };
  const space={
    infantry:"M3 10Q3 1 12 1Q21 1 21 10L23 11V16L19 20L15 16H9L5 20L1 16V11ZM5 9L6 12L11 13L10 10ZM19 9L14 10L13 13L18 12ZM10 18H14L17 22H7Z",
    artillery:"M11 1H13V5A7.1 7.1 0 0 1 19 11H23V13H19A7.1 7.1 0 0 1 13 19V23H11V19A7.1 7.1 0 0 1 5 13H1V11H5A7.1 7.1 0 0 1 11 5ZM7 12A5 5 0 1 0 17 12A5 5 0 1 0 7 12ZM10 12A2 2 0 1 0 14 12A2 2 0 1 0 10 12Z",
    armour:"M1 7H5V22H1ZM19 7H23V22H19ZM7 9H10V1H14V9H17V21H7ZM10 13V17H14V13Z",
    flying:"M12 1L15 7V10L23 16V19L14 16L16 21L12 20L8 21L10 16L1 19V16L9 10V7Z"
  };
  function path(kind,medieval=false){
    const set=medieval?realm:space;
    return Object.hasOwn(common,kind)?common[kind]:Object.hasOwn(set,kind)?set[kind]:set.infantry;
  }
  const dies=new Map();
  function piece(c,t,r,medieval,hot){
    c.save();c.translate(t.x,t.y);c.scale(r/20,r/20);
    const rim=medieval?"#573316":"#15101a",gold=medieval?"#ffe2a0":"#ebd4a1";
    function disc(radius,y,fill,edge,width=1){
      c.beginPath();
      if(medieval)c.arc(0,y,radius,0,Math.PI*2);
      else for(let i=0;i<8;i++){
        const a=(i+.5)*Math.PI/4;
        c.lineTo(Math.cos(a)*radius*1.06,y+Math.sin(a)*radius*1.06);
      }
      c.closePath();c.fillStyle=fill;c.fill();
      if(edge){c.lineWidth=width;c.strokeStyle=edge;c.stroke();}
    }
    c.lineJoin="round";
    const metal=c.createLinearGradient(-10,-17,10,17);
    metal.addColorStop(0,"#fff2c3");metal.addColorStop(.36,"#b58346");
    metal.addColorStop(.67,"#fff3cc");metal.addColorStop(1,"#7b4b29");
    // Bevel and the visible edges of the pieces in a stack.
    disc(20,3,"#170d0a77");
    if(t.stack){
      disc(20,2,t.back||"#9d7145","#211510",1.45);
      c.translate(0,-1.5);
    }
    disc(20,1.8,"#624124","#211510",1.55);
    disc(20,0,hot?"#fff4a4":metal,hot?"#ffffdd":"#301d12",1.4);
    disc(17.4,0,t.color||"#aa9169",rim,1.1);
    const patina=c.createLinearGradient(-3,-17,4,17);
    patina.addColorStop(0,"#fff9c34a");patina.addColorStop(.35,"#12090708");patina.addColorStop(1,"#12090757");
    disc(17.2,0,patina);
    disc(13.2,0,"#120c0c83",hot?"#fff":"#211720bf",1.15);
    if(t.stack){
      c.font="800 "+(t.stack>=100?14:19)+"px Source, sans-serif";
      c.fillStyle="#fff6d6";c.strokeStyle="#24180f";c.lineWidth=3;
      c.textAlign="center";c.textBaseline="middle";
      const n=(t.more?"+":"")+t.stack;
      c.strokeText(n,0,1,25);c.fillText(n,0,1,25);
    }else{
      const d=path(t.kind,medieval);
      if(!dies.has(d))dies.set(d,new Path2D(d));
      const die=dies.get(d);
      c.save();c.translate(-12,-12);
      c.strokeStyle="#211711";c.lineWidth=2.15;c.stroke(die);
      c.fillStyle=hot?"#fff":"#fff1ce";c.fill(die,"evenodd");c.restore();
    }
    // A broken red edge denotes a depleted unit. Exact strength is on
    // the hover title and in the inspection panel.
    if(!t.stack&&t.remaining<t.max){
      c.beginPath();c.arc(0,0,15.3,.72,2.42);c.strokeStyle="#3c0c0b";c.lineWidth=4;c.stroke();
      c.strokeStyle="#ff7656";c.lineWidth=2.4;c.stroke();
    }
    for(const x of [-15.3,15.3]){
      c.beginPath();c.arc(x,0,1.2,0,Math.PI*2);
      c.fillStyle=gold;c.fill();
    }
    c.restore();
  }
  const clip=(v,a,b)=>Math.max(a,Math.min(v,b));
  const touches=(a,b)=>a.x<=b.x+b.w&&b.x<=a.x+a.w&&a.y<=b.y+b.h&&b.y<=a.y+a.h;
  // Find a small formation beside the label or settlement. The numbered
  // last piece represents the remainder, and opens the entire roster.
  function formation(p,slots,diameter,scene){
    const {w,h,blocked,art}=scene;
    const {x,y,r}=p;
    let best;
    function tryBox(left,top,cols,rows,n){
      const bw=cols*diameter,bh=rows*diameter+3;
      if(bw>w-10||bh>h-10)return;
      const b={x:clip(Math.round(left),5,w-bw-5),y:clip(Math.round(top),5,h-bh-5),w:bw,h:bh};
      if(blocked.some(a=>touches(a,b)))return;
      const distance=Math.hypot(x-clip(x,b.x,b.x+bw),y-clip(y,b.y,b.y+bh));
      let cost=distance+Math.hypot(x-b.x-bw/2,y-b.y-bh/2)*.35+
        Math.abs(b.x-left)*.25+Math.abs(b.y-top)*.25+rows*3+(slots-n)*diameter*.95;
      if(scene.dense)cost+=Math.max(0,distance-25)*3;
      if(best&&best.cost<=cost)return;
      for(const a of art){
        const d=Math.hypot(a.x-clip(a.x,b.x,b.x+bw),a.y-clip(a.y,b.y,b.y+bh));
        if(d<a.r)cost+=(a.r-d)*(a===p?6:12);
        if(a!==p&&d<distance-8)cost+=(distance-d)*1.9;
      }
      if(!best||best.cost>cost)best={...b,n,cost,cols};
    }
    for(let n=slots;n>=1;n--){
      if(best&&best.cost<(slots-n)*diameter*.95)break;
      for(const cols of new Set([n,Math.ceil(n/2),...(n<5?[1]:[])])){
        const rows=Math.ceil(n/cols),bw=cols*diameter,bh=rows*diameter+3;
        const gap=r+4;
        for(const q of [p.label,{x:x-gap,y:y-gap,w:2*gap,h:2*gap}]){
          if(!q)continue;
          const cx=q.x+(q.w-bw)/2,cy=q.y+(q.h-bh)/2;
          for(const xx of [cx,q.x,q.x+q.w-bw]){
            tryBox(xx,q.y-bh-3,cols,rows,n);
            tryBox(xx,q.y+q.h+3,cols,rows,n);
          }
          for(const yy of [cy,q.y,q.y+q.h-bh]){
            tryBox(q.x-bw-3,yy,cols,rows,n);
            tryBox(q.x+q.w+3,yy,cols,rows,n);
          }
        }
      }
    }
    // Where nearby labels leave only a diagonal gap, try a single stack
    // along their free edges before intruding on the underlying artwork.
    if(!best||best.cost>diameter*(slots+1)){
      const reach=r+diameter*2.5;
      const xx=[x-diameter/2],yy=[y-diameter/2];
      for(const b of blocked){
        if(b.x>x+reach||b.x+b.w<x-reach||b.y>y+reach||b.y+b.h<y-reach)continue;
        xx.push(b.x-diameter-2,b.x+b.w+2);yy.push(b.y-diameter-5,b.y+b.h+2);
      }
      for(const l of xx)for(const t of yy)tryBox(l,t,1,1,1);
    }
    return best;
  }
  function occupiedAt(points,w,h){
    return points.filter(p=>!p.body.fog&&p.body.tokens?.length&&p.x>=0&&p.x<=w&&p.y>=0&&p.y<=h);
  }
  function draw(c,points,w,h,selected,hover,ornament,medieval=false){
    const occupied=occupiedAt(points,w,h);
    if(!occupied.length)return [];
    const small=w<610||h<410,tight=small&&occupied.length>4,dense=compact(points,w,h);
    const size=dense&&w*h<103000?27:tight?30:small?36:clip(Math.round(Math.min(w,h)/15),40,52);
    const blocked=[{x:0,y:h-62,w:186,h:62}],art=ornament.r?[ornament]:[],pieces=[];
    for(const p of points){
      if(p.label)blocked.push(p.label);
      art.push({id:p.body.id,label:p.label,x:p.x,y:p.y-(medieval?p.scale*12:0),r:medieval?p.scale*35:p.r+5});
    }
    const scene={w,h,blocked,art,dense};
    occupied.sort((a,b)=>Number(b.body.id===selected)-Number(a.body.id===selected)||a.body.tokens.length-b.body.tokens.length);
    c.save();
    // Keep the connecting strokes off the text at every viewing angle.
    c.beginPath();c.rect(0,0,w,h);
    for(const b of blocked)c.rect(b.x,b.y,b.w,b.h);
    c.clip("evenodd");
    for(const {body} of occupied){
      const anchor=art.find(a=>a.id===body.id);
      const {tokens,id}=body,active=selected===id;
      const slots=Math.min(tokens.length,dense&&size<30?1:tight?active?3:1:small?active?5:3:active?8:5);
      let diameter=size,box=formation(anchor,slots,diameter,scene);
      if(!box||dense&&box.cost>145){
        const nearer=formation(anchor,1,24,scene);
        if(nearer&&(!box||nearer.cost<box.cost-65)){diameter=24;box=nearer;}
      }
      if(!box)continue;
      blocked.push(box);
      // A fine leader ties a displaced stack to its location on a phone.
      const bx=clip(anchor.x,box.x+diameter/2,box.x+box.w-diameter/2);
      const by=clip(anchor.y,box.y+diameter/2,box.y+box.h-diameter/2);
      const dx=bx-anchor.x,dy=by-anchor.y,d=Math.hypot(dx,dy);
      if(d>anchor.r+diameter*.5+3){
        c.beginPath();c.moveTo(anchor.x+dx*anchor.r/d,anchor.y+dy*anchor.r/d);c.lineTo(bx,by);
        c.lineWidth=2.8;c.strokeStyle="#231712be";c.stroke();
        c.lineWidth=1.4;c.strokeStyle="#f4dc9b";c.stroke();
      }
      const {x,y,cols,n}=box;
      for(let i=0;i<n;i++){
        const t=tokens[i],stack=i===n-1&&tokens.length>n?tokens.length-i:0;
        const back=stack?tokens.slice(i+1).find(a=>a.color!==t.color)?.color:null;
        const token=stack?"stack":t.id;
        const draggable=stack?tokens.some(m=>m.draggable):t.draggable;
        const title=(stack?body.name+" · View all "+tokens.length+(medieval?" regiments":" units"):
          t.name+" · "+t.kind+" · "+t.remaining+"/"+t.max+"\n"+body.name)+
          (draggable?"\nDrag to choose a destination":"");
        pieces.push({...t,stack,back,title,id,token,draggable,more:i>0,r:diameter/2-1.5,
          x:x+(i%cols+.5)*diameter,y:y+(Math.floor(i/cols)+.5)*diameter+1});
      }
    }
    c.restore();
    for(const t of pieces)piece(c,t,t.r,medieval,hover?.id===t.id&&hover.token===t.token);
    return pieces;
  }
  function hit(pieces,{x,y},padded=false){
    let nearest,dist=Infinity;
    for(const t of pieces){
      const d=Math.hypot(t.x-x,t.y-y);
      if(d<dist&&d<Math.max(padded?21:0,t.r+1.5)){nearest=t;dist=d;}
    }
    return nearest;
  }
  // Use the stack's count in lieu of the duplicate force-count row in
  // a very dense overview. Keep all other operational symbols intact.
  function compact(points,w,h){
    return w*h<160000&&points.length>8&&occupiedAt(points,w,h).length>4;
  }
  // Taps and drags use the same AP labels. Draw over the existing cartography
  // without reflowing it, so a province under the pointer stays there.
  function targets(c,points,pieces,plan,active,w,h,medieval){
    const small=w<610||h<410,compact=small||plan.targets.length>7;
    const taken=[{x:0,y:h-62,w:186,h:62}],badges=[];
    const sites=[];
    for(const p of points){
      if(p.x<0||p.x>w||p.y<0||p.y>h)continue;
      const r=medieval?p.scale*31:p.r+4,x=p.x,y=p.y-(medieval?p.scale*10:0);
      const art={x:x-r,y:y-r,w:2*r,h:2*r};
      const order=plan.targets.find(t=>t.id===p.body.id);
      if(order)sites.push({x,y,r,art,order,b:p.label});
      taken.push(art);
      if(p.label)taken.push(p.label);
    }
    for(const t of pieces)taken.push({x:t.x-t.r,y:t.y-t.r,w:2*t.r,h:2*t.r});
    c.save();c.lineJoin="round";c.textAlign="center";c.textBaseline="middle";
    c.font="700 "+(compact?12:14)+"px Source, sans-serif";
    for(const {x,y,r,art,order,b} of sites){
      const hot=active===order.id,good=order.enabled;
      const edge=good?"#96ffc5":"#ff9d86",fill=good?"#124734":"#722118";
      c.beginPath();c.arc(x,y,r+4,0,Math.PI*2);
      c.strokeStyle="#170e09db";c.lineWidth=hot?7:4;c.stroke();
      c.strokeStyle=edge;c.lineWidth=hot?4:2;
      if(!good)c.setLineDash([4,3]);
      c.stroke();c.setLineDash([]);
      if(b){
        c.strokeStyle=fill;c.lineWidth=hot?5:3;
        c.strokeRect(b.x-1,b.y-1,b.w+2,b.h+2);
        c.strokeStyle=edge;c.lineWidth=hot?3:1.5;
        c.strokeRect(b.x-1,b.y-1,b.w+2,b.h+2);
      }
      let badge;
      const short=order.cost?order.cost+" AP":order.label;
      for(const label of compact?[short]:[order.label,short]){
        const bw=Math.min(compact?79:149,Math.ceil(c.measureText(label).width)+23),bh=compact?19:23;
        for(const q of [b,art]){
          if(!q)continue;
          const cx=q.x+(q.w-bw)/2,cy=q.y+(q.h-bh)/2;
          for(const [left,top] of [[cx,q.y+q.h+3],[cx,q.y-bh-3],[q.x+q.w+3,cy],[q.x-bw-3,cy],
            [q.x+q.w-bw,q.y-bh-3],[q.x,q.y+q.h+3]]){
            const box={x:clip(Math.round(left),3,w-bw-3),y:clip(Math.round(top),3,h-bh-3),w:bw,h:bh};
            if(!taken.some(a=>touches(a,box))){badge={...box,label,id:order.id};break;}
          }
          if(badge)break;
        }
        if(badge)break;
      }
      if(!badge)continue;
      taken.push(badge);badges.push(badge);
      const cx=badge.x+10,cy=badge.y+badge.h/2;
      c.fillStyle=fill;c.strokeStyle=edge;c.lineWidth=hot?2:1;
      c.fillRect(badge.x,badge.y,badge.w,badge.h);c.strokeRect(badge.x,badge.y,badge.w,badge.h);
      c.beginPath();
      if(good){c.moveTo(cx-5,cy);c.lineTo(cx-2,cy+3);c.lineTo(cx+4,cy-4);}
      else{c.moveTo(cx-4,cy-4);c.lineTo(cx+3,cy+3);c.moveTo(cx-4,cy+3);c.lineTo(cx+3,cy-4);}
      c.lineWidth=2;c.stroke();c.fillStyle="#fff5d9";
      c.fillText(badge.label,badge.x+badge.w/2+6,cy+.5,badge.w-21);
    }
    c.restore();return badges;
  }
  function ghost(c,source,plan,pos,site,w,h,medieval){
    const dest=site&&plan.targets.find(t=>t.id===site.id);
    const color=dest?.enabled?"#9cffc5":site?"#ff9784":"#ffdf94";
    c.save();
    const {x,y}=pos;
    c.beginPath();c.moveTo(source.x,source.y);c.lineTo(x,y);
    c.lineWidth=4;c.strokeStyle="#130e0aec";c.stroke();
    c.lineWidth=2;c.strokeStyle=color;c.setLineDash([7,4]);c.stroke();c.setLineDash([]);
    c.beginPath();c.arc(x,y,6,0,Math.PI*2);
    c.fillStyle=color;c.fill();c.strokeStyle="#271608";c.stroke();
    const size=clip(source.r*1.15,17,25),up=y>size*3.8;
    const gx=clip(x,size+4,w-size-4),gy=y+(up?-1:1)*(size+23);
    c.globalAlpha=.93;
    piece(c,{...source,x:gx,y:gy,color:plan.color||source.color},size,medieval,true);
    const text=dest?(dest.enabled?"":"Unavailable · ")+dest.label:plan.name;
    c.font="700 14px Source, sans-serif";c.textAlign="center";c.textBaseline="middle";
    const width=Math.min(w-12,225,Math.ceil(c.measureText(text).width)+20);
    const left=clip(gx-width/2,5,w-width-5),top=clip(gy+(up?-size-28:size+6),4,h-29);
    c.fillStyle="#191513";c.strokeStyle=color;c.lineWidth=1.5;
    c.fillRect(left,top,width,23);c.strokeRect(left,top,width,23);
    c.fillStyle=color;c.fillText(text,left+width/2,top+12,width-12);c.restore();
  }
  // One gesture recognizer for both cameras. A token owns a primary drag
  // only after its threshold is crossed and a legal plan is returned.
  function commands(canvas,orders,hit,refresh,signal,medieval=false){
    let source,plan,aim,pos,over,back,scene,badges=[],cancelled=false;
    const description=canvas.getAttribute("aria-description");
    function resolve(point){
      const {x,y}=point;
      if(!scene||x<0||y<0||x>scene.w||y>scene.h)return null;
      if(x<198&&y>scene.h-66){
        const rect=canvas.getBoundingClientRect();
        if(document.elementFromPoint(rect.left+x,rect.top+y)?.closest(".cp-tools"))return null;
      }
      const b=badges.find(q=>x>=q.x&&y>=q.y&&x<=q.x+q.w&&y<=q.y+q.h);
      return b?{id:b.id}:hit(point);
    }
    function hover(body){
      if(aim&&over?.id!==body?.id){over=body;refresh();}
    }
    function target(clientX,clientY){
      const r=canvas.getBoundingClientRect();
      const b=resolve({x:clientX-r.left,y:clientY-r.top});
      hover(b);
      return b?b.token?{id:b.id,token:b.token}:{id:b.id}:null;
    }
    function cancel(){
      if(!source)return;
      cancelled=true;source=plan=over=pos=back=null;badges=[];
      canvas.style.cursor="grab";refresh();
    }
    function describe(){
      if(aim)canvas.setAttribute("aria-description",aim.name+". "+aim.targets.map(t=>{
        const name=scene?.points.find(p=>p.body.id===t.id)?.body.name;
        return (name?name+" · ":"")+t.label+(t.enabled?"":" · unavailable");
      }).join(". "));
      else if(description===null)canvas.removeAttribute("aria-description");
      else canvas.setAttribute("aria-description",description);
    }
    function preview(next){
      cancel();over=null;badges=[];aim=next;
      describe();refresh();
    }
    function clear(){
      scene=null;
      if(aim)preview(null);
      else cancel();
    }
    function press(point){
      cancelled=false;
      if(aim||!orders?.plan||!point)return;
      const t=resolve(point);
      if(t?.token&&t.draggable)source=t;
    }
    function move(point){
      // Once cancelled, swallow the rest of this one-finger drag so
      // Escape or a new turn cannot unexpectedly move the camera.
      if(!source)return cancelled;
      if(!plan){
        plan=orders.plan(source.id,source.token);
        if(!plan){source=null;return false;}
      }
      pos=point;over=resolve(pos);
      canvas.style.cursor=over?(plan.targets.some(t=>t.id===over.id&&t.enabled)?"move":"no-drop"):"grabbing";
      refresh();return true;
    }
    function release(point,valid){
      if(!plan){
        source=null;return cancelled;
      }
      const {id,token}=source,b=resolve(point);
      const dest=b&&plan.targets.find(t=>t.id===b.id);
      const empty=!plan.targets.length&&plan.empty;
      cancel();
      if(valid){
        if(dest?.enabled)orders.drop(id,token,dest.id,b.token);
        else orders.hint?.(empty||dest?.reason||(dest?dest.label+" · Unavailable":"Drop on a highlighted destination."));
      }
      return true;
    }
    function overlay(){
      const {c,points,pieces,w,h}=scene;
      badges=targets(c,points,pieces,plan||aim,over?.id,w,h,medieval);
      if(plan)ghost(c,source,plan,pos,over,w,h,medieval);
    }
    function paint(c,points,pieces,w,h){
      const first=!scene;
      scene={c,points,pieces,w,h};
      if(first&&aim)describe();
      if(plan||aim)overlay();
    }
    // Reuse the last fully rendered frame during a drag. Only the ghost,
    // prices and destination highlights need to follow the pointer.
    function repaint(w,h){
      if(!plan||!scene)return false;
      if(scene.w!==w||scene.h!==h){cancel();return false;}
      const {c}=scene;
      if(!back){
        back=document.createElement("canvas");back.width=canvas.width;back.height=canvas.height;
        back.getContext("2d").drawImage(canvas,0,0);
      }else c.drawImage(back,0,0,w,h);
      overlay();return true;
    }
    window.addEventListener("keydown",e=>{
      if(e.key==="Escape"&&source){cancel();e.preventDefault();e.stopPropagation();}
    },{capture:true,signal});
    window.addEventListener("blur",cancel,{signal});
    return {press,move,release,cancel,preview,clear,paint,repaint,target,resolve,hover};
  }
  return {path,draw,hit,compact,commands};
})();

// Perspective chart rendered entirely on the device. Planet surfaces, lighting
// and the sky are generated from the campaign seed. No GPU, network or timer.
const CampaignMap=(()=>{
  const TAU=2*Math.PI,clamp=(n,a=0,b=1)=>Math.min(b,Math.max(a,n));
  const defaultYaw=.08,defaultPitch=.62;
  const stars={gold:"#ffaf4a",red:"#ff5738",blue:"#53baff",white:"#d7e4ff"};
  const atmospheres={garden:"#80dafa",ocean:"#66d6ff",ice:"#afe7ff",desert:"#f3b876",
    volcanic:"#fa4b18",hive:"#f0ba74",forge:"#fb7545",gas:"#f2ceaa"};
  function random(seed){
    let state=seed|0;
    return ()=>((state=Math.imul(1664525,state)+1013904223|0)>>>0)/4294967296;
  }
  function layer(w,h){
    const image=document.createElement("canvas");
    image.width=w;image.height=h;
    return image;
  }
  // Periodic value noise. Integer frequencies keep the longitude seam closed.
  function noiseField(rnd){
    const values=Float32Array.from({length:16384},rnd);
    return (x,y,n)=>{
      const ix=Math.floor(x),iy=Math.floor(y),u=x-ix,v=y-iy;
      const a=u*u*(3-2*u),b=v*v*(3-2*v);
      const left=ix&(n-1),right=(ix+1)&(n-1),top=(iy&127)*128,bottom=((iy+1)&127)*128;
      return (values[top+left]*(1-a)+values[top+right]*a)*(1-b)
        +(values[bottom+left]*(1-a)+values[bottom+right]*a)*b;
    };
  }
  function sky(seed){
    const rnd=random(seed),noise=noiseField(rnd),width=600,height=400;
    const image=layer(width,height),ctx=image.getContext("2d"),data=ctx.createImageData(width,height);
    for(let j=0,i=0;j<height;j++)for(let k=0;k<width;k++){
      const x=k/width,y=j/height;
      let dust=0,weight=1;
      for(let f=4;f<=128;f*=2,weight*=.646)dust+=(noise(x*f,y*f*.65,128)-.5)*weight;
      const arc=y-.84+.67*x+.4*dust;
      const cloud=clamp(1-Math.abs(arc)*2.2)*(.8+Math.abs(dust));
      const filament=clamp(1-Math.abs(arc)*9)*clamp(.62-dust)*.67;
      const amber=clamp(.35+dust+.7*Math.sin(9*x-4*y));
      const light=(cloud+filament)*(.78+.28*dust),grain=rnd()*4;
      data.data[i++]=5+grain+light*(8+44*amber);
      data.data[i++]=7+grain+light*(21+6*amber);
      data.data[i++]=14+grain+light*(37-23*amber);
      data.data[i++]=255;
    }
    ctx.putImageData(data,0,0);
    return image;
  }

  // Plate carrée RGB textures with a fourth, emissive channel for lava,
  // windows, industrial fires and ports visible on the night hemisphere.
  function surface(seed,type){
    const pixels=new Uint8ClampedArray(256*128*4);
    const rnd=random(seed),noise=noiseField(rnd);
    for(let j=0,i=0;j<128;j++)for(let k=0;k<256;k++){
      const x=k/256,y=j/128;
      let land=0,clouds=0,m=1,n=1;
      for(let f=4;f<=128;f*=2,m*=.66,n*=.603){
        land+=(noise(x*f,y*f/2,f)-.5)*m;
        clouds+=(noise(x*f,y*f+60,f)-.5)*n;
      }
      const detail=rnd()-.5,grain=detail*32,relief=clamp(.37+land+.25*clouds+.13*detail);
      const ice=clamp( (Math.abs(2*y-1)-.72+clouds*.15)*8 );
      let r,g,b,glow=0,fog=0;
      switch(type){
        case "gas":{
          const band=TAU*(y*5+clouds*.066+land*.14);
          const streak=(Math.sin(band*3)+Math.cos(band)+Math.sin(band*8)*.4)*27+grain;
          r=208+streak;g=161+streak*1.35;b=121+streak*1.54;
          break;
        }
        case "desert":
          r=152+relief*120;g=71+relief*147;b=37+relief*116;
          fog=clamp(clouds*.77-.13)+ice*.4;
          break;
        case "ice":
          r=23+relief*260;g=108+relief*187;b=172+relief*120;
          fog=ice+clamp(clouds*1.2+.15);
          break;
        case "forge":case "volcanic":{
          const forge=type==="forge",rift=Math.abs(land+.1*detail);
          const lava=clamp(1-rift*(forge?27:13));
          r=64+relief*74+lava*144;g=29+relief*64;b=27+relief*56;
          glow=lava*lava*290+clamp(.3-rift)*135;
          if(forge&&detail>.32&&land>.04)glow=255;
          fog=forge?clamp(clouds*.69):0;
          break;
        }
        case "hive":
          r=48+relief*116;g=58+relief*108;b=67+relief*100;
          if(land>.02&&detail>.25)glow=clamp(land*1.6+.35)*255;
          fog=clamp(.5*clouds)+ice*.8;
          break;
        default:
          if(type==="garden"&&land>.05){
            r=53+relief*138;g=105+relief*86;b=58+relief*47;
          }else{
            r=12+relief*29;g=57+relief*103;b=101+relief*115;
          }
          fog=clamp(clouds*2.15-.21)+ice;
      }
      fog=clamp(fog);
      pixels[i++]=r*(1-fog)+fog*245+grain;
      pixels[i++]=g*(1-fog)+fog*250+grain;
      pixels[i++]=b*(1-fog)+fog*255+grain;
      pixels[i++]=glow;
    }
    return pixels;
  }

  function circle(ctx,x,y,r,fill,stroke,width=1){
    ctx.beginPath();ctx.arc(x,y,r,0,TAU);
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.lineWidth=width;ctx.strokeStyle=stroke;ctx.stroke();}
  }
  function bloom(ctx,x,y,r,color){
    const glow=ctx.createRadialGradient(x,y,0,x,y,r);
    glow.addColorStop(0,color+"ce");glow.addColorStop(.33,color+"48");glow.addColorStop(1,color+"00");
    circle(ctx,x,y,r,glow);
  }
  function sun(ctx,p,r,color,seed){
    const rnd=random(seed);
    ctx.save();ctx.translate(p.x,p.y);
    ctx.globalCompositeOperation="lighter";
    bloom(ctx,0,0,r*5,color);
    bloom(ctx,0,0,r*2,color);
    ctx.scale(1,.07);bloom(ctx,0,0,r*5,color);ctx.scale(1,1/.07);
    for(let i=0;i<200;i++){
      ctx.rotate(rnd()*TAU);
      ctx.strokeStyle=color+(i%4?"27":"11");
      ctx.lineWidth=.7+rnd()*1.8;
      ctx.beginPath();ctx.moveTo(r*.87,0);ctx.lineTo(r*(1+rnd()**6*1.4),0);ctx.stroke();
    }
    ctx.globalCompositeOperation="source-over";
    const core=ctx.createRadialGradient(0,0,0,0,0,r);
    core.addColorStop(0,"white");core.addColorStop(.65,"#fffef2");
    core.addColorStop(.89,color);core.addColorStop(1,"#fffbed");
    circle(ctx,0,0,r,core);
    ctx.restore();
  }

  // Ray/sphere intersection in the view plane. Inverse camera rotation gives
  // texture coordinates. Dot the visible normals with the vector to the sun.
  function planet(ctx,buffer,p,texture,rotation,dpr){
    const {cy,sy,cp,sp}=rotation;
    const {x,y,r,body}=p,color=atmospheres[body.type]||atmospheres.garden;
    const side=clamp(Math.ceil(r*dpr*2),40,196),mid=side/2;
    const image=buffer.createImageData(side,side),pixels=image.data;
    const distance=Math.hypot(p.dx,p.dy,p.dz)||1;
    const lx=-p.dx/distance,ly=-p.dy/distance,lz=-p.dz/distance;
    const air=parseInt(color.slice(1),16);
    for(let j=0,i=0;j<side;j++)for(let k=0;k<side;k++,i+=4){
      const a=(k+.5-mid)/mid,b=(j+.5-mid)/mid,d2=a*a+b*b;
      if(d2>=1)continue;
      const c=Math.sqrt(1-d2);
      const east=rotation.upright?b:a,south=rotation.upright?-a:b;
      const v=south*cp+c*sp,vx=east*cy+v*sy,vy=v*cy-east*sy,vz=c*cp-south*sp;
      const u=(Math.atan2(.4*vy+.9165*vz,vx)*256/TAU+256)&255;
      const latitude=clamp(64+Math.asin(.9165*vy-.4*vz)*256/TAU,0,127)|0;
      const index=(latitude*256+u)*4;
      const cosine=a*lx+b*ly+c*lz;
      const light=.12+.99*Math.sqrt(clamp(cosine+.08))+.17*c;
      const rim=(1-c)**3*(.48+.76*clamp(cosine+.15));
      const glow=texture[index+3]*(1.52-light*(body.type==="hive"?1.05:.45));
      pixels[i]=texture[index]*light+glow+rim*(air>>16);
      pixels[i+1]=texture[index+1]*light+glow*.55+rim*(air>>8&255);
      pixels[i+2]=texture[index+2]*light+glow*.19+rim*(air&255);
      pixels[i+3]=clamp((1-d2)*mid)*255;
    }
    buffer.putImageData(image,0,0);
    bloom(ctx,x,y,r*1.47,color);
    const ring=start=>{
      ctx.save();ctx.translate(x,y);ctx.rotate(-.26);
      for(let i=0;i<6;i++){
        ctx.strokeStyle=i===3?"#9f81645c":"#efc59caa";ctx.lineWidth=.4+r*.056;
        ctx.beginPath();ctx.ellipse(0,0,r*(1.22+i*.068),r*(.26+i*.018),0,start,start+Math.PI);ctx.stroke();
      }
      ctx.restore();
    };
    const gas=body.type==="gas";
    if(gas)ring(Math.PI);
    ctx.drawImage(buffer.canvas,0,0,side,side,x-r,y-r,r*2,r*2);
    circle(ctx,x,y,r,null,color+"83",.74);
    if(gas)ring(0);
  }

  // A cool veil and fine engraved lines mark worlds beyond sensor range.
  // Draw underneath the owner ring and reticle to keep navigation intact.
  function fog(ctx,{x,y,r}){
    ctx.save();ctx.translate(x,y);
    ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.clip();
    const veil=ctx.createLinearGradient(-r,-r,r,r);
    veil.addColorStop(0,"#9fbdcf8c");veil.addColorStop(.55,"#304258b8");veil.addColorStop(1,"#101729ce");
    ctx.fillStyle=veil;ctx.fillRect(-r,-r,2*r,2*r);
    ctx.beginPath();
    for(let i=-2*r;i<2*r;i+=Math.max(5,r/6)){
      ctx.moveTo(i-r,r);ctx.lineTo(i+r,-r);
    }
    ctx.strokeStyle="#b9e2ff47";ctx.lineWidth=1;ctx.stroke();
    ctx.restore();
  }
  function reticle(ctx,p,active,hover){
    const {x,y,r,body}=p,color=body.color||"#dcbb81",outer=r+4;
    if(body.color||active||hover)circle(ctx,x,y,outer,null,color,1.55);
    if(!active&&!hover)return;
    ctx.save();ctx.translate(x,y);
    const radius=outer+5;
    ctx.strokeStyle=active?"#ffe6a6":"#ffe6a6ae";ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=1.45;
    for(let i=0;i<4;i++){
      ctx.rotate(TAU/4);
      ctx.beginPath();ctx.arc(0,0,radius,-.53,.53);ctx.stroke();
      ctx.beginPath();ctx.moveTo(radius-2,0);ctx.lineTo(radius+4,-2.7);ctx.lineTo(radius+4,2.7);
      ctx.closePath();ctx.fill();
    }
    ctx.restore();
  }

  function orbit(ctx,project,r,z,scale){
    ctx.beginPath();
    for(let i=0;i<=96;i++){
      const a=i*TAU/96,p=project(r*Math.cos(a),r*Math.sin(a),z);
      ctx.lineTo(p.x,p.y);
    }
    ctx.lineWidth=.75;ctx.strokeStyle="#d3b37848";ctx.stroke();
    if(!scale)return;
    ctx.beginPath();
    for(let i=0;i<120;i++){
      const a=i*TAU/120,tick=(i%10?3:8)/scale;
      const p=project(r*Math.cos(a),r*Math.sin(a),z);
      const q=project((r+tick)*Math.cos(a),(r+tick)*Math.sin(a),z);
      ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);
    }
    ctx.strokeStyle="#ebc98a66";ctx.stroke();
  }
  function route(ctx,a,b,selected){
    const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
    if(d<a.r+b.r+18)return;
    const color=selected?"#ffd487":"#bba377";
    ctx.save();ctx.translate(a.x,a.y);ctx.rotate(Math.atan2(dy,dx));
    ctx.strokeStyle=color+(selected?"e8":"c6");ctx.lineWidth=selected?1.45:1;
    if(!selected)ctx.setLineDash([5,4]);
    ctx.beginPath();ctx.moveTo(a.r+8,0);ctx.lineTo(d-b.r-8,0);ctx.stroke();
    ctx.setLineDash([]);ctx.translate(d/2,0);ctx.rotate(TAU/8);
    ctx.fillStyle="#100e0c";ctx.fillRect(-2,-2,4,4);ctx.strokeRect(-2,-2,4,4);
    ctx.restore();
  }

  function vessel(ctx,x,y,color,size){
    ctx.save();ctx.translate(x,y);ctx.scale(size,size);
    ctx.shadowColor="#05050a";ctx.shadowBlur=3;
    ctx.fillStyle=color;ctx.strokeStyle="#141319";ctx.lineWidth=1.15;
    ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(3,-4);ctx.lineTo(3,-.5);
    ctx.lineTo(8,5);ctx.lineTo(4,5);ctx.lineTo(4,8);ctx.lineTo(-4,8);
    ctx.lineTo(-4,5);ctx.lineTo(-8,5);ctx.lineTo(-3,-.5);ctx.lineTo(-3,-4);
    ctx.closePath();ctx.fill();ctx.stroke();
    ctx.shadowBlur=0;ctx.fillStyle="#fff8dc";ctx.fillRect(-.6,-5,1.2,10);
    ctx.restore();
  }
  function overlap(a,b){
    return Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*
      Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
  }
  function garrisons(body){
    return body.garrisons?.length?body.garrisons:body.ground?[{color:body.color,units:body.ground}]:[];
  }
  const markers=body=>body.fog||typeof body.active==="boolean"?CampaignAtlas.markers(body):[];
  function caption(body){
    const troops=garrisons(body).reduce((n,g)=>n+g.units,0);
    const names=[body.name,...markers(body).map(m=>m.text)];
    if(troops)names.push(troops+(troops===1?" unit":" units")+" on the ground");
    for(const f of body.fleets||[])names.push(f.name+" · "+f.units+" aboard");
    return names.join("\n");
  }
  function counters(body,limit){
    const g=garrisons(body),f=body.fleets||[],extra=Math.max(0,g.length+f.length-limit);
    const ground=g.slice(0,Math.min(g.length,limit-Math.min(f.length,Math.floor(limit/2))));
    const badges=ground.map(t=>({color:t.color,n:t.units,ground:true}));
    for(const fleet of f.slice(0,limit-ground.length))badges.push({color:fleet.color,n:fleet.units});
    if(extra)badges.push({n:"+"+extra,more:true});
    return badges;
  }
  // A short salvo when an order is issued. A stationary impact point and
  // the red strike symbol remain until the combat bonus is spent or lost.
  function operations(ctx,p,impact){
    const {body,x,y,r}=p;
    if(!body.strike&&!body.convoys)return;
    ctx.save();
    if(body.convoys){
      const route=r+5;
      ctx.strokeStyle="#7acdff";ctx.lineWidth=1;
      ctx.beginPath();ctx.arc(x,y,route,1.97,2.92);ctx.stroke();
      for(let i=0;i<3;i++){
        const a=2.13+i*.35;
        circle(ctx,x+route*Math.cos(a),y+route*Math.sin(a),1+i*.52,"#acdeff","#0b1e34");
      }
    }
    if(body.strike){
      const t=impact?.id===body.id?clamp((performance.now()-impact.start)/820):1;
      const markX=x-r*.18,markY=y+r*.24;
      ctx.globalCompositeOperation="lighter";
      bloom(ctx,markX,markY,r*(.46+1.25*Math.sin(t*Math.PI)),"#ff411a");
      ctx.lineCap="round";
      for(let i=0;i<3;i++){
        const a=clamp((t-i*.12)*2.5);
        if(!a)continue;
        const px=markX+(i-1)*r*.24,py=markY+(i-1)*r*.14;
        ctx.strokeStyle="rgba(255,119,72,"+(.82-.54*a)+")";
        ctx.lineWidth=clamp(r*.05,1,2);
        ctx.beginPath();ctx.moveTo(px,py);
        ctx.lineTo(px+r*(1.32-a),py-r*(1.75-1.31*a));ctx.stroke();
        circle(ctx,px,py,clamp(r*.06,1.3,2.6),"#ffad4d");
      }
    }
    ctx.restore();
  }
  function labels(ctx,points,center,sunRadius,w,h,selected,hover){
    const small=w<600||h<420,tight=small&&points.length>=9;
    const compact=CampaignPieces.compact(points,w,h);
    const large=clamp(Math.round(Math.min(w,h)/55),14,18);
    const nameSize=tight?11:small?12:large,textSize=small?12:Math.min(16,large);
    const glyph=small?14:nameSize+3,step=glyph+(small?4:6);
    const font=`650 ${nameSize}px Cinzel, Georgia, serif`;
    const count=`700 ${textSize}px Source, sans-serif`;
    const obstacles=[{x:0,y:h-62,w:186,h:62},
      {x:center.x-sunRadius,y:center.y-sunRadius,w:sunRadius*2,h:sunRadius*2}];
    for(const p of points){
      const r=p.r+6;
      p.marks=markers(p.body);
      obstacles.push({x:p.x-r,y:p.y-r,w:r*2,h:r*2});
    }
    // Reserve the selected name first. Try all four cardinal directions and
    // diagonals before abbreviating a long label or omitting a crowded one.
    // Hover changes the ink, never the layout or the pieces beneath the mouse.
    const priority=p=>p.body.id===selected?5:
      p.body.strike||p.body.convoys||p.body.relic===true?3:
      p.body.fleets?.length||garrisons(p.body).length?2:p.marks.some(m=>m.key==="history")?1:0;
    const ordered=points.slice().sort((a,b)=>priority(b)-priority(a)||b.z-a.z);
    const result=[];
    for(const p of ordered){
      const {x,y,body}=p,active=body.id===selected,hot=active||body.id===hover;
      if(x<0||y<0||x>w||y>h)continue;
      const badges=compact&&!active&&body.tokens?.length?[]:counters(body,active&&w>350?4:tight?2:small?3:4);
      const marks=[];
      for(const mark of p.marks){
        if(mark.key==="convoy"||mark.key==="history"||mark.key==="probe")badges.push(mark);
        else marks.push(mark);
      }
      // A lone site and a single counter can share the second line on
      // phones, leaving the first line wide enough for the planet's name.
      if(small&&marks.length===1&&badges.length===1&&marks[0].key===body.site)
        badges.unshift({...marks.shift(),n:""});
      const markWidth=marks.length*step;
      ctx.font=count;
      let badgeWidth=0;
      for(const b of badges){
        b.w=ctx.measureText(b.n).width+(b.more?0:17);
        badgeWidth+=b.w+7;
      }
      ctx.font=font;
      const gap=p.r+(active?15:8),line=nameSize+5,height=line+(badges.length?textSize+5:0)+4;
      let best=null;
      const name=Array.from(body.name);
      for(const limit of [active?Math.min(w*.53,208):tight?68:small?96:168,54]){
        let title=body.name;
        while(name.length>2&&ctx.measureText(title).width>Math.max(36,limit-markWidth)){
          name.pop();title=name.join("")+"…";
        }
        const width=Math.ceil(Math.max(ctx.measureText(title).width+14+markWidth,badgeWidth+4));
        for(const [dx,dy] of [[0,1],[0,-1],[1,0],[-1,0],[1,1],[-1,1],[1,-1],[-1,-1]]){
          const d=dx&&dy?gap*.73:gap;
          const left=x+(width/2+d)*dx-width/2,top=y+(height/2+d)*dy-height/2;
          const box={x:Math.round(clamp(left,3,w-width-3)),y:Math.round(clamp(top,3,h-height-3)),w:width,h:height};
          let cost=Math.abs(left-box.x)+Math.abs(top-box.y)+(dx?dy?12:7:0);
          for(const b of obstacles)cost+=overlap(box,b)*3;
          if(!best||cost<best.cost)best={...box,cost,title};
          if(cost<1.1)break;
        }
        if(best.cost<28)break;
      }
      if(!active&&best.cost>best.w*best.h*.85){
        // Tight clusters can hide a label. Keep the clock on the planet
        // so the player can tap it to inspect the dated report.
        const history=badges.find(item=>item.key==="history");
        if(history){
          circle(ctx,x,y,9,"#14100def");
          CampaignAtlas.draw(ctx,"history",x,y,15,history.color);
        }
        continue;
      }
      const b=best;
      obstacles.push(b);p.label=b;
      result.push({b,badges,badgeWidth,hot,active,p,marks});
    }
    ctx.save();
    ctx.textAlign="center";ctx.textBaseline="middle";
    for(const {b,badges,badgeWidth,hot,active,p,marks} of result.reverse()){
      const cx=b.x+b.w/2,cy=b.y+nameSize/2+5;
      const tx=clamp(p.x,b.x,b.x+b.w),ty=clamp(p.y,b.y,b.y+b.h);
      const dx=tx-p.x,dy=ty-p.y,d=Math.hypot(dx,dy);
      if(d>p.r+4){
        ctx.beginPath();ctx.moveTo(tx,ty);
        ctx.lineTo(p.x+dx*(p.r+4)/d,p.y+dy*(p.r+4)/d);
        ctx.strokeStyle=active?"#ffe19d":"#dfc38994";ctx.lineWidth=.9;ctx.stroke();
      }
      ctx.fillStyle=hot?"#19150ef5":p.body.fog?"#0f1a29e8":"#060911cf";
      ctx.fillRect(b.x,b.y,b.w,b.h);
      if(hot){
        ctx.strokeStyle=active?"#dabb7a":"#ad9468";ctx.lineWidth=1;
        ctx.strokeRect(b.x+.5,b.y+.5,b.w-1,b.h-1);
      }
      ctx.font=font;ctx.fillStyle=hot?"#ffdfa2":p.body.fog?"#c0d7e6":"#fff4d9";
      const site=marks.length>0&&marks[0].key===p.body.site;
      const titleX=cx+(site?step:0)-marks.length*step/2;
      ctx.fillText(b.title,titleX,cy);
      const half=ctx.measureText(b.title).width/2;
      let right=titleX+half+step/2;
      for(const mark of marks){
        const left=mark.key===p.body.site;
        CampaignAtlas.draw(ctx,mark.key,left?titleX-half-step/2:right,cy,glyph,mark.color,mark.inactive);
        if(!left)right+=step;
      }
      let start=cx-(badgeWidth-7)/2;
      const base=b.y+b.h-textSize/2-5;
      ctx.font=count;
      for(const item of badges){
        const tint=item.color||"#d6c9a7";
        if(item.key)CampaignAtlas.draw(ctx,item.key,start+6,base,15,tint,item.inactive);
        else if(item.ground){
          ctx.fillStyle=tint;ctx.beginPath();ctx.moveTo(start,base-5);ctx.lineTo(start+11,base-5);
          ctx.lineTo(start+10,base+3);ctx.lineTo(start+5.5,base+6);ctx.lineTo(start+1,base+3);ctx.closePath();ctx.fill();
        }else if(!item.more)vessel(ctx,start+6,base,tint,.85);
        ctx.fillStyle=item.key==="history"||item.key==="probe"?tint:"#f6edda";
        ctx.fillText(item.n,start+item.w/2+(item.more?0:8),base);
        start+=item.w+7;
      }
    }
    ctx.restore();
  }

  // Opening the order panel or editing a world can remount the same system.
  // Reuse only the latest seed's sky and up to twelve surface textures.
  let cache;
  function mount(canvas,onSelect,orders){
    const ctx=canvas.getContext("2d",{alpha:false});
    if(!ctx){
      const skip=()=>{};
      return {update:skip,zoom:skip,focus:skip,destroy:skip,reset:skip,preview:skip,target:()=>null};
    }
    const abort=new AbortController(),pointers=new Map();
    const buffer=layer(196,196).getContext("2d");
    const oldStyle=canvas.style.cssText,oldTab=canvas.getAttribute("tabindex");
    const oldLabel=canvas.getAttribute("aria-label"),oldTitle=canvas.title;
    canvas.style.touchAction="none";canvas.style.cursor="grab";canvas.tabIndex=0;
    let w,h,dpr,model,points=[],skyImage,starfield,textures,hover,frame=0;
    let yaw,pitch,magnification,panX,panY,dragged=false,centered;
    let flight,impact,pieces=[],hoverPiece;
    const command=CampaignPieces.commands(canvas,orders,hit,redraw,abort.signal);
    function travel(from,to,color){
      if(matchMedia("(prefers-reduced-motion: reduce)").matches||
        model?.worlds.some(w=>w.fog&&(w.id===from||w.id===to)))return;
      flight={from,to,color,start:performance.now()};
      redraw();
    }
    function redraw(){
      if(!frame&&!abort.signal.aborted&&model&&canvas.isConnected)
        frame=requestAnimationFrame(draw);
    }
    function reset(){
      command.cancel();
      yaw=defaultYaw;pitch=0;magnification=1;panX=panY=0;centered=null;
      redraw();
    }
    reset();
    function update(next){
      command.clear();
      // Clean before both hit testing and layout. A hidden counter must not
      // change a label's size, priority, tooltip or accessible description.
      if(next.worlds.some(w=>w.fog)){
        next={...next,worlds:next.worlds.map(w=>w.fog?{...w,ground:0,garrisons:[],fleets:[],tokens:[],
          strike:false,relic:false,convoys:0,active:undefined}:w)};
        if(impact&&next.worlds.some(w=>w.fog&&w.id===impact.id))impact=null;
      }
      if(!model||model.seed!==next.seed){
        reset();impact=null;flight=null;
      }else{
        const target=next.worlds.find(w=>w.strike&&!model.worlds.some(old=>old.id===w.id&&old.strike));
        if(target&&!matchMedia("(prefers-reduced-motion: reduce)").matches)
          impact={id:target.id,start:performance.now()};
      }
      if(model?.selected!==next.selected)centered=null;
      pieces=[];hoverPiece=null;
      model=next;
      const current=model.worlds.find(b=>b.id===model.selected);
      const hovered=model.worlds.find(b=>b.id===hover);
      canvas.title=hovered?caption(hovered):oldTitle;
      canvas.setAttribute("aria-label",(oldLabel||"Star system. Arrow keys rotate.")+
        " Shift and arrows pan, plus and minus zoom, Home resets."+(current?" "+caption(current):"")+
        (current?.tokens?.length?"\nInspect individual units in Orders.":""));
      redraw();
    }
    function view(yaw,pitch){
      const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
      const upright=h>w*1.3;
      function rotatePoint(x,y,z){
        const side=x*sy+y*cy;
        const east=x*cy-y*sy,south=side*cp-z*sp,dz=side*sp+z*cp;
        return {dx:upright?-south:east,dy:upright?east:south,dz,perspective:4/(4-dz)};
      }
      return {cy,sy,cp,sp,upright,rotatePoint};
    }
    const tilt=()=>defaultPitch+clamp((Math.max(w/h,h/w)-1.35)*.39,0,.43);
    function projectScene(){
      const initial=view(defaultYaw,tilt()),camera=view(yaw,clamp(tilt()+pitch,-1.13,1.13));
      const small=w<600||h<420;
      const size=clamp(Math.min(w,h*1.28)*.038,10,40)*(model.worlds.length>8?.78:1);
      const mx=Math.max(size+16,small?30:52),my=size+(small?11:18);
      const bottom=small?36:24;
      const outer=Math.max(.65,...model.worlds.map(b=>Math.hypot(b.x,b.y)));
      // Fit once at the default orientation, including the area occupied by
      // map controls. Rotating must never change the user's magnification.
      const bodySize=(body,i)=>size*(body.type==="gas"?1.18:.85+.04*(i*7%6));
      const minor=outer*initial.cp*1.05+.073;
      let fit=Math.min((w/2-mx)/(initial.upright?minor:outer),
        (h/2-my-bottom/2)/(initial.upright?outer:minor));
      model.worlds.forEach((b,i)=>{
        const {dx,dy,perspective}=initial.rotatePoint(b.x,b.y,b.z);
        const edge=bodySize(b,i)*perspective+9;
        if(dx)fit=Math.min(fit,(w/2-edge)/Math.abs(dx*perspective));
        if(!dy)return;
        const controls=dy>0&&w/2+dx*perspective*fit-edge<182;
        const space=dy>0?(h+bottom)/2-(controls?56:0):(h-bottom)/2;
        fit=Math.min(fit,(space-edge)/Math.abs(dy*perspective));
      });
      fit=Math.max(28,fit);
      const scale=fit*magnification,cx=w/2+panX,cy0=h/2-bottom/2+panY;
      const project=(x,y,z)=>{
        const {dx,dy,dz,perspective}=camera.rotatePoint(x,y,z);
        return {x:cx+dx*scale*perspective,y:cy0+dy*scale*perspective,z:dz,dx,dy,dz,perspective};
      };
      const boost=Math.pow(magnification,.71),radius=size*boost;
      points=model.worlds.map((body,i)=>{
        const p=project(body.x,body.y,body.z);
        p.body=body;p.index=i;
        p.r=bodySize(body,i)*boost*p.perspective;
        return p;
      }).sort((a,b)=>a.z-b.z);
      return {...camera,project,scale,outer,center:project(0,0,0),radius,bottom};
    }
    function background(){
      if(h>w*1.3){
        ctx.save();ctx.translate(w,0);ctx.rotate(TAU/4);
        ctx.drawImage(skyImage,0,0,h,w);ctx.restore();
      }else ctx.drawImage(skyImage,0,0,w,h);
      const count=Math.min(starfield.length,400+w*h/242);
      for(let i=0;i<count;i++){
        const star=starfield[i],depth=star.a**3;
        const x=((star.x-yaw*.014+panX*.05/w)%1+1)%1*w,y=((star.y+pitch*.022+panY*.05/h)%1+1)%1*h;
        const radius=.3+depth*.76;
        ctx.globalAlpha=.22+depth*.73;
        circle(ctx,x,y,radius,star.warm?"#ffddad":"#daeeff");
        if(i%127===0){
          ctx.globalAlpha=.7;
          bloom(ctx,x,y,4+radius*5,star.warm?"#f6c068":"#86beff");
          ctx.fillStyle="#fff6d4";ctx.fillRect(x-4,y-.35,8,.7);ctx.fillRect(x-.35,y-4,.7,8);
        }
      }
      ctx.globalAlpha=1;
    }
    function draw(){
      frame=0;
      const rect=canvas.getBoundingClientRect();
      if(!model||!rect.width||!rect.height)return;
      if(command.repaint(rect.width,rect.height))return;
      if(w!==rect.width||h!==rect.height){
        if(w&&h){
          if((h>w*1.3)!==(rect.height>rect.width*1.3))panX=panY=0;
          else{panX*=rect.width/w;panY*=rect.height/h;}
        }
        w=rect.width;h=rect.height;
        if(centered!=null)focus(centered);
      }
      if(!cache||cache.seed!==model.seed){
        const rnd=random(model.seed);
        const field=Array.from({length:4300},()=>({x:rnd(),y:rnd(),a:rnd(),warm:rnd()>.55}));
        cache={seed:model.seed,starfield:field,skyImage:sky(model.seed),textures:new Map()};
      }
      ({starfield,skyImage,textures}=cache);
      dpr=Math.min(2,window.devicePixelRatio||1,Math.sqrt(6000000/(w*h)));
      if(canvas.width!==Math.round(w*dpr))canvas.width=Math.round(w*dpr);
      if(canvas.height!==Math.round(h*dpr))canvas.height=Math.round(h*dpr);
      ctx.setTransform(dpr,0,0,dpr,0,0);
      const scene=projectScene(),{project,outer,scale,center,radius}=scene;
      const positions=new Map(points.map(p=>[p.body.id,p]));
      background();
      orbit(ctx,project,outer*1.08,0,scale);
      for(const f of [.37,.66,.89])orbit(ctx,project,outer*f,0);
      for(const [from,to] of model.links){
        const a=positions.get(from),b=positions.get(to);
        if(a&&b)route(ctx,a,b,model.selected===from||model.selected===to);
      }
      const sunRadius=radius*.98;
      const light=()=>sun(ctx,center,sunRadius,stars[model.star]||stars.gold,model.seed);
      let behind=true;
      const used=new Set();
      for(const p of points){
        const {body,index,r,x,y}=p;
        if(behind&&p.z>=0){light();behind=false;}
        const key=index+"."+body.type;used.add(key);
        if(x<-r-30||y<-r-30||x>w+r+30||y>h+r+30)continue;
        if(!textures.has(key))textures.set(key,surface(model.seed+index*3547,body.type));
        planet(ctx,buffer,p,textures.get(key),scene,dpr);
        if(body.fog)fog(ctx,p);
        reticle(ctx,p,body.id===model.selected||model.destinations?.includes(body.id),body.id===hover);
        operations(ctx,p,impact);
      }
      if(behind)light();
      for(const key of textures.keys())if(!used.has(key))textures.delete(key);
      labels(ctx,points,center,sunRadius,w,h,model.selected,hover);
      pieces=CampaignPieces.draw(ctx,points,w,h,model.selected,hoverPiece,{x:center.x,y:center.y,r:sunRadius});
      if(impact){
        if(performance.now()-impact.start<820)redraw();else impact=null;
      }
      if(flight){
        const a=positions.get(flight.from),b=positions.get(flight.to);
        const time=clamp((performance.now()-flight.start)/940);
        if(!a||!b||a.body.fog||b.body.fog||time>=1){flight=null;redraw();return;}
        const t=time*time*(3-2*time),dx=b.x-a.x,dy=b.y-a.y;
        ctx.save();ctx.translate(a.x+t*dx,a.y+t*dy);ctx.rotate(Math.atan2(dy,dx)+TAU/4);
        ctx.globalAlpha=Math.min(1,(1-time)*5,time*5);
        bloom(ctx,0,12,23,flight.color);
        ctx.strokeStyle=flight.color;ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(0,7);ctx.lineTo(0,Math.min(42,Math.hypot(dx,dy)*t));ctx.stroke();
        vessel(ctx,0,0,flight.color,1.5);ctx.restore();
        redraw();
      }
      command.paint(ctx,points,pieces,w,h);
    }
    function translate(x,y){
      command.cancel();
      centered=null;
      const limit=Math.max(w,h)*magnification*.6;
      panX=clamp(panX+x,-limit,limit);panY=clamp(panY+y,-limit,limit);
      redraw();
    }
    function zoom(factor,anchor){
      if(!w||!h||!(factor>0))return;
      const target=clamp(magnification*factor,.55,5),ratio=target/magnification;
      magnification=target;
      const cy=h/2-(w<600||h<420?18:12);
      translate((panX+w/2-(anchor?.x??w/2))*(ratio-1),(panY+cy-(anchor?.y??cy))*(ratio-1));
    }
    function focus(id){
      if(!model)return;
      if(!model.worlds.some(b=>b.id===id))return;
      if(!w||!h){centered=id;redraw();return;}
      if(magnification<1.5)magnification=1.5;
      const scene=projectScene(),target=points.find(p=>p.body.id===id);
      if(target)translate(w/2-target.x,(h-scene.bottom)/2-target.y);
      centered=id;
    }
    function rotate(dx,dy){
      command.cancel();
      centered=null;yaw+=dx;pitch=clamp(tilt()+pitch+dy,-1.13,1.13)-tilt();redraw();
    }
    function hit(pos){
      const {x,y}=pos,piece=CampaignPieces.hit(pieces,pos);
      if(piece)return piece;
      let closest=null,distance=Infinity;
      for(let i=points.length-1;i>=0;i--){
        const p=points[i],b=p.label;
        if(b&&x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h)return p.body;
        const d=Math.hypot(x-p.x,y-p.y);
        if(d<Math.max(24,p.r+9)&&d<distance){closest=p.body;distance=d;}
      }
      return distance<16?closest:CampaignPieces.hit(pieces,pos,true)||closest;
    }
    function cursor(e){
      const rect=canvas.getBoundingClientRect();
      return {x:e.clientX-rect.left,y:e.clientY-rect.top};
    }
    function highlight(body){
      command.hover(body);
      if(hover===body?.id&&hoverPiece?.token===body?.token&&canvas.style.cursor!=="grabbing")return;
      hover=body?.id;
      hoverPiece=body?.token?body:null;
      // Pointer events can arrive between a sight update and the next
      // animation frame. Read current orders, never the old hit target.
      const current=model?.worlds.find(w=>w.id===hover);
      canvas.title=hoverPiece?.title||(current?caption(current):oldTitle);
      canvas.style.cursor=body?"pointer":"grab";redraw();
    }
    function on(name,fn){
      canvas.addEventListener(name,fn,{signal:abort.signal,passive:false});
    }
    // Selection runs on pointerup. Suppress the compatibility click which
    // would otherwise land on a picker or order opened under the finger.
    on("touchstart",e=>{if(e.cancelable)e.preventDefault();});
    on("pointerdown",e=>{
      if(!model||e.button===1)return;
      canvas.setPointerCapture(e.pointerId);
      const point=cursor(e);
      pointers.set(e.pointerId,point);dragged=pointers.size>1;
      if(dragged)command.cancel();
      else command.press(e.button===0&&!e.shiftKey?point:null);
      canvas.style.cursor="grabbing";
    });
    on("pointermove",e=>{
      const prev=pointers.get(e.pointerId),current=cursor(e);
      if(!prev){
        if(e.pointerType==="mouse")highlight(command.resolve(current));
        return;
      }
      const dx=current.x-prev.x,dy=current.y-prev.y;
      if(!dragged&&Math.hypot(dx,dy)<5)return;
      dragged=true;
      pointers.set(e.pointerId,current);
      if(pointers.size===1&&command.move(current))return;
      if(pointers.size>1){
        const other=[...pointers.values()].find(p=>p!==current);
        const before=Math.hypot(other.x-prev.x,other.y-prev.y);
        const after=Math.hypot(other.x-current.x,other.y-current.y);
        if(before>2&&after>2)zoom(after/before,{x:(other.x+prev.x)/2,y:(other.y+prev.y)/2});
        translate(dx/2,dy/2);
      }else if(e.shiftKey||e.buttons===2)translate(dx,dy);
      else rotate(dx*.008,dy*.008);
    });
    function release(e){
      if(!pointers.delete(e.pointerId))return;
      canvas.style.cursor="grab";
      if(command.release(cursor(e),e.type==="pointerup"&&e.button===0))return;
      if(e.type!=="pointerup"||dragged||e.button!==0)return;
      const b=command.resolve(cursor(e));
      if(b)onSelect(b.id,b.token);
    }
    on("pointerup",release);on("pointercancel",release);on("lostpointercapture",release);
    on("pointerleave",()=>highlight(null));
    on("contextmenu",e=>e.preventDefault());
    on("wheel",e=>{
      e.preventDefault();
      zoom(Math.exp(clamp(-e.deltaY*(e.deltaMode===1?.036:.00155),-.6,.6)),cursor(e));
    });
    on("keydown",e=>{
      if(e.metaKey||e.ctrlKey||e.altKey)return;
      const x=Number(e.key==="ArrowRight")-Number(e.key==="ArrowLeft");
      const y=Number(e.key==="ArrowDown")-Number(e.key==="ArrowUp");
      if(x||y)e.shiftKey?translate(x*28,y*28):rotate(x*.14,y*.14);
      else if(e.key==="+"||e.key==="=")zoom(1.25);
      else if(e.key==="-")zoom(.8);
      else if(e.key==="Home"||e.key==="0")reset();
      else return;
      e.preventDefault();e.stopPropagation();
    });
    on("contextrestored",redraw);
    const resize=new ResizeObserver(redraw);
    resize.observe(canvas);
    document.fonts?.load("650 14px Cinzel").then(redraw,redraw);
    function destroy(){
      abort.abort();resize.disconnect();
      command.clear();
      cancelAnimationFrame(frame);
      canvas.style.cssText=oldStyle;canvas.title=oldTitle;
      for(const [key,value] of [["tabindex",oldTab],["aria-label",oldLabel]]){
        if(value===null)canvas.removeAttribute(key);else canvas.setAttribute(key,value);
      }
      pointers.clear();model=null;
    }
    return {update,zoom,reset,focus,destroy,travel,preview:command.preview,target:command.target};
  }
  return {mount};
})();
