// Encrypted, versioned room snapshots. No catalogue, account or private book
// access. Seat and turn checks protect against conflicting friendly clients.
const site="https://jffrsntaylor.github.io";
const lifetime=30*24*60*60;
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
  if(Number(request.headers.get("content-length"))>720000||!request.body)return null;
  const reader=request.body.getReader(),decoder=new TextDecoder();
  let size=0,data="";
  while(true){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.length;
    if(size>720000){await reader.cancel();return null;}
    data+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(data+decoder.decode());
}
function validSnapshot(d,n){
  return index(d.turn,n)&&typeof d.locked==="boolean"&&typeof d.snapshot==="string"&&
    d.snapshot.length>=50&&d.snapshot.length<=700000&&/^[a-zA-Z0-9+/=]+$/.test(d.snapshot);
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
    if(!index(d.count-2,3)||!index(d.seat,d.count)||!validSnapshot(d,d.count))return error("invalid",400);
    const seats=Array(d.count).fill(null);seats[d.seat]=actor;
    const [_,r]=await db.batch([
      db.prepare("DELETE FROM rooms WHERE id IN (SELECT id FROM rooms WHERE expires<=? LIMIT 24)").bind(now),
      db.prepare("INSERT OR IGNORE INTO rooms(id,owner,seats,turn,locked,revision,snapshot,expires) VALUES(?,?,?,?,?,1,?,?)")
        .bind(id,actor,JSON.stringify(seats),d.turn,+d.locked,d.snapshot,expiry)
    ]);
    if(!changed(r))return conflict();
    return send({rev:1,owner:true,seat:d.seat,taken:seats.map(Boolean),write:true});
  }
  if(d.op==="close"){
    const r=await db.prepare("DELETE FROM rooms WHERE id=? AND owner=?").bind(id,actor).run();
    return changed(r)?send({closed:true}):denied();
  }
  const row=await db.prepare("SELECT owner, seats, turn, locked, revision, CASE WHEN revision<>? THEN snapshot END AS snapshot FROM rooms WHERE id=? AND expires>?")
    .bind(d.op==="read"&&Number.isSafeInteger(d.rev)?d.rev:-1,id,now).first();
  if(!row)return missing();
  const seats=JSON.parse(row.seats),host=row.owner===actor;
  const summary=()=>({owner:host,rev:row.revision,seat:seats.indexOf(actor),taken:seats.map(Boolean),
    write:seats[row.turn]===actor||(!seats[row.turn]&&host)});
  if(d.op==="read")return send({...summary(),snapshot:row.snapshot});
  if(d.rev!==row.revision)return conflict();
  if(d.op==="claim"||d.op==="release"){
    if(!index(d.seat,seats.length))return denied();
    if(d.op==="claim"){
      if(seats[d.seat]||seats.includes(actor)||row.locked&&row.turn===d.seat)return conflict();
      seats[d.seat]=actor;
    }else{
      if(!seats[d.seat]||seats[d.seat]===row.owner||!host&&seats[d.seat]!==actor)return denied();
      seats[d.seat]=null;
    }
    const r=await db.prepare("UPDATE rooms SET seats=? WHERE id=? AND revision=? AND seats=?")
      .bind(JSON.stringify(seats),id,d.rev,row.seats).run();
    return changed(r)?send(summary()):conflict();
  }
  if(d.op!=="write"||!summary().write)return denied();
  if(!validSnapshot(d,seats.length))return error("invalid",400);
  const r=await db.prepare("UPDATE rooms SET snapshot=?,turn=?,locked=?,revision=revision+1,expires=? WHERE id=? AND revision=? AND seats=?")
    .bind(d.snapshot,d.turn,+d.locked,expiry,id,d.rev,row.seats).run();
  if(!changed(r))return conflict();
  row.revision++;row.turn=d.turn;
  return send(summary());
}
export default {
  async fetch(request,env){
    try{return await serve(request,env.DB);}
    catch{return error("unavailable",503);}
  }
};
