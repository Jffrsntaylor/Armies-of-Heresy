"use strict";
// Shared serialisation for the browser and room service. Rosters and Battle
// Mode counters always use the independent key in the invitation fragment.
const CampaignWire=(()=>{
  const encoder=new TextEncoder();
  const failure=(message,kind)=>Object.assign(new Error(message),{kind});
  async function cryptKey(hex){
    const key=new Uint8Array(hex.match(/../g).map(pair=>parseInt(pair,16)));
    return crypto.subtle.importKey("raw",key,"AES-GCM",false,["encrypt","decrypt"]);
  }
  const label=(room,rev)=>encoder.encode("Armies • "+room+" • "+rev);
  function base64(bytes){
    let out="";
    for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return btoa(out);
  }
  async function seal(key,room,rev,data){
    const plain=encoder.encode(JSON.stringify(data));
    if(plain.length>524000)throw failure("This campaign is too large for a live room. Export a local copy.","size");
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const bytes=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:label(room,rev)},key,plain));
    return base64(iv)+base64(bytes);
  }
  async function unseal(key,room,rev,value){
    try{
      const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));
      const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12),additionalData:label(room,rev)},key,bytes.slice(12));
      return JSON.parse(new TextDecoder().decode(plain));
    }catch{throw failure("Cannot open this room. Check that you copied the whole link.","invalid");}
  }
  // Optional fog games use the room capability for service-readable
  // strategic data. The capability is sent with the request, never stored.
  const wrap=async(room,tag,data)=>seal(await cryptKey(room),"referee",tag,data);
  const unwrap=async(room,tag,data)=>unseal(await cryptKey(room),"referee",tag,data);
  return {cryptKey,seal,unseal,wrap,unwrap};
})();
if(typeof module!=="undefined")module.exports=CampaignWire;
