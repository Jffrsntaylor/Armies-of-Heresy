"use strict";

// The realm uses the same terrain IDs as the space map. All movement and
// combat previews depend only on public information, never enemy orders.
const CampaignTerrain=(()=>{
  const seasons={white:"Spring",gold:"Summer",red:"Autumn",blue:"Winter"};
  const cycle=Object.keys(seasons);
  const weather={
    white:"Spring floods slow entry into riverlands and marshes.",
    gold:"Summer dries the marshes. All roads cost 1 AP.",
    red:"Autumn mists give Flank +1 in every field battle. Marshes slow the march.",
    blue:"Winter snow slows every march."
  };
  const tactics={broadside:"Charge",screen:"Shield wall",intercept:"Flank"};
  const mountain={field:1,settlement:2};
  const terrain={
    ice:mountain,forge:mountain,hive:{settlement:1},
    ocean:{tactic:"screen"},desert:{tactic:"broadside"},volcanic:{tactic:"intercept"},
    gas:{},garden:{}
  };
  function forecast(s){
    if(s.game!=="tow"||!s.seasonLength||s.winner)return null;
    const round=(s.round||1),change=round+s.seasonLength-(round-1)%s.seasonLength;
    if(change>s.roundLimit)return null;
    return {star:cycle[(cycle.indexOf(s.star)+1)%cycle.length],round:change};
  }
  function march(s,w){
    if(s.game!=="tow")return {cost:1,reason:""};
    const reason=s.star==="blue"?"Winter snow":
      w.type==="gas"&&s.star!=="gold"?"Waterlogged marsh":
      w.type==="ocean"&&s.star==="white"?"Spring floods":"";
    // Cap at the configured allowance, never the AP left this turn.
    return {cost:reason?Math.min(2,s.actions):1,reason};
  }
  function field(s,w,p,tactic){
    if(s.game!=="tow")return 0;
    const t=terrain[w.type];
    return (w.owner===p?t.field||0:0)+Number(t.tactic===tactic)+Number(s.star==="red"&&tactic==="intercept");
  }
  function settlement(s,w,p){
    return s.game==="tow"&&w.owner===p?terrain[w.type].settlement||0:0;
  }
  function effects(type){
    const t=terrain[type];
    if(t.field)return "The owner gets +1 in field battles and +2 VP in settlement battles.";
    if(t.settlement)return "The owner gets +1 VP in settlement battles.";
    if(t.tactic)return tactics[t.tactic]+" gets +1 in field battles."+(type==="ocean"?" Spring floods slow entry.":"");
    if(type==="garden")return "Warbands can lay an ambush here for 1 AP. The first enemy to march in loses 1 cohesion.";
    return "Marshes slow entry in every season except summer.";
  }
  function canHide(s,f){
    return s.game==="tow"&&f.hull>0&&s.worlds.some(w=>w.id===f.world&&w.type==="garden")&&
      !s.fleets.some(other=>other.world===f.world&&other.player!==f.player&&other.hull)&&
      s.units.some(u=>u.fleet===f.id&&u.remaining>0&&!u.reserve&&!u.omitted);
  }
  function waiting(s,id){
    return s.fleets.find(f=>f.world===id&&f.ambush);
  }
  return {seasons,weather,tactics,forecast,march,field,settlement,effects,canHide,waiting};
})();
if(typeof module!=="undefined")module.exports=CampaignTerrain;
