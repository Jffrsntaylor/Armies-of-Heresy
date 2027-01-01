"use strict";

// A local, seeded pen-and-wash atlas. Only the paper, terrain and roads
// are cached. Every banner, counter and sighting comes from the current view.
const CampaignRealm=(()=>{
  const tau=2*Math.PI,ink="#3a251b",brown="#704227",gold="#edc47a";
  const terrain=CampaignData.terrain;
  const seasons={
    gold:{land:[230,200,142],sea:[102,142,144],wood:[119,132,73],pine:"#344c32",leaf:"#718343",rock:"#85725b"},
    white:{land:[233,216,165],sea:[98,158,158],wood:[135,157,82],pine:"#355443",leaf:"#8d9b51",rock:"#877664"},
    red:{land:[231,180,114],sea:[102,134,139],wood:[174,111,60],pine:"#5a3e2c",leaf:"#b8602a",rock:"#865539"},
    blue:{land:[220,222,205],sea:[111,142,164],wood:[154,170,157],pine:"#465960",leaf:"#829187",rock:"#627381"}
  };
  const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
  function random(seed){
    let x=seed>>>0;
    return ()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296);
  }
  function canvas(w,h){
    const el=document.createElement("canvas");
    el.width=Math.round(w);el.height=Math.round(h);return el;
  }
  function paint(c,fill,stroke,width){
    if(fill){c.fillStyle=fill;c.fill();}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width||1;c.stroke();}
  }
  function path(c,points,fill,stroke,width){
    c.beginPath();c.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    if(fill)c.closePath();
    paint(c,fill,stroke,width);
  }
  const line=(c,pts,color=ink,width=1)=>path(c,pts,null,color,width);
  function oval(c,x,y,rx,ry,fill,stroke,width){
    c.beginPath();c.ellipse(x,y,rx,ry,0,0,tau);paint(c,fill,stroke,width);
  }
  function wash(c,x,y,r,color){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,"transparent");
    c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
  }
  function noise(seed){
    const rand=random(seed),table=Float32Array.from({length:65536},()=>rand()-.5);
    return (x,y)=>{
      const i=Math.floor(x),j=Math.floor(y),a=i&255,b=(i+1)&255,c=(j&255)<<8,d=((j+1)&255)<<8;
      x-=i;y-=j;x=x*x*(3-2*x);y=y*y*(3-2*y);
      return (1-y)*(table[c+a]*(1-x)+table[c+b]*x)+y*(table[d+a]*(1-x)+table[d+b]*x);
    };
  }

  // The ink follows a fractal coastline. The settlements push out local
  // headlands so even an imported layout always has dry foundations.
  function paper(c,W,H,nodes,seed,pal){
    const n=noise(seed^733),rand=random(seed+89),sw=c.canvas.width,sh=c.canvas.height;
    const rw=Math.round(W*.65),rh=Math.round(H*.65),pitch=rw+1;
    const land=new Float32Array(pitch*(rh+1)),tint=new Float32Array(land.length);
    for(let j=0;j<=rh;j++)for(let i=0;i<=rw;i++){
      const x=i/rw,y=j/rh,k=j*pitch+i;
      const a=Math.abs((x-.51)*1.9),b=Math.abs((y-.49)*1.92);
      let h=.18*(1-a*a*a-b*b*b)+.17*n(x*4,y*4)+.068*n(x*10,y*10)+.029*n(x*25,y*25)+.012*n(x*80,y*80);
      h-=.082*Math.max(0,(y-.5)*2)+.11*Math.max(0,(.25-x)*4);
      for(const p of nodes){
        const dx=(x-p.u)*W,dy=(y-p.v)*H;
        if(Math.abs(dx)<150&&Math.abs(dy)<150)h=Math.max(h,.086-(dx*dx+dy*dy)*.000006);
      }
      land[k]=h;
      tint[k]=.58*n(30+x*6,y*7)+.31*n(x*20,y*20)+.11*n(x*75,y*75);
    }
    const sheet=c.createImageData(sw,sh),data=sheet.data;
    for(let j=0;j<sh;j++){
      const y=j/sh,iy=Math.floor(y*rh),dy=y*rh-iy;
      for(let i=0;i<sw;i++){
        const x=i/sw,ix=Math.floor(x*rw),dx=x*rw-ix,k=iy*pitch+ix;
        const h=((1-dx)*land[k]+dx*land[k+1])*(1-dy)+((1-dx)*land[k+pitch]+dx*land[k+pitch+1])*dy+(rand()-.5)*.0022;
        const t=tint[k],coast=h<0,base=coast?pal.sea:pal.land;
        const forest=coast?0:clamp((t-.04)*2.9)*.68;
        const edge=Math.max(0,1-14*Math.min(x,1-x,y,1-y));
        const grain=(rand()+rand()-1)*26;
        let shade=grain-44*edge*edge+26*t;
        if(coast)shade+=clamp((h+.12)*8)*39;
        if(h>-.003&&h<.002)shade-=77;
        else if(h>0&&h<.009)shade+=(-.009+h)*2700;
        else if(Math.abs(h+.014)<.0017||Math.abs(h+.03)<.00135||Math.abs(h+.049)<.001)shade-=32;
        const pos=(j*sw+i)*4;
        for(let m=0;m<3;m++)data[pos+m]=base[m]*(1-forest)+pal.wood[m]*forest+shade-(coast?0:m*edge*5);
        data[pos+3]=255;
      }
    }
    c.putImageData(sheet,0,0);
    return (x,y)=>land[Math.round(y/H*rh)*pitch+Math.round(x/W*rw)]||0;
  }

  function fir(c,x,y,h,pal,rand){
    const w=h*(.26+rand()*.11);
    oval(c,x+w*.24,y,w*1.24,h*.094,"#49371944");
    line(c,[x,y,x,y-h*.42],ink,h*.08);
    const points=[x,y-h,x-w*.65,y-h*.58,x-w*.34,y-h*.62,x-w*.86,y-h*.33,x-w*.55,y-h*.4,
      x-w,y-h*.14,x,y-h*.2,x+w,y-h*.1,x+w*.55,y-h*.38,x+w*.82,y-h*.32,x+w*.32,y-h*.66,x+w*.56,y-h*.61];
    path(c,points,pal.pine,"#382b1a",.75);
    path(c,[x,y-h,x-w*.65,y-h*.58,x-w*.34,y-h*.62,x-w*.86,y-h*.33,x-w*.5,y-h*.4,x-w,y-h*.14,x,y-h*.39],
      pal===seasons.blue?"#e6e9e0":rand()<.5?pal.leaf:"#c6b779");
  }
  function oak(c,x,y,h,pal,rand){
    const w=h*.45;
    oval(c,x+w*.2,y,w*1.18,w*.22,"#45331152");
    line(c,[x,y,x,y-h*.5],brown,.14*h);
    c.beginPath();
    for(let j=0;j<26;j++){
      const a=tau*j/26,r=w*(.75+rand()*.35);
      c.lineTo(x+Math.cos(a)*r,y-h*.6+Math.sin(a)*r);
    }
    c.closePath();paint(c,pal.leaf,ink,.9);
    oval(c,x-w*.27,y-h*.76,w*.63,w*.56,pal===seasons.blue?"#dce6e0":"#e4cb7b8c");
    for(let j=0;j<4;j++)line(c,[x+w*j*.17,y-h*.32,x+w*(j+2)*.17,y-h*.55],pal.pine,1);
  }
  function peak(c,x,y,h,pal,rand,snow){
    const w=h*(.78+.27*rand()),s=x+(rand()-.5)*w*.38;
    const left=[x-w,y,x-w*.65,y-h*.36,x-w*.48,y-h*.42,x-w*.33,y-h*.7,s,y-h];
    const right=[x+w*.29,y-h*.66,x+w*.56,y-h*.5,x+w*.64,y-h*.32,x+w,y];
    const ridge=[x-w*.03,y-h*.63,x+w*.12,y-h*.45,x-w*.13,y-h*.11];
    path(c,[...left,...right],pal===seasons.blue?"#eeeae1":"#d6bf96");
    path(c,[s,y-h,...right,x+w*.44,y-h*.09,x+w*.26,y-h*.03,...ridge.slice(-2),...ridge.slice(2,4),...ridge.slice(0,2)],pal.rock);
    line(c,[...left,...right],ink,1.3);
    line(c,[s,y-h,...ridge],brown,.9);
    for(let i=0;i<13;i++){
      const t=(i+1)/15,dx=w*t*.74,dy=h*(1-t)*.9;
      line(c,[s+dx,y-dy,s+dx-w*.05,y-dy*.67,x+dx+w*.035,y-dy*.23],i%4===0?"#dac296b5":"#39281ac7",.8);
    }
    for(let i=0;i<9;i++){
      const t=rand()*.7,r=x-w*(t+.09),z=y-h*(.08+rand()*.8)*(1-t);
      line(c,[r,z,r-w*.12,z+h*.12],brown,.7);
    }
    if(snow)path(c,[s,y-h,x-w*.33,y-h*.7,x-w*.46,y-h*.48,s-w*.07,y-h*.74,s+w*.03,y-h*.6,s+w*.09,y-h*.79,
      x+w*.32,y-h*.58,x+w*.29,y-h*.66],"#f5eede","#755942",.65);
    for(let i=0;i<18;i++){
      const a=x+(rand()-.5)*w*2.2,b=y+rand()*5;
      line(c,[a,b,a+rand()*w*.23,b-1],"#70502f8f",.7);
    }
  }
  // Tapered ribbons of pigment, broken up by a narrow line of white water.
  function river(c,pts){
    for(const [width,color] of [[1.35,"#4e4a32"],[1,"#52838a"],[.5,"#a3c4ae"]]){
      for(let i=1;i<pts.length;i++){
        const [x,y]=pts[i-1],[u,v,w]=pts[i];
        line(c,[x,y,u,v],color,Math.max(.85,width*w));
      }
    }
  }
  function water(c,W,H,nodes,rand){
    const riverland=nodes.find(p=>p.type==="ocean");
    const stream=[],phase=rand()*tau;
    const outlet=riverland?.u||.34;
    const top=outlet<.5?.59:.41;
    for(let i=0;i<=108;i++){
      const t=i/108,meander=.035*Math.sin(phase+t*15)+.013*Math.sin(t*46)+(.5-rand())*.009;
      stream.push([W*(top+(outlet-top)*Math.min(1,t*1.3)+meander),H*(.26+.76*t),1.6+t*t*9]);
    }
    const fork=stream[55],branch=[];
    for(let i=0;i<=40;i++){
      const t=i/40;
      branch.push([fork[0]+(1-t)*(outlet<.5?.4:-.36)*W,fork[1]+(1-t)*(.16+.05*Math.sin(t*14)+.018*rand())*H,1.6+t*3]);
    }
    river(c,branch);river(c,stream);
  }


  function roads(model,nodes,W,H){
    const rand=random(model.seed+83);
    const at=id=>nodes.find(p=>p.id===id);
    const paths=[];
    for(const [from,to] of model.links){
      const a=at(from),b=at(to);
      if(!a||!b)continue;
      const x=a.u*W,y=a.v*H,dx=(b.u-a.u)*W,dy=(b.v-a.v)*H;
      const d=Math.max(1,Math.hypot(dx,dy)),steps=Math.max(8,Math.round(d/12)),points=[];
      const swing=(rand()-.5)*Math.min(120,d*.4),phase=rand()*tau;
      for(let i=0;i<=steps;i++){
        const t=i/steps,wave=Math.sin(Math.PI*t)*(swing+Math.sin(phase+t*11)*13+Math.sin(23*t)*5+rand()*5);
        points.push(x+t*dx-dy*wave/d,y+t*dy+dx*wave/d);
      }
      paths.push({from,to,points});
    }
    return paths;
  }

  // Narrow strips of ploughed ground and tiny engraved whitecaps break
  // up the empty areas without adding any new game pieces to the chart.
  function details(c,W,H,land,nodes,seed){
    const rand=random(seed+531);
    for(const p of nodes){
      for(let i=0;i<8;i++){
        const angle=rand()*tau,d=55+rand()*89,x=p.u*W+d*Math.cos(angle),y=p.v*H+d*Math.sin(angle);
        if(land(x,y)<.024||x<45||x>W-45||y<30||y>H-30)continue;
        c.save();c.translate(x,y);c.rotate(rand()*1.15-.6);
        const k=rand()*.72+.5;c.scale(k,k);
        const n=1+Math.floor(rand()*3);
        for(let j=0;j<n;j++){
          c.translate(16,-2);
          const h=rand()*14+11;
          path(c,[-8,-h,11,-h+1,4,7,-12,9],j%2?"#ab83382f":"#7e802931","#614a2a59",.85);
          for(let i=-5;i<10;i+=3.3)line(c,[i,-h+3,i-5,6],"#76533168",.8);
        }
        c.restore();
      }
    }
    for(let i=0;i<110;i++){
      const x=rand()*W,y=rand()*H;
      if(land(x,y)>-.046)continue;
      for(let j=0;j<3;j++){
        const a=x+j*9,b=y+rand()*9;
        c.beginPath();c.moveTo(a,b);
        c.quadraticCurveTo(a+2,b-1,a+4,b+2);c.quadraticCurveTo(a+6,b-2,a+10,b-1);
        paint(c,null,"#46301ab3",.98);
      }
    }
  }
  function landscape(model,nodes,W,H,ratio){
    const image=canvas(W*ratio,H*ratio),c=image.getContext("2d",{alpha:false});
    c.scale(image.width/W,image.height/H);
    c.lineCap=c.lineJoin="round";
    const pal=seasons[model.star]||seasons.gold,rand=random(model.seed+217);
    const land=paper(c,W,H,nodes,model.seed,pal);
    const free=(x,y,r)=>x>4&&y>4&&x<W-4&&y<H-4&&land(x,y)>.006&&
      !nodes.some(p=>Math.hypot(p.u*W-x,p.v*H-y)<r);
    for(let i=0;i<3800;i++){
      const x=W*rand(),y=H*rand(),d=land(x,y);
      if(d<-.018){
        const k=3+rand()*5;
        line(c,[x-k,y,x-k*.42,y+1,x,y-1,x+k*.45,y+.6,x+k,y],i%2?"#513f3055":"#e9e1ba82",.9);
      }else if(d>.02){
        if(i%7===0)line(c,[x-2,y-3,x,y,x+1,y-4,x+1,y,x+4,y-2],"#62462068",.8);
        else line(c,[x,y,x+rand()*6,y-.5],"#6a4a2d44",.8);
      }
    }
    details(c,W,H,land,nodes,model.seed);
    const shapes=[];
    function range(cx,cy,length,count,snow=false){
      for(let j=0;j<count;j++){
        const t=rand()-.5,x=cx+length*t+rand()*22,y=cy+(rand()-.5)*95+length*t*.32;
        const h=(38+rand()*50)*(1-.73*Math.abs(t));
        if(free(x,y,58))shapes.push({x,y,h,peak:true,snow:snow||h>57});
      }
    }
    function grove(cx,cy,count,pines){
      const r=Math.min(89,13*Math.sqrt(count));
      if(land(cx,cy)>.02)wash(c,cx,cy,r*1.35,pal.pine+"66");
      for(let j=0;j<count;j++){
        const a=rand()*tau,d=Math.sqrt(rand())*r,x=cx+Math.cos(a)*d,y=cy+Math.sin(a)*d*.68;
        if(free(x,y,40))shapes.push({x,y,h:9+rand()*14,fir:pines||rand()<.5});
      }
    }
    for(let i=0;i<27;i++)grove(rand()*W,rand()*H,12+rand()*26,rand()<.5);
    range(W*.5,H*.35,W*.44,25,true);
    range(W*.44,H*.72,W*.28,12);
    for(const p of nodes){
      const x=p.u*W,y=p.v*H;
      if(p.type==="garden")grove(x,y,74,false);
      if(p.type==="ice"||p.type==="forge")range(x,y+6,236,11,p.type==="ice");
      if(p.type==="volcanic"||p.type==="desert"){
        wash(c,x,y,125,p.type==="volcanic"?"#b04b26ab":"#c5963c88");
        for(let i=0;i<25;i++){
          const x0=x+(rand()-.5)*157,y0=y+(rand()-.5)*105;
          line(c,[x0-7,y0,x0-1,y0-3,x0+14,y0+1],"#7e442f99",1.15);
        }
      }
      if(p.type==="gas"||p.type==="ocean"){
        for(let i=0;i<28;i++){
          const a=x+(rand()-.5)*178,b=y+(rand()-.5)*100;
          oval(c,a,b,rand()*18+5,rand()*3.5,"#70928a8a","#52625191",.7);
          if(p.type==="gas")line(c,[a-3,b-4,a,b,a,b-9,a,b,a+5,b-6],"#505530",1.3);
        }
      }
    }
    water(c,W,H,nodes,rand);
    for(let i=0;i<9;i++)grove(rand()*W,rand()*H,6+rand()*11,false);
    for(const s of shapes.sort((a,b)=>a.y-b.y)){
      if(s.peak)peak(c,s.x,s.y,s.h,pal,rand,s.snow||pal===seasons.blue);
      else (s.fir?fir:oak)(c,s.x,s.y,s.h,pal,rand);
    }
    const tracks=roads(model,nodes,W,H);
    for(const {points} of tracks){
      line(c,points,"#f3d59786",10);
      line(c,points,"#573118",6);
      line(c,points,"#e1b56c",4.2);
      c.setLineDash([4,6]);line(c,points,"#512d17",1.6);c.setLineDash([]);
    }
    // Old paper grain overlays the pen strokes as well as the wash.
    const tile=canvas(180,180),grain=tile.getContext("2d"),specks=grain.createImageData(180,180);
    for(let i=0;i<specks.data.length;i+=4){
      const v=rand()>.57?255:32;
      specks.data[i]=specks.data[i+1]=specks.data[i+2]=v;specks.data[i+3]=rand()*24;
    }
    grain.putImageData(specks,0,0);
    c.fillStyle=c.createPattern(tile,"repeat");c.fillRect(0,0,W,H);
    return {image,tracks};
  }

  function compass(c,x,y,r){
    c.save();c.translate(x,y);c.scale(r/50,r/50);
    oval(c,0,0,42,42,"#f4d49799",brown,1);
    for(const n of [33,37,40])oval(c,0,0,n,n,null,brown,.8);
    for(let i=0;i<64;i++){
      c.rotate(tau/64);
      line(c,[0,-37,0,i%4?-39:-42],brown,1);
    }
    for(const reach of [31,48]){
      c.rotate(tau/8);
      for(let i=0;i<4;i++){
        c.rotate(tau/4);
        path(c,[-7,-7,0,-reach,7,-7,0,0],reach===31?"#643921":"#913522",ink,1.3);
        path(c,[0,0,0,-reach,7,-7],"#f7deb1",ink,.85);
      }
    }
    c.rotate(-tau/4);
    oval(c,0,0,6,6,gold,ink,1.4);oval(c,0,0,2,2,ink);
    c.textAlign="center";c.font="bold 16px Cinzel,Georgia,serif";c.fillStyle=ink;c.fillText("N",0,-53);
    c.restore();
  }
  function pennant(c,x,y,color,scale=1){
    c.save();c.translate(x,y);c.scale(scale,scale);
    line(c,[0,9,0,-15],ink,1.8);
    path(c,[0,-13,7,-15,17,-13,24,-14,18,-8,23,-3,14,-2,7,-4,0,-2],color,ink,1.6);
    line(c,[2,-11,8,-13,17,-11],"#fff2c988",1.55);
    oval(c,0,-16,1.7,1.7,gold,ink,.75);c.restore();
  }
  // Draw the buildings as small illuminated manuscript vignettes.
  function stronghold(c,body,pal){
    const type=body.type,ruin=type==="volcanic",rural=["gas","ocean","garden","desert"].includes(type);
    const roof=ruin?"#422b22":type==="forge"||type==="ice"?"#52606a":rural?"#945225":"#a13723";
    const wall=ruin?"#b58256":type==="ice"?"#e7e0c7":"#efd197";
    const shadow=type==="ice"?"#9b9e97":"#b38855";
    function turret(x,y,w,h,spire){
      c.save();c.translate(x,y-h);
      path(c,[-w,0,-w+1,h,w-1,h,w,0],wall,ink,1.65);
      path(c,[w*.22,0,w,0,w-1,h,w*.2,h],shadow);
      line(c,[w,0,w-1,h],ink,1.45);
      for(let j=8;j<h-1;j+=5)line(c,[w*.28,j,w*.95,j-.45],"#76503a",.75);
      line(c,[-w*.16,6,-w*.16,11],ink,2.45);
      if(h>21)line(c,[-w*.16,16,-w*.16,20],ink,1.7);
      if(spire){
        path(c,[-w-2,1,-.5,-spire,w+2,1],roof,ink,1.75);
        path(c,[-w,0,-.5,-spire,-w*.25,0],"#f2b57f8c");
        line(c,[-.5,-spire,-.5,-spire-3],ink,1.4);
      }else{
        path(c,[-w-1,-4,-w*.55,-4,-w*.55,0,-2,0,-2,-4,2,-4,2,0,w*.62,0,w*.62,-4,w+1,-4,w+1,3,-w-1,3],wall,ink,1.4);
      }
      c.restore();
    }
    function cottage(x,y,size){
      c.save();c.translate(x,y);c.scale(size,size);
      path(c,[-10,0,-10,-10,3,-17,10,-11,10,0],wall,ink,1.5);
      path(c,[-12,-10,-6,-18,5,-18,0,-10],roof,ink,1.5);
      line(c,[0,-10,4,-18,12,-10],ink,1.5);
      line(c,[0,-10,0,0,-10,0],ink,1.5);
      line(c,[5,-8,5,0],ink,3);line(c,[-5,-7,-5,-4],ink,2.1);
      c.restore();
    }
    oval(c,1,8,34,8,"#5d3b257e");
    if(rural){
      if(type==="garden"||type==="gas")for(const [x,h] of [[-23,34],[-14,40],[24,27]])fir(c,x,5,h,pal,()=>.47);
      if(type==="ocean")for(let i=0;i<3;i++)line(c,[-36,6+i*3,-20,3+i*3,0,7+i*3,19,6+i*3,35,9+i*3],"#357084",2);
      turret(1,3,7,27,type==="desert"?0:15);cottage(-14,6,.94);cottage(13,7,1.13);cottage(-2,10,.84);
    }else{
      turret(-9,2,9,27,ruin?0:15);turret(4,0,7,35,ruin?0:19);
      turret(15,3,6,25,type==="forge"?0:12);
      path(c,[-24,-9,23,-9,23,7,2,12,-24,7],wall,ink,1.6);
      for(let j=0;j<3;j++)for(let i=0;i<6;i++){
        const x=i*6-19+j%2*3,y=j*4-4;
        line(c,[x,y,x+3,y,x+3,y-2],"#8c6845",.9);
      }
      for(let i=-3;i<=3;i++)path(c,[i*6-2,-8,i*6-2,-12,i*6+2,-12,i*6+2,-8],wall,ink,1);
      turret(-21,8,7,20,ruin?0:9);turret(21,8,7,20,type==="hive"?10:0);
      turret(0,11,9,18,0);
      path(c,[-5,11,-5,3,-2,0,2,0,5,3,5,11],ink);
      line(c,[-2,4,-2,10],"#8d6442",1.6);
    }
    if(body.color)pennant(c,12,-40,body.color,1.1);
  }


  const regiments=n=>n+(n===1?" regiment":" regiments");
  const marchText=p=>"March "+p.marchCost+" AP · "+(p.affordable?"Affordable":"Not enough AP");
  function province(w){
    // Reveal dated reports only. Normalise here, before deriving label
    // size, priority or accessible content, to avoid giving away positions.
    const troops=w.fog?[]:w.garrisons?.length?w.garrisons:w.ground?[{color:w.color,units:w.ground}]:[];
    const bands=w.fog?[]:w.fleets||[];
    const marks=CampaignAtlas.markers({...w,game:"tow"});
    const text=[w.name,terrain[w.type],...marks.map(m=>m.text)];
    // Road prices are public even across fog. An ambush comes only from
    // the authorised live view, never inferred from old scout reports.
    const marchCost=Number.isSafeInteger(w.marchCost)&&w.marchCost>0?w.marchCost:null;
    const ambush=!w.fog&&w.ambush===true;
    if(marchCost)text.push(marchText(w));
    if(ambush)text.push("Ambush set");
    if(troops.length)text.push("Garrison · "+regiments(troops.reduce((n,t)=>n+t.units,0)));
    for(const f of bands)text.push("Warband · "+f.name+" · "+regiments(f.units));
    return {id:w.id,name:w.name,type:w.type,x:w.x,y:w.y,color:w.color,fog:w.fog,marchCost,affordable:w.affordable,ambush,
      tokens:w.fog?[]:w.tokens,marks,caption:text.join("\n"),counters:[...troops.map(t=>({color:t.color,n:t.units,shield:true})),
      ...bands.map(f=>({color:f.color,n:f.units})),...marks.filter(m=>m.n!==undefined)]};
  }
  const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*
    Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
  const contains=(b,x,y)=>b&&x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h;
  function drawBow(c,x,y){
    // The amber bow is also used alone for crowded phone cartouches.
    c.save();c.translate(x,y);c.rotate(-Math.PI/4);
    c.beginPath();c.moveTo(-2,-8);c.quadraticCurveTo(8,0,-2,8);
    c.strokeStyle="#ffc464";c.lineWidth=1.85;c.stroke();
    line(c,[-2,-8,-6,0,-2,8],"#ffc464",1);
    line(c,[-7,0,8,0,5,-2,8,0,5,2],"#ffe9af",1.35);
    c.restore();
  }
  function drawPrice(c,x,y,m){
    const col=m.affordable?"#aff9c8":"#ffc1a0";
    c.fillStyle=m.affordable?"#1d5138":"#812a1e";
    c.fillRect(x+1,y-m.height/2,m.width-2,m.height);
    if(m.affordable)line(c,[x+3,y,x+6,y+3,x+11,y-4],col,1.9);
    else{
      line(c,[x+4,y-3,x+10,y+3],col,1.9);
      line(c,[x+4,y+3,x+10,y-3],col,1.9);
    }
  }
  function labels(c,points,w,h,tools,compassBox){
    const small=w<610||h<410,tight=small&&points.length>8;
    const size=small?tight||w<350?11:12:clamp(Math.round(Math.min(w,h)*.022),14,19);
    const font="700 "+size+"px Cinzel,Georgia,serif",count="700 "+Math.max(12,size-1)+"px Source,sans-serif";
    const obstacles=[tools,compassBox];
    for(const p of points){
      const k=p.scale;
      obstacles.push({x:p.x-k*29,y:p.y-k*43,w:k*58,h:k*56});
    }
    // Hover must never move the label out from underneath a pointer.
    const priority=p=>p.active?9:p.dest?7:p.body.ambush?6:p.body.counters.length?5:p.body.marks.length?4:1;
    const ordered=points.slice().sort((a,b)=>priority(b)-priority(a));
    // When plotting a hub that spans most of a narrow screen, reserve
    // the second line for the march price and any alerts.
    const crowded=tight&&w<360&&points.filter(p=>p.body.marchCost).length>6;
    const compact=CampaignPieces.compact(points,w,h);
    const taken=[],visible=[];
    for(const p of ordered){
      const {body,x,y,scale:k,active}=p;
      if(x<0||y<0||x>w||y>h)continue;
      const icons=body.marks.filter(m=>m.n===undefined),step=size+4;
      const max=small?active?4:tight?2:3:6;
      const trim=crowded&&body.marchCost||compact&&!active&&body.tokens?.length;
      const counters=trim?body.counters.filter(m=>m.key):body.counters;
      const row=counters.slice(0,max);
      if(counters.length>max)row.push({more:true,n:"+"+(counters.length-max)});
      c.font=count;
      const cells=row.map(m=>{
        const slim=small&&body.marchCost&&!m.key&&!m.more;
        const offset=m.more?0:slim?10:17;
        return {...m,slim,offset,width:Math.ceil(c.measureText(m.n).width)+offset+(slim?3:6)};
      });
      if(body.marchCost){
        const n=body.marchCost+" AP";
        cells.unshift({march:true,affordable:body.affordable,n,width:Math.ceil(c.measureText(n).width)+18,offset:12,height:size+5});
      }
      if(body.ambush){
        const width=Math.ceil(c.measureText("Ambush").width)+24;
        const compact=cells.reduce((sum,m)=>sum+m.width,width)>(tight||w<355?88:small?116:184);
        cells.push({ambush:true,n:compact?"":"Ambush",width:compact?19:width,offset:17});
      }
      let total=cells.reduce((sum,m)=>sum+m.width,0);
      const height=size+9+(cells.length?size+6:0),start=icons.length*step;
      let best;
      c.font=font;
      const limits=[active?Math.min(w*.55,234):small?tight?76:136:166,...(small&&!tight?[92]:[]),62,44];
      if(body.marchCost&&small)limits.push(0);
      for(const limit of limits){
        if(limit===0){
          if(best)break;
          // On a crowded hub retain the cost and alerts. Any counters
          // that won't fit remain available by selecting the province.
          for(let j=cells.length-1;j>=0;j--){
            const m=cells[j];
            if(!m.march&&!m.ambush&&!m.key){total-=m.width;cells.splice(j,1);}
          }
        }
        const letters=Array.from(body.name);
        let name=body.name;
        while(letters.length>2&&c.measureText(name).width>limit-start){
          letters.pop();name=letters.join("")+"…";
        }
        const condensed=limit===92;
        const tw=Math.ceil(c.measureText(name).width*(condensed?.84:1));
        const width=Math.max(tw+start+14,total+8),below=y+17*k+2,above=y-(body.color?61:51)*k-height;
        const side=35*k+2;
        const choices=[[0,below],[0,above],[side+width/2,y-height*.68],[-side-width/2,y-height*.68],
          [-width*.22,below],[width*.22,below],[-width*.45,below],[width*.45,below],[-width*.45,above],[width*.45,above]];
        // On dense maps try the free edges of adjacent cartouches before
        // sacrificing a name. Labelled positions remain tappable.
        if((limit<=44&&!best)||(small&&!tight&&limit>=92)){
          const xs=[-width,0,width],ys=[above,below,y-height/2];
          xs.push(-width*.3,width*.3);
          for(const q of taken){
            xs.push(q.x-x-width/2-4,q.x+q.w-x+width/2+4);
            ys.push(q.y-height-4,q.y+q.h+4);
          }
          for(const dx of xs)for(const top of ys){
            if(Math.abs(dx)<width*(tight?1.65:.82)&&Math.abs(top-y)<height*3)choices.push([dx,top]);
          }
        }
        for(const [dx,top] of choices){
          const left=x+dx-width/2;
          const b={x:Math.round(clamp(left,5,w-width-5)),y:Math.round(clamp(top,5,h-height-5)),w:width,h:height};
          const margin={x:b.x-2,y:b.y-2,w:b.w+4,h:b.h+4};
          if(overlap(margin,tools)||taken.some(a=>overlap(margin,a)))continue;
          let cost=2*Math.abs(top-b.y)+Math.abs(b.x-left)+Math.abs(dx)*.68+(top===below?0:9)+Math.abs(top-y)*.55;
          cost+=Math.max(0,Math.abs(dx)-width*.42)*2;
          if(limit!==limits[0])cost+=condensed?35:small&&!tight?220:55;
          for(const o of obstacles)cost+=overlap(margin,o)*4;
          if(!best||cost<best.cost)best={cost,b,name,tw};
        }
        if(best&&best.cost<90)break;
      }
      if(!best)continue;
      p.label=best.b;taken.push(best.b);
      visible.push({...best,p,cells,icons,start,step,total});
    }
    c.textAlign="center";c.textBaseline="middle";
    for(const {p,b,name,tw,cells,icons,start,step,total} of visible.reverse()){
      const {x,y,active,hot,body}=p;
      const cx=b.x+b.w/2,cy=b.y+(size+9)/2;
      const ty=clamp(y,b.y,b.y+b.h);
      const target=clamp(x,b.x+b.w*.25,b.x+b.w*.75),distance=Math.hypot(target-x,ty-y);
      if(distance>p.scale*25){
        const f=15*p.scale/distance;
        const spoke=[target,ty,x+(target-x)*f,y+(ty-y)*f];
        line(c,spoke,"#ffeac9cd",2.6);line(c,spoke,ink,1.2);
      }
      const dark=active||hot||body.fog;
      const bg=active?"#74271b":hot?"#3a2a1b":body.fog?"#364043":"#f6e0ad";
      const edge=active||hot?gold:ink;
      c.fillStyle="#31170856";c.fillRect(b.x+2,b.y+2,b.w,b.h);
      c.fillStyle=bg;c.fillRect(b.x,b.y,b.w,b.h);
      c.strokeStyle=edge;c.lineWidth=active?2:1.2;c.strokeRect(b.x,b.y,b.w,b.h);
      c.font=font;c.fillStyle=dark?"#fff2cf":"#331d13";
      c.fillText(name,cx+start/2,cy+.45,tw);
      let ix=cx-(tw+start)/2+step*.46;
      for(const m of icons){
        const color=dark?m.color:m.inactive?"#735e4d":m.key==="strike"?"#a63218":m.key==="relic"?"#905700":"#155437";
        CampaignAtlas.draw(c,m.key,ix,cy,step-1,color,m.inactive,"tow");ix+=step;
      }
      if(!cells.length)continue;
      const by=b.y+b.h-size/2-4;
      c.fillStyle=active?"#48150f":"#2c241b";c.fillRect(b.x+1,b.y+size+8,b.w-2,b.h-size-9);
      let dx=cx-total/2;
      c.font=count;
      for(const m of cells){
        const col=m.color||gold;
        if(m.march)drawPrice(c,dx,by,m);
        else if(m.ambush)drawBow(c,dx+10,by);
        else if(m.key)CampaignAtlas.draw(c,m.key,dx+10,by,14,col,m.inactive,"tow");
        else if(m.slim&&m.shield)path(c,[dx+1,by-4,dx+10,by-4,dx+9,by+2,dx+5.5,by+5,dx+2,by+2],col,"#fff2d2",.75);
        else if(m.slim)pennant(c,dx+1,by+2,col,.4);
        else if(m.shield)path(c,[dx+4,by-5,dx+16,by-5,dx+15,by+2,dx+10,by+6,dx+5,by+2],col,"#fff2d2",.75);
        else if(!m.more)pennant(c,dx+4,by+2,col,.52);
        c.fillStyle=m.key||m.ambush?col:"#fff4d7";c.fillText(m.n,dx+(m.width+m.offset)/2,by);
        dx+=m.width;
      }
    }
  }
  function frame(c,w,h){
    const n=Math.min(w,h)<420?4:8;
    c.strokeStyle="#41231ad9";c.lineWidth=1.5;c.strokeRect(n,n,w-n*2,h-n*2);
    c.lineWidth=.8;c.strokeRect(n-3,n-3,w-n*2+6,h-n*2+6);
    for(const [x,y] of [[n,n],[n,h-n],[w-n,n],[w-n,h-n]]){
      c.save();c.translate(x,y);c.scale(x===n?1:-1,y===n?1:-1);
      path(c,[0,0,n*3,0,n,n,0,n*3],"#6f311b",ink);
      oval(c,n*.56,n*.56,n*.36,n*.36,gold,ink,.8);c.restore();
    }
  }


  function mount(el,onSelect,orders){
    const c=el.getContext("2d",{alpha:false});
    if(!c){
      const skip=()=>{};
      return {update:skip,zoom:skip,reset:skip,focus:skip,destroy:skip,travel:skip,preview:skip,target:()=>null};
    }
    const old={style:el.style.cssText,label:el.getAttribute("aria-label"),tab:el.getAttribute("tabindex"),title:el.title};
    el.style.touchAction="none";el.style.cursor="grab";el.tabIndex=0;
    const events=new AbortController(),pointers=new Map();
    let model,cache,geometry,points=[],w=0,h=0,panX=0,panY=0,mag=1,raf=0,hover,journey,drag,locate;
    let pieces=[],hoverPiece;
    const command=CampaignPieces.commands(el,orders,hit,refresh,events.signal,true);
    const world=id=>model?.worlds.find(w=>w.id===id);
    function refresh(){
      if(!raf&&model&&!events.signal.aborted&&el.isConnected)raf=requestAnimationFrame(draw);
    }
    function bound(){
      const dx=(mag-1)*w/2,dy=(mag-1)*h/2;
      panX=clamp(panX,-dx,dx);panY=clamp(panY,-dy,dy);
    }
    function pan(dx,dy){
      command.cancel();
      locate=null;panX+=dx;panY+=dy;bound();refresh();
    }
    function zoom(factor,anchor){
      if(!(factor>0))return;
      const next=clamp(mag*factor,1,4.5),ratio=next/mag;
      mag=next;
      pan((panX+w/2-(anchor?.x??w/2))*(ratio-1),(panY+h/2-(anchor?.y??h/2))*(ratio-1));
    }
    function reset(){
      command.cancel();
      locate=null;panX=panY=0;mag=1;refresh();
    }
    function center(){
      const p=cache?.nodes.find(n=>n.id===locate);
      if(!p)return;
      panX=(.5-p.u)*w*mag;panY=(.5-p.v)*h*mag;bound();
    }
    function focus(id){
      command.cancel();
      if(!world(id))return;
      mag=Math.max(mag,1.85);locate=id;center();refresh();
    }
    function travel(from,to,color){
      if(!world(from)||!world(to)||world(from).fog||world(to).fog||
        matchMedia("(prefers-reduced-motion: reduce)").matches)return;
      journey={from,to,color,start:performance.now()};refresh();
    }
    function update(data){
      command.clear();
      if(!model||data.seed!==model.seed){reset();journey=null;}
      if(model?.selected!==data.selected)locate=null;
      pieces=[];hoverPiece=null;
      model={...data,worlds:data.worlds.map(province)};
      geometry=JSON.stringify([data.seed,data.star,data.links,model.worlds.map(p=>[p.id,p.type,p.x,p.y])]);
      if(journey&&(world(journey.from)?.fog||world(journey.to)?.fog))journey=null;
      const active=world(model.selected);
      const routes=model.worlds.filter(w=>w.marchCost).map(w=>w.name+" · "+marchText(w)+(w.ambush?" · Ambush set":""));
      el.setAttribute("aria-label","Realm map. Drag or use arrow keys to pan. Use plus or minus to zoom, Home to fit. Select a province from the list."+
        (active?" "+active.caption:"")+(routes.length?"\n"+routes.join("\n"):"")+
        (active?.tokens?.length?"\nInspect individual regiments in Orders.":""));
      el.title=world(hover)?.caption||old.title;
      refresh();
    }
    function layout(small){
      const key=geometry+"@"+(w/h).toFixed(2)+":"+small+":"+Math.round(h/30);
      if(cache?.key===key)return;
      const unit=Math.sqrt(w*h/850000),W=w/unit,H=h/unit;
      const nodes=model.worlds.map(b=>({id:b.id,type:b.type,u:.5+b.x*.397,v:.484+b.y*.35}));
      for(const p of nodes){
        if(p.u*w<198&&p.v*h>h-72)p.v=Math.max(.5,(h-72)/h);
      }
      cache={key,nodes,W,H,...landscape(model,nodes,W,H,small?1.14:1.59)};
    }
    function draw(){
      raf=0;
      const rect=el.getBoundingClientRect();
      if(rect.width<2||rect.height<2)return;
      if(command.repaint(rect.width,rect.height))return;
      if(w&&h){panX*=rect.width/w;panY*=rect.height/h;}
      w=rect.width;h=rect.height;
      const small=w<610||h<410;
      layout(small);
      if(locate)center();
      const dpr=Math.min(2,window.devicePixelRatio||1,Math.sqrt(5500000/(w*h)));
      if(el.width!==Math.round(w*dpr))el.width=Math.round(w*dpr);
      if(el.height!==Math.round(h*dpr))el.height=Math.round(h*dpr);
      c.setTransform(dpr,0,0,dpr,0,0);c.lineJoin=c.lineCap="round";
      const {W,H,nodes,image,tracks}=cache;
      const x0=w*(1-mag)/2+panX,y0=h*(1-mag)/2+panY,sx=w*mag/W,sy=h*mag/H;
      c.drawImage(image,x0,y0,w*mag,h*mag);
      c.save();c.translate(x0,y0);c.scale(sx,sy);
      for(const t of tracks)if(t.from===model.selected||t.to===model.selected){
        const target=world(t.from===model.selected?t.to:t.from);
        const color=target?.marchCost?(target.affordable?"#17492e":"#952817"):"#7e3217";
        line(c,t.points,color,6.2);line(c,t.points,"#fff0a1",3.8);
        c.setLineDash([6,7]);line(c,t.points,color,2.2);c.setLineDash([]);
      }
      c.restore();
      const base=clamp(Math.min(w/970,h/695),.46,1.58)*Math.pow(mag,.56)*(nodes.length>=9?.82:1);
      points=nodes.map((n,i)=>{
        const body=model.worlds[i],x=x0+n.u*w*mag,y=y0+n.v*h*mag;
        const active=n.id===model.selected,hot=hover===n.id,dest=!!body.marchCost||model.destinations?.includes(n.id);
        return {body,x,y,active,hot,dest,scale:base*(active?1.14:1)};
      });
      const tools={x:0,y:h-62,w:185,h:62};
      const r=small?17:clamp(Math.min(w,h)*.067,28,64);
      const rx=w-r-(small?11:24),ry=r*1.28+(small?11:24);
      const rose={x:rx-r,y:ry-1.24*r,w:2*r,h:2.24*r};
      const roseClear=points.every(p=>Math.hypot(p.x-rx,p.y-ry)>r+46*p.scale);
      if(roseClear)compass(c,rx,ry,r);
      for(const p of points.slice().sort((a,b)=>a.y-b.y)){
        const {body,x,y,scale:k,active,hot,dest}=p;
        if(x<-60*k||x>w+60*k||y<-60*k||y>h+60*k)continue;
        c.save();c.translate(x,y);c.scale(k,k);
        wash(c,0,-8,57,body.fog?"#425564e6":"#ffedbaba");
        if(active||hot||dest||body.color){
          const costly=body.marchCost&&!body.affordable;
          oval(c,0,4,40,17,active?"#ffdd7299":"#f5ddaa62",ink,3.4);
          oval(c,0,4,40,17,null,active?"#ffe173":costly?"#ff9671":dest?"#87df9a":body.color||gold,2.3);
          if(active||dest){
            oval(c,0,4,46,21,null,active||costly?"#7e241a":"#17452d",2.2);
            for(const i of [-1,1])path(c,[i*44,4,i*53,-2,i*53,10],active||costly?"#861c10":"#215d40",ink,1.6);
          }
        }
        stronghold(c,body,seasons[model.star]||seasons.gold);
        if(body.fog){
          oval(c,0,-10,38,31,"#33475a70");
          c.save();c.clip();
          for(let i=-60;i<60;i+=7)line(c,[i-18,23,i+18,-42],"#cad6d994",1.4);
          c.restore();
        }
        c.restore();
      }
      if(journey){
        const t=clamp((performance.now()-journey.start)/990);
        const route=tracks.find(path=>path.from===journey.from&&path.to===journey.to||path.from===journey.to&&path.to===journey.from);
        if(t>=1||!route)journey=null;
        else{
          const v=t*t*(3-2*t),a=route.points,at=(route.from===journey.from?v:1-v)*(a.length/2-1);
          const i=Math.min(a.length/2-2,Math.floor(at)),j=2*i,f=at-i;
          const x=x0+(a[j]*(1-f)+a[j+2]*f)*sx,y=y0+(a[j+1]*(1-f)+a[j+3]*f)*sy;
          oval(c,x,y,6,3,ink);pennant(c,x,y-9,journey.color);refresh();
        }
      }
      labels(c,points,w,h,tools,roseClear?rose:{x:0,y:0,w:0,h:0});
      pieces=CampaignPieces.draw(c,points,w,h,model.selected,hoverPiece,{x:rx,y:ry,r:roseClear?r:0},true);
      frame(c,w,h);
      command.paint(c,points,pieces,w,h);
    }
    const cursor=e=>{const b=el.getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top};};
    function hit(pos){
      const {x,y}=pos,piece=CampaignPieces.hit(pieces,pos);
      if(piece)return piece;
      let nearest,d=Infinity;
      for(const p of points){
        if(contains(p.label,x,y))return p.body;
        const dist=Math.hypot(x-p.x,y-p.y+12*p.scale);
        if(dist<Math.max(23,38*p.scale)&&dist<d){nearest=p.body;d=dist;}
      }
      return d<16?nearest:CampaignPieces.hit(pieces,pos,true)||nearest;
    }
    function highlight(body){
      command.hover(body);
      const id=body?.id;
      if(hover===id&&hoverPiece?.token===body?.token&&el.style.cursor!=="grabbing")return;
      hover=id;hoverPiece=body?.token?body:null;
      el.title=hoverPiece?.title||world(id)?.caption||old.title;
      el.style.cursor=id?"pointer":"grab";refresh();
    }
    function on(name,fn){
      el.addEventListener(name,fn,{signal:events.signal,passive:false});
    }
    // The picker can open under this finger before a compatibility click.
    on("touchstart",e=>{if(e.cancelable)e.preventDefault();});
    on("pointerdown",e=>{
      if(e.button!==0)return;
      el.setPointerCapture(e.pointerId);pointers.set(e.pointerId,cursor(e));
      drag=pointers.size>1;el.style.cursor="grabbing";
      if(drag)command.cancel();
      else command.press(cursor(e));
    });
    on("pointermove",e=>{
      const a=pointers.get(e.pointerId),b=cursor(e);
      if(!a){if(e.pointerType==="mouse")highlight(command.resolve(b));return;}
      const dx=b.x-a.x,dy=b.y-a.y;
      if(!drag&&Math.hypot(dx,dy)<5)return;
      drag=true;pointers.set(e.pointerId,b);
      if(pointers.size===1&&command.move(b))return;
      if(pointers.size>1){
        const z=[...pointers.values()].find(pt=>pt!==b);
        const before=Math.hypot(a.x-z.x,a.y-z.y),after=Math.hypot(b.x-z.x,b.y-z.y);
        if(before>3&&after>3)zoom(after/before,{x:(a.x+z.x)/2,y:(a.y+z.y)/2});
        pan(dx/2,dy/2);
      }else pan(dx,dy);
    });
    function release(e){
      if(!pointers.delete(e.pointerId))return;
      if(pointers.size)return;
      if(command.release(cursor(e),e.type==="pointerup"))return;
      const body=command.resolve(cursor(e));
      highlight(e.pointerType==="mouse"?body:undefined);
      if(!drag&&body&&e.type==="pointerup")onSelect(body.id,body.token);
    }
    on("pointerup",release);on("pointercancel",release);on("lostpointercapture",release);
    on("pointerleave",()=>{if(!pointers.size)highlight(undefined);});
    on("wheel",e=>{e.preventDefault();zoom(Math.exp(-clamp(e.deltaY,-220,220)*.0025),cursor(e));});
    on("keydown",e=>{
      const dirs={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowDown:[0,-1],ArrowUp:[0,1]};
      if(Object.hasOwn(dirs,e.key))pan(...dirs[e.key].map(x=>x*48));
      else if(e.key==="+"||e.key==="=")zoom(1.3);
      else if(e.key==="-")zoom(1/1.3);
      else if(e.key==="Home")reset();
      else if(e.key==="Enter"&&model?.selected)focus(model.selected);
      else return;
      e.preventDefault();
    });
    const resize=new ResizeObserver(refresh);resize.observe(el);
    document.fonts?.ready.then(refresh);
    function destroy(){
      events.abort();resize.disconnect();cancelAnimationFrame(raf);pointers.clear();
      command.clear();
      el.style.cssText=old.style;el.title=old.title;
      for(const [k,v] of [["aria-label",old.label],["tabindex",old.tab]])if(v===null)el.removeAttribute(k);else el.setAttribute(k,v);
      cache=model=null;points=[];
    }
    return {update,reset,zoom,focus,travel,destroy,preview:command.preview,target:command.target};
  }
  return {mount};
})();
