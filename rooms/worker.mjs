import Fog from "../campaign-fog.js";
import Wire from "../campaign-wire.js";
// Encrypted, versioned room snapshots. No catalogue, account or private book
// access. Seat and turn checks protect against conflicting friendly clients.
const site="https://jffrsntaylor.github.io";
const lifetime=30*24*60*60;
// Values 0 and 1 are the original map and battle states. A lobby keeps
// one encrypted starting map plus one independent submission per seat.
const LOBBY=2;
const FOG_LOCKED=3,FOG_PLAY=4,FOG_BATTLE=5;
const index=(n,count)=>Number.isInteger(n)&&n>=0&&n<count;
const token=value=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
async function digest(value){
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
}
function send(data,status=200){
  return Response.json(data,{status,headers:{"Access-Control-Allow-Origin":"*","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
}
const error=(code,status)=>send({error:code},status);
const conflict=()=>error("changed",409);
const changed=r=>r.meta.changes===1;
const missing=()=>error("closed",404);
const denied=()=>error("forbidden",403);

async function requestData(request){
  if(Number(request.headers.get("content-length"))>1500000||!request.body)return null;
  const reader=request.body.getReader(),decoder=new TextDecoder();
  let size=0,data="";
  while(true){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.length;
    if(size>1500000){await reader.cancel();return null;}
    data+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(data+decoder.decode());
}
const sealed=(v,limit)=>typeof v==="string"&&v.length>=50&&v.length<=limit&&/^[a-zA-Z0-9+/=]+$/.test(v);
// Even though the plans are encrypted, every invite contains the shared key.
// Never send a sealed order to another seat until the room locks.
function view(setup,seat){
  if(!setup.blind||setup.revealed)return setup;
  return {blind:true,revealed:false,deployment:true,base:setup.base,
    plans:setup.plans.map((v,i)=>i===seat?v:null),
    entries:setup.entries.map((v,i)=>i===seat?v:{hidden:true,chosen:!!v,ready:!!v?.ready})};
}
function validSnapshot(d,n){
  return index(d.turn,n)&&typeof d.locked==="boolean"&&typeof d.snapshot==="string"&&
    d.snapshot.length>=50&&d.snapshot.length<=700000&&/^[a-zA-Z0-9+/=]+$/.test(d.snapshot);
}

// Only the referee sees the whole strategic board in a fog game. Each
// response contains a fresh projection, including the final Ready response.
// Army purchases and Battle Mode progress remain opaque to this service.
function commandIndex(seats,row,actor){
  if(row.locked!==FOG_LOCKED&&actor===row.owner&&!seats[row.turn])return row.turn;
  return seats.indexOf(actor);
}
async function fogResponse(d,row,seats,actor,board){
  const i=commandIndex(seats,row,actor),lobby=row.locked===FOG_LOCKED;
  const response={rev:row.revision,lobby,owner:actor===row.owner,host:seats.indexOf(row.owner),
    seat:seats.indexOf(actor),taken:seats.map(Boolean),write:!lobby&&i===row.turn,fog:true};
  if(!board)return send(response);
  const state=Fog.project(board.state,board.state.players[i]?.id??null);
  const encounter=response.write?board.encounter:null;
  response.snapshot={fog:await Wire.wrap(d.room,"view."+row.revision,{state,encounter})};
  return send(response);
}
async function storeFog(db,d,id,row,seats,actor,board,phase,expiry){
  const turn=board.state.players.findIndex(p=>p.id===board.state.turn);
  if(turn<0)return error("order",400);
  const value=await Wire.wrap(d.room,"board."+(row.revision+1),board);
  const r=await db.prepare("UPDATE rooms SET seats=?,snapshot=?,turn=?,locked=?,revision=revision+1,expires=? WHERE id=? AND revision=? AND seats=? AND locked=?")
    .bind(JSON.stringify(seats),value,turn,phase,expiry,id,row.revision,row.seats,row.locked).run();
  if(!changed(r))return conflict();
  row.turn=turn;row.locked=phase;row.revision++;
  return fogResponse(d,row,seats,actor,board);
}
async function fogAction(db,d,id,row,seats,actor,expiry){
  if(d.op!=="read"&&d.rev!==row.revision)return conflict();
  const board=row.snapshot?await Wire.unwrap(d.room,"board."+row.revision,row.snapshot):null;
  if(d.op==="read")return fogResponse(d,row,seats,actor,board);
  const owner=actor===row.owner;
  let phase=row.locked;
  if(phase===FOG_LOCKED){
    if(!owner||d.op!=="launch")return denied();
    phase=FOG_PLAY;
  }else if(d.op==="claim"||d.op==="release"){
    if(!index(d.seat,seats.length)||phase===FOG_BATTLE&&d.seat===row.turn)return denied();
    if(d.op==="claim"){
      if(seats[d.seat]||seats.includes(actor))return conflict();
      seats[d.seat]=actor;
    }else{
      if(!seats[d.seat]||seats[d.seat]===row.owner||!owner&&seats[d.seat]!==actor)return denied();
      seats[d.seat]=null;
    }
  }else{
    if(commandIndex(seats,row,actor)!==row.turn)return denied();
    if(d.op==="battle"){
      if(d.encounter!==null&&!sealed(d.encounter,500000))return error("invalid",400);
      board.encounter=d.encounter;
      phase=d.encounter?FOG_BATTLE:FOG_PLAY;
    }else if(d.op==="order"){
      try{
        const order=await Wire.unwrap(d.room,"order."+row.revision,d.order);
        if(phase===FOG_BATTLE&&!["ground","board"].includes(order?.type))return denied();
        board.state=Fog.order(board.state,order);
        board.encounter=null;phase=FOG_PLAY;
      }catch{return error("order",400);}
    }else return denied();
  }
  return storeFog(db,d,id,row,seats,actor,board,phase,expiry);
}
async function serve(req,db){
  const url=new URL(req.url);
  if(req.method==="GET"&&url.pathname==="/")
    return Response.redirect(site+"/Armies-of-Heresy/campaign.html?campaign=fifth",302);
  if(url.pathname!=="/v1"||req.method!=="POST")return missing();
  const origin=req.headers.get("origin");
  if(origin&&origin!==site&&origin!=="null"&&origin!==url.origin&&
    !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin))return denied();
  const d=await requestData(req).catch(()=>null);
  if(!token(d?.room)||!token(d.device))return error("invalid",400);
  const id=await digest("room:"+d.room),actor=await digest("seat:"+d.device);
  const now=Math.floor(Date.now()/1000),expiry=now+lifetime;
  if(d.op==="create"){
    if(!Number.isInteger(d.count)||!index(d.count-2,3)||!index(d.seat,d.count)||!validSnapshot(d,d.count))return error("invalid",400);
    const seats=Array(d.count).fill(null);seats[d.seat]=actor;
    const lobby=d.lobby===true;
    if(lobby&&d.locked)return error("invalid",400);
    // Existing rooms used the presence of a list as confirmation. Only new
    // deployment rooms require a separate signal from each seated commander.
    const init={base:d.snapshot,entries:Array(d.count).fill(null),deployment:d.deployment===true};
    if(d.blind){
      if(!lobby||!init.deployment||!Array.isArray(d.plans)||d.plans.length!==d.count||
        !d.plans.every(v=>sealed(v,250000)))return error("invalid",400);
      Object.assign(init,{blind:true,revealed:false,plans:d.plans});
    }
    if(d.fog){
      if(!init.blind||!sealed(d.fog,700000))return error("invalid",400);
      const state=await Wire.unwrap(d.room,"initial",d.fog);
      if(!state.fog||state.players?.length!==d.count||state.players[d.turn]?.id!==state.turn)return error("invalid",400);
      init.fog=d.fog;
    }
    const initial=lobby?JSON.stringify(init):d.snapshot;
    const [_,r]=await db.batch([
      db.prepare("DELETE FROM rooms WHERE id IN (SELECT id FROM rooms WHERE expires<=? LIMIT 24)").bind(now),
      db.prepare("INSERT OR IGNORE INTO rooms(id,owner,seats,turn,locked,revision,snapshot,expires) VALUES(?,?,?,?,?,1,?,?)")
        .bind(id,actor,JSON.stringify(seats),d.turn,lobby?LOBBY:+d.locked,initial,expiry)
    ]);
    if(!changed(r))return conflict();
    return send({rev:1,owner:true,seat:d.seat,host:d.seat,taken:seats.map(Boolean),write:!lobby,lobby,blind:!!init.blind,referee:!!init.fog});
  }
  if(d.op==="close"){
    const r=await db.prepare("DELETE FROM rooms WHERE id=? AND owner=?").bind(id,actor).run();
    return changed(r)?send({closed:true}):denied();
  }
  const row=await db.prepare("SELECT owner, seats, turn, locked, revision, CASE WHEN revision<>? THEN snapshot END AS snapshot FROM rooms WHERE id=? AND expires>?")
    .bind(d.op==="read"&&Number.isSafeInteger(d.rev)?d.rev:-1,id,now).first();
  if(!row)return missing();
  const seats=JSON.parse(row.seats),host=row.owner===actor;
  if(row.locked>=FOG_LOCKED)return fogAction(db,d,id,row,seats,actor,expiry);
  const summary=()=>({owner:host,rev:row.revision,seat:seats.indexOf(actor),host:seats.indexOf(row.owner),
    taken:seats.map(Boolean),lobby:row.locked===LOBBY,
    write:row.locked!==LOBBY&&(seats[row.turn]===actor||(!seats[row.turn]&&host))});
  const lobby=row.locked===LOBBY;
  const setup=lobby&&row.snapshot?JSON.parse(row.snapshot):null;
  const snapshot=()=>setup?view(setup,seats.indexOf(actor)):row.snapshot;
  if(d.op==="read")return send({...summary(),snapshot:snapshot()});
  if(d.rev!==row.revision)return conflict();
  const ready=()=>seats.every((seat,i)=>!seat||setup.entries[i]?.ready===true);
  if(d.op==="claim"||d.op==="release"||d.op==="muster"||d.op==="reveal"){
    if(setup?.revealed)return conflict();
    if(d.op!=="reveal"&&!index(d.seat,seats.length))return denied();
    if(d.op==="reveal"){
      if(!host||!setup?.blind||!seats.includes(null))return denied();
      if(!ready())return error("waiting",409);
      setup.revealed=true;
    }else if(d.op==="muster"){
      if(!lobby||seats[d.seat]!==actor)return denied();
      if(!sealed(d.payload,250000))return error("invalid",400);
      if(setup.deployment&&typeof d.ready!=="boolean")return error("upgrade",400);
      if(setup.entries[d.seat]?.ready&&d.ready!==false)return conflict();
      const entry={payload:d.payload,rev:d.rev+1};
      if(typeof d.ready==="boolean")entry.ready=d.ready;
      if(setup.fog&&d.ready){
        if(!sealed(d.force,700000))return error("upgrade",400);
        entry.force=d.force;
      }
      setup.entries[d.seat]=entry;
    }else if(d.op==="claim"){
      if(seats[d.seat]||seats.includes(actor)||row.locked===1&&row.turn===d.seat)return conflict();
      seats[d.seat]=actor;
    }else{
      if(!seats[d.seat]||seats[d.seat]===row.owner||!host&&seats[d.seat]!==actor)return denied();
      seats[d.seat]=null;
      if(lobby)setup.entries[d.seat]=null;
    }
    if(lobby){
      // The final Ready and the reveal are one revision. Releasing a seat
      // must never by itself expose the remaining players' orders.
      if(setup.blind&&seats.every(Boolean)&&ready())setup.revealed=true;
      if(setup.fog&&(setup.revealed||d.op==="muster"&&d.ready)){
        let state;
        try{
          const initial=await Wire.unwrap(d.room,"initial",setup.fog);
          const picks=await Promise.all(setup.entries.map((v,i)=>v?.ready?
            Wire.unwrap(d.room,"force."+i+"."+v.rev,v.force):null));
          state=Fog.assemble(initial,picks,!setup.revealed);
        }catch{return error("order",400);}
        if(setup.revealed)return storeFog(db,d,id,row,seats,actor,{state,encounter:null},FOG_LOCKED,expiry);
      }
      if(JSON.stringify(setup).length>1800000)return error("size",400);
      // Membership, list replacement and launch compete for the same
      // revision. A late request cannot undo a launch or inherit a list.
      const r=await db.prepare("UPDATE rooms SET seats=?,snapshot=?,revision=revision+1,expires=? WHERE id=? AND revision=? AND seats=? AND locked=2")
        .bind(JSON.stringify(seats),JSON.stringify(setup),expiry,id,d.rev,row.seats).run();
      if(!changed(r))return conflict();
      row.revision++;
      return send({...summary(),snapshot:snapshot()});
    }
    const r=await db.prepare("UPDATE rooms SET seats=? WHERE id=? AND revision=? AND seats=?")
      .bind(JSON.stringify(seats),id,d.rev,row.seats).run();
    return changed(r)?send(summary()):conflict();
  }
  if(lobby){
    if(!host||d.op!=="launch"||d.locked!==false||d.turn!==row.turn)return denied();
    if(setup.blind&&!setup.revealed)return error("waiting",409);
    const waiting=seats.some((seat,i)=>{
      if(!seat)return false;
      const entry=setup.entries[i];
      if(setup.deployment||entry?.ready!==undefined)return !entry?.ready;
      return seat!==row.owner&&!entry;
    });
    if(waiting)return error("waiting",409);
  }else if(d.op!=="write"||!summary().write)return denied();
  if(!validSnapshot(d,seats.length))return error("invalid",400);
  const r=await db.prepare("UPDATE rooms SET snapshot=?,turn=?,locked=?,revision=revision+1,expires=? WHERE id=? AND revision=? AND seats=?")
    .bind(d.snapshot,d.turn,+d.locked,expiry,id,d.rev,row.seats).run();
  if(!changed(r))return conflict();
  row.revision++;row.turn=d.turn;row.locked=+d.locked;
  return send(summary());
}
export default {
  async fetch(request,env){
    try{return await serve(request,env.DB);}
    catch(e){return e.kind==="size"?error("size",400):error("unavailable",503);}
  }
};
