"use strict";

// Rendering and form previews only. CampaignState is the sole authority for
// payment, turn rules and applying an order to local or shared state.
const CampaignOperations=(()=>{
  const H=CampaignSupport,L=CampaignLogistics,A=CampaignAtlas,S=CampaignState;
  const unit=(s,id)=>s.units.find(u=>u.id===id);
  const ship=(s,id)=>s.fleets.find(f=>f.id===id);
  const world=(s,id)=>s.worlds.find(w=>w.id===id);
  const player=(s,id)=>s.players.find(p=>p.id===id);
  const projected=s=>s.fog===true&&Array.isArray(s.sight);
  const commander=s=>player(s,projected(s)?s.viewer:s.turn);
  const hidden=(s,id)=>projected(s)&&!s.sight.includes(id);
  const site=w=>H.sites[w.site||"none"];
  const here=(s,u)=>u?.world||ship(s,u?.fleet)?.world;
  const card=(symbol,title,tag,content="")=>`<section class="op-card op-${symbol}"><div class="op-row">
    ${A.icon(symbol)}<b>${esc(title)}</b><small>${esc(tag)}</small></div>${content}</section>`;
  const status=(s,c)=>{
    const reason=L.blocker(s,c,unit(s,c.unit).player);
    return reason?"Delayed · "+reason:"Due in round "+c.arrival+" · "+world(s,c.world).name+(c.fleet?" / "+ship(s,c.fleet).name:"");
  };
  function create({button,option,choices,select,field,num,pair,msg,help,check,flag,prompt,applyOrder,actionBar}){
    function settings(s){
      const o=s.operations;
      return flag("Campaign operations","shield")+check("Reinforcements, sites, strikes and relics","operations","on",!!o)+
        (o?msg("Give planets special abilities under Worlds. Hold troops in reserve under Deploy. Orders spend reinforcement points (RP) as well as actions.")+
        pair(num("Starting RP","rp-start",o.start,0,30),num("RP per turn","rp-income",o.income,0,10))+
        select("Convoy travel time","rp-delay",[1,2,3].map(n=>option(n,n+" round"+(n===1?"":"s"),o.delay)).join(""))+
        msg("The first income arrives in round 2. Depots increase it. Unspent RP carry over."):"");
    }
    function setupWorld(s,w){
      if(!s.operations)return "";
      const menu=Object.entries(H.sites).map(([k,v])=>option(k,v.name,w.site)).join("");
      const eligible=s.units.filter(u=>!u.omitted&&!u.reserve&&(!s.worlds.some(x=>x!==w&&x.bearer===u.id)));
      return select("Strategic site","site",menu)+card(w.site,site(w).name,"",msg(site(w).description))+
        (w.site==="shrine"?field("Holy relic","relic",w.relic||H.standard(w),70)+
          select("Starting bearer","bearer",option("","Await discovery at the shrine",w.bearer||"")+
          eligible.map(u=>option(u.id,player(s,u.player).name+" · "+u.name,w.bearer)).join(""))+
          msg("A bearer takes the relic into ground and boarding battles. If the unit is wiped out, either side can recover it."):"");
    }
    function mapMeta(s,w){
      if(hidden(s,w.id))return {fog:true};
      if(!s.operations)return {site:undefined};
      return {site:w.site,active:L.active(s,w.id),convoys:s.convoys?.filter(c=>c.world===w.id).length||0,
        relic:s.relics?H.relics(s).some(r=>r.world===w.id):w.site==="shrine"&&!w.bearer||
          s.worlds.some(x=>x.bearer&&here(s,unit(s,x.bearer))===w.id),
        strike:s.strikes?.some(x=>x.world===w.id)||false};
    }
    function header(s,editable){
      const p=commander(s);
      if(!p)return "";
      if(!s.operations)return editable?button("extend","Enable campaign operations","plus","","cp-wide"):"";
      const n=s.convoys.filter(c=>unit(s,c.unit).player===p.id).length;
      return `<button type="button" class="op-pool" data-cp="logistics">${A.icon("convoy")}
        <span><b>${p.rp} RP</b><small>+${L.income(s,p.id)} per turn</small></span>
        <span>${projected(s)?"Your reinforcements":"Reinforcements"}${n?" · "+n:""}</span>${icon("next")}</button>`;
    }
    function sector(s,w,editable){
      if(!s.operations)return "";
      if(hidden(s,w.id)&&(!s.viewer||w.owner!==s.viewer)){
        return !w.site||w.site==="none"?"":card(w.site,site(w).name,"Unobserved",msg(site(w).description));
      }
      const siteEnabled=L.active(s,w.id),hasFleet=s.fleets.some(f=>f.world===w.id&&f.hull&&f.player===s.turn);
      let html=w.site==="none"?"":card(w.site,site(w).name,siteEnabled?"Active":w.owner?"Cut off":"Unclaimed",
        msg(w.site==="shrine"&&!projected(s)&&!s.relics.some(r=>r.id==="r-"+w.id&&!r.unit&&r.world===w.id)?"The relic has left this shrine. Find it in Standings.":site(w).description));
      for(const r of H.relics(s).filter(r=>r.world===w.id)){
        const u=unit(s,r.unit),mine=u?.player===s.turn;
        html+=card("relic",r.name,u?"Carried":"Unclaimed",
          msg(u?u.name+" · +1 Leadership on morale tests for their side in battle.":
            "Recover with a friendly unit here. Keep the bearer alive to protect the relic.")+
          (editable&&(!u||mine)?button("relic-order",u?"Change bearer":"Recover relic","shield",r.id,"cp-wide"):""));
      }
      const x=s.strikes.find(x=>x.world===w.id);
      if(x)html+=card("strike","Orbital strike","+"+x.bonus+" VP",msg("Fight "+player(s,x.enemy).name+" here before ending the turn. Keep "+ship(s,x.fleet).name+" on station."));
      else if(editable&&hasFleet&&s.units.some(u=>u.world===w.id&&u.remaining&&u.player!==s.turn)){
        const reason=S.orbit(s,w.id)===s.turn?"":"Clear hostile ships to fire.";
        html+=button("fire-mission","Orbital strike","aim",w.id,"cp-wide",reason)+(reason?msg(reason):"");
      }
      for(const c of s.convoys.filter(c=>c.world===w.id))html+=card("convoy",unit(s,c.unit).name,"Convoy",msg(status(s,c)));
      return html;
    }
    function unitInfo(s,u,editable){
      if(!s.operations)return "";
      const relic=s.relics.find(r=>r.unit===u.id),c=s.convoys.find(c=>c.unit===u.id);
      if(relic)return card("relic",relic.name,"Bearer",msg("+1 Leadership on morale checks for their side when this unit fights.")+
        (editable?button("relic-order","Change bearer","shield",relic.id,"cp-wide"):""));
      if(projected(s)&&u.player!==s.viewer)return "";
      if(c)return card("convoy","In transit",c.cost+" RP",msg(status(s,c))+
        (editable?button("cancel-convoy","Recall convoy","back",u.id,"cp-wide"):""));
      if(!u.remaining)return card("convoy",u.reserve?"In reserve":"Wiped out",L.cost(s,u)+" RP",
        msg("Send this unit at full strength to a secure world or a friendly ship there.")+
        (editable?button("send-unit","Dispatch unit","ship",u.id,"cp-wide"):""));
      return "";
    }
    function logistics(s,editable){
      const p=commander(s);
      if(!p)return;
      const troops=s.units.filter(u=>u.player===p.id);
      const inbound=s.convoys.filter(c=>unit(s,c.unit).player===p.id);
      const pool=troops.filter(u=>!u.remaining&&!inbound.some(c=>c.unit===u.id));
      const injured=troops.filter(u=>u.remaining&&(u.damage||u.remaining<u.max));
      const bonus=L.income(s,p.id)-s.operations.income;
      const row=(u,action,detail,cost=L.cost(s,u))=>`<button type="button" class="cp-unit" data-cp="${action}" data-v="${esc(u.id)}">
        <span><b>${esc(u.name)}</b><small>${esc(detail)}</small></span><strong>${cost} RP</strong>${icon("next")}</button>`;
      prompt("Reinforcements",card("convoy",p.name,p.rp+" RP",
        msg("Each later turn brings "+s.operations.income+" base RP + "+bonus+" from depots. Unspent RP carry over.")+
        msg("One RP buys up to 50 points of missing strength or one hull. A supplied forge saves 1 RP per order, minimum 1."))+
        flag("In transit · "+inbound.length,"ship")+
        inbound.map(c=>row(unit(s,c.unit),"inspect",status(s,c),c.cost)).join("")+
        flag("Reserve & destroyed · "+pool.length,"shield")+
        (pool.length?pool.map(u=>row(u,editable?"send-unit":"inspect",(u.reserve?"Reserve":"Wiped out")+" · "+fmt(u.points)+" pts")).join(""):
          msg("No units waiting. Under Deploy in a new campaign, choose Campaign reserve to hold a unit back. Wiped units also return here."))+
        flag("Field replacements · "+injured.length,"plus")+
        (injured.length?injured.map(u=>row(u,"inspect",u.remaining+" / "+u.max+" · "+world(s,here(s,u)).name)).join(""):
          msg("All deployed units are at full strength."))+
        button("dismiss","Return","back","","cp-wide"));
    }
    function preview(form,update){
      const out=form.querySelector(".op-preview"),submit=form.querySelector('[type="submit"]');
      form.onchange=()=>{
        const [detail,reason]=update(Object.fromEntries(new FormData(form)));
        out.innerHTML=detail+(reason?help(reason):"");
        submit.disabled=!!reason;
      };
      form.onchange();
    }
    const holder='<div class="op-preview" aria-live="polite"></div>';
    const form=()=>document.querySelector("#cp-dialog form");
    function dispatch(s,key,selected){
      const u=unit(s,key),price=L.cost(s,u),dest=[];
      for(const w of s.worlds.filter(w=>w.owner===s.turn)){
        const ok=L.secure(s,w.id,s.turn);
        dest.push({world:w.id,fleet:null,ok,name:w.name+" · Surface"});
        for(const f of s.fleets.filter(f=>f.player===s.turn&&f.world===w.id&&f.hull))
          dest.push({world:w.id,fleet:f.id,ok,name:w.name+" · "+f.name});
      }
      if(!dest.length)throw Error("Recapture and secure your home world to send reinforcements.");
      const initial=dest.find(x=>x.ok&&x.world===selected)||dest.find(x=>x.ok)||dest[0];
      function order(v){
        const {fleet,world}=dest[+v.destination];
        return {type:"dispatch",unit:key,world,fleet};
      }
      prompt("Dispatch convoy",card("convoy",u.name,price+" RP",msg("Full strength · "+u.max+" model"+(u.max===1?"":"s")+" · "+fmt(u.points)+" pts"))+
        select("Destination","destination",dest.map((d,i)=>option(i,d.name+(d.ok?"":" · Cut off"),dest.indexOf(initial))).join(""))+
        holder+msg("A blockade, hostile troops or a missing ship will delay arrival. The convoy retries at the start of each turn. Recall it for 1 AP to refund the RP."),
        "Dispatch · 1 AP",v=>applyOrder(order(v)));
      preview(form(),v=>[msg("Arrival at the start of your turn in round "+(s.round+s.operations.delay)+". Available now · "+player(s,s.turn).rp+" RP."),S.error(s,order(v))]);
    }
    function transfer(s,key){
      const r=s.relics.find(x=>x.id===key),origin=unit(s,r.unit);
      const orders=s.units.filter(u=>u.remaining&&u.player===s.turn&&
        (origin?origin.fleet===u.fleet&&origin.world===u.world:here(s,u)===r.world)&&
        !s.relics.some(x=>x.unit===u.id)).map(u=>({type:origin?"pass-relic":"recover",unit:u.id,relic:r.id}));
      if(!orders.length){
        prompt(r.name,help(origin?"Move another unit onto the same surface or aboard the same fleet before passing this relic.":
          "Bring a living friendly unit without a relic to this world.")+button("dismiss","Return","back","","cp-wide"));return;
      }
      prompt(origin?"Pass holy relic":"Recover holy relic",card("relic",r.name,"+1 morale",
        msg("Allies fighting alongside the bearer gain +1 Leadership on morale checks, up to 10. Multiple relics do not stack."))+
        select("New bearer","recipient",orders.map((a,i)=>option(i,unit(s,a.unit).name,i===0?i:-1)).join(""))+holder,
        (origin?"Pass":"Recover")+" · 1 AP",v=>applyOrder(orders[+v.recipient]));
      preview(form(),v=>["",S.error(s,orders[+v.recipient])]);
    }
    function strike(s,id){
      const ships=s.fleets.filter(f=>f.hull&&f.player===s.turn&&f.world===id);
      const enemies=s.players.filter(p=>p.id!==s.turn&&s.units.some(u=>u.player===p.id&&u.world===id&&u.remaining));
      const order=v=>({type:"strike",fleet:v.ship,enemy:v.target,kind:v.mission,die:v.mission==="salvo"?+v.roll||null:null});
      const precision=e=>H.impact(s,id,e,"precision",0);
      prompt("Orbital strike",card("strike",world(s,id).name,player(s,s.turn).rp+" RP",
        msg("One strike per ship per turn. Keep the firing ship in sole control of orbit and fight the target on the ground before ending your turn."))+
        select("Firing ship","ship",ships.map(f=>option(f.id,f.name+(f.fired?" · Fired":""),ships.find(f=>!f.fired)?.id)).join(""))+
        select("Enemy on the surface","target",choices(enemies,enemies[0]?.id))+
        select("Fire mission","mission",option("salvo","Barrage · 1 RP","salvo")+option("precision","Precision strike · 2 RP","salvo"))+
        select("Gunnery D6","roll",option("","Roll on launch","")+[1,2,3,4,5,6].map(n=>option(n,n,"")).join(""))+holder,
        "Fire · 1 AP",v=>applyOrder(order(v)));
      preview(form(),v=>{
        const a=order(v),fixed=v.mission==="precision";
        form().elements.roll.closest("label").hidden=fixed;
        const pts=fixed?precision(v.target):v.roll?H.impact(s,id,v.target,"salvo",+v.roll):null;
        const line=fixed?msg("Accurate fire offsets the target’s planetary defence and adds 2 VP."):
          '<div class="op-dice">'+["1","2–3","4–5","6"].map((n,i)=>`<span>${n}<b>${["Miss","+1","+2","+4"][i]}</b></span>`).join("")+'</div>';
        return [line+help(pts==null?"Roll for extra ground VP. A miss still spends the order and RP.":pts?"+"+pts+" VP on top of existing bonuses.":"The barrage will scatter. No bonus."),S.error(s,a)];
      });
    }
    function handle(s,action,key,selected,editable){
      if(projected(s)&&s.viewer!==s.turn)editable=false;
      if(action==="logistics"){logistics(s,editable);return true;}
      if(!["extend","relic-order","cancel-convoy","fire-mission","send-unit"].includes(action))return false;
      if(!editable)throw Error("Wait for your turn and finish the current engagement first.");
      if(action==="extend"){
        prompt("Enable operations?",help("Add planetary sites, relics, orbital strikes and 6 reinforcement points per player. Each later turn adds 2 RP plus depots. Convoys take one round.")+
          msg("Your forces and current positions stay intact. Export a backup first to keep the original rules. This changes the campaign for everyone."),
          "Enable operations",()=>applyOrder({type:"enable"}));
      }
      if(action==="fire-mission")strike(s,key);
      if(action==="relic-order")transfer(s,key);
      if(action==="send-unit")dispatch(s,key,selected);
      if(action==="cancel-convoy"){
        const c=s.convoys.find(c=>c.unit===key);
        prompt("Recall convoy?",msg(unit(s,key).name+" will return to the reserve pool. Recover "+c.cost+" RP."),
          "Recall · 1 AP",()=>applyOrder({type:"recall",unit:key}));
      }
      return true;
    }
    function briefing(s,id,enemy){
      if(!s.operations)return "";
      const extra=H.bonus(s,id,s.turn,enemy);
      const fortified=[s.turn,enemy].find(p=>L.bastion(s,id,p));
      return (extra?" Orbital strike adds "+extra+" VP for "+player(s,s.turn).name+".":"")+
        (fortified?" Bastion adds 2 VP for "+player(s,fortified).name+".":"");
    }
    function rules(s){
      if(!s.operations)return msg("Enable campaign operations under Orders to add supplies, relics and orbital strikes.");
      return '<h3>Campaign operations</h3>'+
        msg("Keep a friendly route from home with no hostile troops or operational enemy ships. A blockade shuts down sites and convoys. Emergency repairs at home still work.")+
        msg("You start with "+s.operations.start+" reinforcement points (RP). Each later turn adds "+s.operations.income+" RP plus depots. Keep unspent points for later rounds.")+
        msg("Hold units back during Deploy. In Reinforcements, spend 1 AP to send reserves or wiped units to a secure planet or ship there. Travel takes "+s.operations.delay+" round(s). If blocked, they wait for the next turn. Recall for 1 AP to recover the RP.")+
        msg("Refit a damaged unit for 1 RP per 50 points of missing strength, rounded up. Hull repairs cost 1 RP per point. Each order also costs 1 AP.")+
        Object.keys(H.sites).filter(k=>k!=="none").map(k=>card(k,H.sites[k].name,"",msg(H.sites[k].description))).join("")+
        card("strike","Orbital strikes","1 AP",msg("Control orbit. A barrage costs 1 RP and adds 0, 1, 2 or 4 ground VP on D6 results of 1, 2–3, 4–5 or 6. Precision costs 2 RP and adds 2 VP plus the target’s planetary defence. One shot per ship per turn. Fight the target before the turn ends or the firing ship leaves."))+
        card("relic","Holy relics","1 AP",msg("Recover at a secure shrine. Hand it to another unit on the same surface or ship. A relic follows its bearer and drops where they fall. A fleet controlling orbit can also retrieve one lost away from its shrine. A participating bearer gives allies +1 Leadership for morale checks, capped at 10. Relics do not stack."));
    }
    return {header,sector,unitInfo,settings,setupWorld,mapMeta,handle,briefing,rules};
  }
  return {create};
})();
