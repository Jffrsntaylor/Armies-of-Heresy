"use strict";

// Index only the active edition. Catalogue text is supplied on the device and
// may finish loading after the roster. Never use the wording of another game.
const References = (() => {
  const key = s => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f’']/g,"")
    .toLowerCase().replaceAll("&"," and ").replace(/[^a-z0-9]+/g," ").trim();
  const stub = s => /^\s*\(?see (?:C:\s*\w+|IA[A-Z]?\d+|Apoc),?\s*p(?:g)?\.?\s*\d+[^.]*\.?\)?\.?\s*$/i.test(s||"")
    || /^See IA1, pg\. 212 \(Schfeer\) and pg\. 214 \(Grizmund\)\.$/i.test(s||"");
  const bookNames={IG:"Imperial Guard",SM:"Space Marines",GK:"Grey Knights",CSM:"Chaos Space Marines"};
  function citation(text){
    const m=String(text||"").match(/\bC:\s*(IG|SM|GK|CSM),?\s*p(?:g)?\.?\s*(\d+)/i);
    if(m)return {book:bookNames[m[1].toUpperCase()],printed:+m[2]};
    const rev=String(text||"").match(/\bp(\d+)\s+C:CSM\b/i);
    if(rev)return {book:bookNames.CSM,printed:+rev[1]};
  }

  // Short, original play reminders for terms without a definition in the
  // pinned catalogues. Page identifiers are for optional private navigation.
  const orders=[
    ["Orders",29,"At the start of the Shooting phase, resolve Company Command orders first, then Platoon Command orders. An officer must finish giving orders before the command squad shoots or runs. The officer cannot be locked in combat, falling back, gone to ground or embarked, except in a Mobile Command Vehicle.\n\nName the order and a friendly non-vehicle unit in command range. This can be the officer’s own squad. The target cannot be embarked, have run, shot or already received an order this turn, even a failed one. Units falling back or gone to ground need Get Back in the Fight!\n\nThe target takes a Leadership test. Check Vox-caster, Aura of Discipline and Listen Up, Maggots! for benefits. On success, act immediately. The unit has no further actions this Shooting phase unless the order says otherwise. On failure it may act normally.\n\nDouble 1 grants the officer an immediate free extra order without a test. Double 6 fails and stops every officer on your side from giving further orders this phase."],
    ["Bring it Down!",30,"Choose a vehicle, vehicle squadron, monstrous creature or unit of monstrous creatures the officer can see. The ordered unit shoots it immediately with Twin-linked weapons."],
    ["Fire on my Target!",30,"Choose an enemy the officer can see. The ordered unit fires at it immediately. The target must re-roll successful cover saves against these shots."],
    ["Get Back in the Fight!",30,"Only a unit falling back or gone to ground can receive this order. It immediately regroups even if normally ineligible, or gets up. It may shoot and assault normally this turn."],
    ["First Rank, FIRE! Second Rank, FIRE!",36,"Shoot immediately at a visible target. Each lasgun fires three times within 12″. Beyond 12″ and up to 24″, each stationary lasgun fires twice if the unit did not move."],
    ["Incoming!",36,"Apply Going to Ground immediately with a +2 cover save bonus in place of the usual +1. The unit normally cannot act again until the end of its following turn."],
    ["Move! Move! Move!",36,"Run immediately. Roll three dice and use the highest die for the distance in inches."],
    ["For the Honour of Cadia!",57,"Creed’s order gives the unit Fearless and Furious Charge until the end of this turn."],
    ["Like the Wind!",64,"The ordered unit shoots immediately without running, then moves D6″ in a direction you choose."]
  ];
  const reminders={
    hh:[
      // Age of Darkness (2022), pp. 310–311 and September 2024 FAQ, pp. 7–8.
      ["Deep Strike Assault","Roll once for the group. Scatter the first model, starting at least 1″ from enemies, edges and impassable terrain. If it ends within 1″ of any of these, your opponent relocates it legally within 18″ if possible. Deploy its squad in coherency. Lose models that cannot fit.\n\nRoll a D6. On 1 your opponent places the remaining units within 24″ of the first unit. Otherwise you place them within 12″. They do not scatter. Keep clear of enemies and impassable terrain.\n\nResolve Reserve Reactions. Arrivals cannot move or run again this phase, but can normally shoot and charge. Transport passengers have separate restrictions."],
      ["Flanking Assault","Mark a table edge after deployment and before Infiltrate and Scout. Roll once for the group. On arrival roll a D6. On 1 your opponent can slide the marker up to 24″. Otherwise you can shift it up to 6″.\n\nEnter from there using normal movement. Units can run. Resolve Reserve Reactions. Units that cannot fit arrive next turn without causing Pinning tests."],
      ["Reserve Reactions","For a Deep Strike Assault or Flanking Assault, finish placing the whole group first. Enemy units within 6″ test for Pinning. Eligible opponents can then use Interceptor. Resolve disembarkation afterward. A hovering flyer must be in Hover mode. A flanking transport can move at most half its Movement to let passengers out. Passengers disembarking this way cannot charge that turn even with Assault Vehicle."],
      ["Rapid Fire","Fire twice within half range, once beyond half range up to maximum range. Moving does not change this. Firing normally prevents a charge that turn."],
      ["Assault","Fire the listed number of shots even after moving. Firing this weapon still allows a charge."],
      ["Heavy","The number gives the shots. After moving, normally only Snap Shots are possible. Blast weapons cannot make Snap Shots. Firing normally prevents a charge that turn."],
      ["Pistol","Fire at full range even after moving and still charge. A pistol also counts as a close combat weapon. A model with two pistols can fire both."],
      ["Melee","Use this profile when fighting in close combat. Apply its Strength, AP and special rules to the attacks made with it."],
    ],
    fifth:[
      ["Leadership Test","Roll 2D6. Pass if the total is at most the applicable Leadership after modifiers. Normally use the highest Leadership in the unit."],
      ["Invulnerable Save","This saving throw is unaffected by the attacker’s AP. Choose one available save for a wound. A rule that specifically forbids invulnerable saves still applies."],
      ["Armour Penetration","Compare Strength + D6 with the Armour Value on the facing struck. Equal means a glancing hit, higher means a penetrating hit, lower means no damage. Ordnance rolls two dice and uses the higher."],
      ["Morale Test","Make a Leadership test with any Morale modifiers. Double 1 always passes. On failure, fall back unless a special rule intervenes. Passing Morale automatically does not grant automatic success on Pinning or other Leadership tests."],
      ["Regrouping","Just before moving, a unit falling back can take a Leadership test if at least half strength, in coherency and with no enemies within 6″. On failure keep falling back. On success move up to 3″, ignoring difficult terrain but testing for dangerous terrain. No further movement this phase. Count as moving when shooting.\n\nIf assaulted while falling back, test once the enemy is in range even if normally ineligible. On success regroup in place and fight. On failure the unit is destroyed."],
      ["Going to Ground","After the enemy rolls to wound, before saves or casualties, take +1 to cover saves or a 6+ save in the open. The unit cannot act voluntarily until the end of its next turn. It still tests Morale and fights if assaulted, without the benefit of defending cover. Falling back ends this effect."],
      ["Instant Death","An unsaved wound from an attack with Strength at least twice the model’s Toughness normally removes the model regardless of remaining wounds. Use base Toughness for this comparison. Check for Eternal Warrior."],
      ["Perils of the Warp","Double 1 or double 6 on a psychic test causes one wound. Only invulnerable saves apply, and successes must be re-rolled. On double 1 the power still works even if the psyker dies."],
      ["Ordnance Barrage","For vehicle guns that allow direct fire, use the usual Ordnance rules and ignore minimum range when firing directly. Indirect fire requires a stationary vehicle. It cannot fire other weapons. Use Barrage, apply minimum range and impose −1 Leadership on Pinning tests caused by this salvo."],
      ["Night Fighting","Choose a target, then roll 2D6 × 3″ for spotting distance. If the target is farther away, the unit loses its shooting. Barrage and Ordnance Barrage can still fire in the dark, adding D6″ of scatter on a miss."],
      ["Outflank","During deployment, declare which eligible units with Scouts or Infiltrate are outflanking. Roll a D6 on arrival from reserves. Use the left short edge on 1–2, the right on 3–4, or either on 5–6. Units bringing their dedicated transport this way must enter aboard it."],
      ["Psychic Shooting Attack","This uses a ranged shot and normally counts as an Assault weapon. Check line of sight and normal shooting restrictions. Only the targeted unit can then be assaulted. Extra powers do not grant extra shots. If allowed multiple shots from different weapons, a psyker can substitute powers for them but cannot repeat a power that turn."],
      ["Poisoned","Against a target with Toughness, use the wound roll printed in brackets. This gives no bonus against vehicles. See Poisoned Weapon for the close combat rule."],
      ["Ignores Cover","The target cannot take a cover save against wounds inflicted by this attack."],
      ["Melee","Resolve attacks with this weapon in close combat using the wielder’s characteristics and the weapon’s stated modifiers."],
      ...orders
    ]
  };
  const corrections={
    "Grav Chute Insertion":"Even after moving flat out, a Valkyrie or Vendetta can drop passengers at a point along its flight path. Use Deep Strike. If the squad scatters, every model tests for dangerous terrain. If any model cannot deploy, the whole squad is destroyed.",
    "Look out - Arghh!":"While a Bodyguard survives, each time the enemy wounds the Command Squad, resolve up to two wounds assigned to the Company Commander against the Bodyguards instead.",
    "Combined Squad":"At deployment, combine Infantry Squads from the same platoon if you wish. Conscripts, Veterans and other squad types cannot join this way. The combined unit stays together for the battle and can embark only if the entire unit fits.",
    "Send in the Next Wave":"An army with Commander Chenkov can buy this for Conscripts. At the start of your turn you may remove the squad as destroyed. When a squad with this upgrade is removed, you may bring in a fresh, full-strength copy with the same equipment at the start of your next turn. It enters from your board edge as a new unit arriving from reserves.",
    "Chem Cannon":"Against a target with Toughness, a hit wounds on 2+.",
    "Hellfury Missile":"Targets cannot take cover saves against this missile.",
    "Deathstrike Missile":"Indirect fire only. After scatter, roll D3+3 for the blast radius in inches. Hit every model in that radius. Use Strength 10 for armour penetration throughout. No cover saves apply.",
    "T-minus five minutes to launch...and counting":"Do not launch on turn one or after moving. Roll a D6. Add 1 for each full game turn on the table. Subtract 1 per Weapon Destroyed result assigned to the missile and 1 if the launcher suffered any Crew Shaken or Crew Stunned results last turn. Launch on 6+ or an unmodified 6. These results delay the missile instead of destroying it or automatically stopping launch.",
    "Frag Assault Launchers":"Passengers charging on the turn they disembark from a Land Raider Crusader or Redeemer count as having frag grenades.",
    "Jamming Beacon":"Within 6″ of the Land Speeder Storm, gear that prevents Deep Strike scatter stops working. Enemy units attempting to Deep Strike there scatter 4D6″ in place of 2D6″.",
    "Cluster Mines":"After placing terrain, declare the mines and secretly record one area terrain feature per equipped Scout Bike Squad, even if split into Combat Squads. Each feature can be mined once. After the first unit of either side moves in, resolve 2D6 Strength 4, AP – shooting hits without cover saves. Use rear armour for vehicles, then expend the mines."
  };
  // The standard and named officers have different menus. Keep the names in
  // the text so they link directly, even when the player has no local books.
  const officers={
    "Senior Officer":[30,"Company commanders, including Straken, may issue up to two orders per turn within 12″.",[1,2,3,4,5,6]],
    "Junior Officer":[36,"A platoon commander may issue one order per turn within 6″.",[4,5,6]],
    "Supreme Commander":[57,"Creed may issue up to four orders per turn within 24″.",[1,2,3,4,5,6,7]],
    "It's Up to Us, Lads":[59,"After every other officer has finished, Bastonne may attempt one order for his own squad.",[1,2,4,5,6]],
    "Desert Raider":[64,"Al’Rahem may issue up to two orders per turn within 12″.",[1,4,8]],
    "Taskmaster":[65,"Chenkov may issue up to two orders per turn within 12″.",[3,6]]
  };
  // Printed pages in the fifth-edition Guard codex. These are independent
  // play reminders, scoped to the Guard versions of the catalogue entries.
  const guardSummaries={
    "Artillery Bombardment":[31,"The Master of Ordnance must have stayed still in the preceding Movement phase. Fire at unlimited range with Strength 9, AP 3, Ordnance Barrage 1. Always scatter. On a Hit use the small arrow and 2D6″, otherwise use the arrow and 3D6″. Subtract his Ballistic Skill if he sees the target."],
    "Telepathic Relay":[31,"While the Astropath lives, add 1 to your reserve rolls. For units arriving by Outflank, you may re-roll the die that determines the entry edge."],
    "Intercept Reserves":[31,"While the Officer of the Fleet lives, your opponent subtracts 1 from reserve rolls. You may make the opponent re-roll the entry edge for units arriving by Outflank."],
    "Aura of Discipline":[32,"Friendly units within 6″ may use Leadership 10 from the Lord Commissar for Morale, Pinning and tests to receive orders."],
    "Summary Execution":[32,"After a failed Morale test, remove the model with the highest Leadership in the unit, regardless of wounds left. Exclude all Commissars of either rank and break ties randomly. Re-roll the test. If it fails again, fall back normally."],
    "It's For Your Own Good":[33,"If a Primaris Psyker suffers Perils of the Warp while in a unit with a Commissar of either rank, immediately remove the psyker as a casualty."],
    "Blessing of the Omnissiah":[34,"In the Shooting phase a Techpriest touching a damaged vehicle may repair it instead of shooting unless falling back or gone to ground. Roll D6 and add 1 per Servitor equipped with a Servo Arm. On 5+ repair one Weapon Destroyed or Immobilised result. A restored weapon can fire from the following Shooting phase."],
    "Righteous Fury":[35,"When the Priest and his unit charge, re-roll failed close combat hit rolls that turn. Ogryns and Ratlings receive no benefit."],
    "Eviscerator":[35,"Treat this two-handed weapon as a Power Fist. Roll one extra D6 for armour penetration."],
    "Rosarius":[35,"The bearer has a 4+ invulnerable save."],
    "Platoon Standard":[36,"While the bearer lives, add one wound to the squad’s score when determining the close combat result."],
    "Mobile Command Vehicle":[39,"An officer aboard a Chimera can issue orders. Measure command range and check line of sight from any point on the hull. Embarked squads remain ineligible to receive orders."],
    "Hunting Lance":[44,"Use on the Rough Riders’ first charge only. Treat it as a Power Weapon at Strength 5 and Initiative 5. No extra attack for carrying a second close combat weapon."],
    "Special Operations":[46,"Before deployment announce one mission per Storm Trooper squad.\n\nReconnaissance grants Scouts and Move Through Cover.\n\nAirborne Assault lets the squad re-roll scatter when it uses Deep Strike.\n\nBehind Enemy Lines grants Infiltrate and adds Pinning the first time the squad fires."],
    "Psyker (Sanctioned Psykers Only)":[47,"Only Sanctioned Psykers have the Psyker rule. Use Psychic Choir to resolve the squad’s power."],
    "Psychic Choir":[47,"The squad uses powers as one psyker. Measure range and check line of sight from any Sanctioned Psyker in the squad."],
    "Ultimate Sanction":[47,"If the squad suffers Perils of the Warp, the Overseer removes D3 Sanctioned Psykers as casualties in its place. If the Overseer is dead, every Sanctioned Psyker suffers the attack."],
    "Soulstorm":[47,"Psychic Shooting Attack with 36″ range, Assault 1 and Large Blast. Strength equals the number of Sanctioned Psykers in the squad. Roll D6 for AP each time."],
    "Lumbering Behemoth":[48,"Stationary or at combat speed, a Leman Russ can fire its turret gun in addition to its normally permitted weapons, even if the turret fires Ordnance. At cruising speed, roll for the maximum move each time, 6″ + D6″."],
    "Vanquisher Battle Cannon":[49,"Roll one extra D6 for armour penetration against vehicles."],
    "Eradicator Nova Cannon":[49,"Ignores Cover. The target cannot take cover saves against wounds from this gun."],
    "Inferno Cannon":[50,"Place the narrow end of the template within 12″ of the gun. The wide end must be at least as far from the gun as the narrow end. Resolve the shot as a normal Template weapon."],
    "Accurate Bombardment":[52,"When firing a Griffon Heavy Mortar, you may re-roll the scatter die."],
    "Limited Ammunition":[54,"The Manticore carries four Storm Eagle Rockets. Fire at most one per turn. Each rocket produces D3 blasts and cannot be replaced."],
    "Tactical Genius":[57,"During deployment, choose one infantry or vehicle unit in Creed’s army. It gains Scouts for the battle."],
    "Listen up Maggots!":[57,"While Kell is in an officer’s unit, squads receiving that officer’s orders may use the officer’s Leadership for the test."],
    "Sworn Protector":[57,"While Kell and Creed share a unit, Kell gains Look Out – Arghh! to protect Creed."],
    "Leman Russ Tank Ace":[58,"Mark Pask’s Leman Russ. That tank can use his Ballistic Skill of 4. If it is destroyed, Pask dies with it."],
    "Crack Shot":[58,"Only if Pask’s Leman Russ stayed still in the Movement phase, apply these benefits to its shots this turn. Against vehicles add 1 to armour penetration. Against monstrous creatures you may re-roll failed wound rolls."],
    "Never Give Up, Never Surrender!":[59,"While Bastonne lives, his squad may always attempt to regroup when falling back, regardless of normal restrictions."],
    "Man of Adamantium":[60,"Straken’s profile includes his bionic enhancements. His close combat attacks ignore armour saves and roll one extra D6 for armour penetration."],
    "Loner":[61,"Orders issued to Marbo automatically fail."],
    "He's Behind You":[61,"Marbo always starts in reserve. When available, place him anywhere more than 1″ from every enemy model. He may shoot normally but cannot move or assault on arrival."],
    "Envenomed Blade":[61,"Marbo’s close combat attacks are Poisoned (2+). Apply the Poisoned Weapon rules."],
    "Catachan Devils":[62,"Harker and his squad gain Infiltrate, Stealth and Move Through Cover. Only Harker has Feel No Pain and Relentless from his own profile."],
    "Inspirational Hero":[63,"Yarrick and his unit are Fearless and re-roll failed close combat hit rolls on the turn they charge. Friendly units within 12″ of Yarrick are Stubborn."],
    "Iron Will":[63,"When Yarrick loses his last wound, lay him down. At the start of your next turn roll D6. On 3+ he stands with one wound. If that would put him in base contact with an enemy, place him more than 1″ from all enemies. On 1–2 remove him."],
    "Bale Eye":[63,"Fire this Hot-shot Laspistol alongside another weapon. Its bonus close combat attack is already included in Yarrick’s profile."],
    "Loyal to the End":[67,"Nork has Look Out – Arghh! and cannot be chosen for Summary Execution. If a Commissar executes Nork’s commander, immediately remove that Commissar too."],
    "Hunter-Killer Missile":[70,"Fire once per game as an additional krak missile at unlimited range, using Ballistic Skill 3."],
    "Camo Netting":[70,"The vehicle has Stealth if it stayed still in the previous friendly Movement phase."],
    "Regimental Standard":[71,"While the bearer lives, count one extra wound for the squad’s close combat result. Friendly units within 12″ re-roll failed Morale tests and Pinning tests."],
    "Vox-caster":[71,"Re-roll a failed Leadership test to receive orders when both the officer’s Command Squad and the receiving unit have a vox-caster."],
    "Battle Klaw":[92,"Yarrick’s klaw counts as a Power Fist."],
    "Grenadiers":[98,"Replace the squad’s Flak Armour with Carapace Armour. A squad led by Harker cannot take this doctrine."],
    "Forward Sentries":[98,"Each Veteran receives a Camo Cloak and the squad gains Snare Mines."],
    "Demolitions":[98,"Every member of the squad gets a Melta Bomb. One Veteran also carries a Demolition Charge."]
  };
  // Anchor shared kit to its actual definition. The codex itself redirects
  // to the core book for some equipment and universal rules.
  const guardPages=new Map();
  for(const [book,pages] of Object.entries({
    "Imperial Guard":{
      34:["Servo Arm","Mindlock"],39:["Chimera"],40:["Snare Mines"],42:["Bulky","Ripper Gun"],46:["Hot-shot Lasgun"],
      48:["Battle Cannon"],49:["Demolisher Siege Cannon","Punisher Gatling Cannon","Executioner Plasma Cannon","Exterminator Autocannon"],
      50:["Melta Cannon"],51:["Twin-linked Hydra Autocannon","Auto-targeting System"],52:["Enclosed Crew Compartment"],
      53:["Earthshaker Cannon","Bastion-breacher Shells","Medusa Siege Cannon","Griffon Heavy Mortar","Colossus Siege Mortar"],
      54:["Storm Eagle Rockets"],56:["Valkyrie","Vendetta","Hellstrike Missile","Multiple Rocket Pod"],61:["Ripper Pistol"],
      68:["Autocannon","Boltgun","Bolt Pistol","Demolition Charge","Flamer","Grenade Launcher (Frag)","Grenade Launcher (Krak)",
          "Heavy Bolter","Heavy Flamer","Hot-shot Laspistol"],
      69:["Lasgun","Laspistol","Lascannon","Meltagun","Missile Launcher (Frag)","Missile Launcher (Krak)","Mortar",
          "Multi-melta","Plasma Cannon","Plasma Gun","Plasma Pistol","Shotgun","Sniper Rifle"],
      70:["Dozer Blade","Extra Armour","Heavy Stubber","Multi-laser"],
      71:["Flak Armour","Carapace Armour","Power Armour","Refractor Field","Camo Cloak","Medi-pack",
          "Storm Bolter","Searchlight"]
    },
    Rulebook:{
      30:["Blast","Large Blast"],31:["Twin-Linked","Sniper"],32:["Barrage","Melta"],36:["Frag Grenades","Defensive Grenades"],
      42:["Power Fist","Power Weapon","Poisoned Weapon","Close Combat Weapon","Close-Combat Weapon"],
      47:["Independent Character"],50:["Force Weapon","Psyker"],62:["Smoke Launchers"],63:["Krak Grenades","Melta Bomb"],
      74:["Counter-Attack","Eternal Warrior"],75:["Fearless","Feel No Pain","Fleet","Furious Charge","Hit and Run","Infiltrate","Move Through Cover"],
      76:["Scouts","Stealth","Stubborn","Relentless"],95:["Deep Strike"]
    }
  }))for(const [page,names] of Object.entries(pages))for(const name of names)guardPages.set(name,{book,printed:+page});
  const aircraft={Capacity:"12 models, excluding Ogryns","Access Points":"3 (one on each side and one at the rear)","Fire Points":"None"};
  const guardStats={
    "Hunter-Killer Missile":{Range:"Unlimited"},
    "Hunting Lance":{"Str.":"5"},
    "Mortar":{Range:"48″",Type:"Heavy 1, Blast, Barrage"},
    "Inferno Cannon":{Range:"Template"},
    "Valkyrie":aircraft,"Vendetta":aircraft
  };
  const guardTopics={
    "Junior Officer":["Orders"],"It's Up to Us, Lads":["Orders"],"Intercept Reserves":["Telepathic Relay"],
    "Tactical Genius":["Supreme Commander"],"Sworn Protector":["Listen up Maggots!"],
    "Summary Execution":["Stubborn","Loyal to the End"],"Never Give Up, Never Surrender!":["Regrouping"],
    "Get Back in the Fight!":["Regrouping","Going to Ground"],
    "Send in the Next Wave":["Taskmaster","Forward, You Dogs!"],
    "Stalk the Enemy":["Desert Raider"],"Cold Steel and Courage":["Gung-ho","Man of Adamantium"],
    "Lasgun":["First Rank, FIRE! Second Rank, FIRE!"],
    "Combined Squad":["Heavy Weapons Teams"],"Chimera":["Mobile Command Vehicle","Amphibious","Heavy Weapons Teams"],
    "Valkyrie":["Grav Chute Insertion","Heavy Weapons Teams"],"Vendetta":["Grav Chute Insertion","Heavy Weapons Teams"],
    "Psychic Choir":["Soulstorm","Weaken Resolve","Ultimate Sanction"],
    "Soulstorm":["Psychic Choir"],"Weaken Resolve":["Psychic Choir"],
    "Leman Russ Tank Ace":["Crack Shot","Lumbering Behemoth"],"Crack Shot":["Leman Russ Tank Ace"],
    "Regimental Standard":["Platoon Standard"],"Platoon Standard":["Regimental Standard"],
    "Hunter-Killer Missile":["Missile Launcher (Krak)"],
    "Large Blast":["Blast"],"Storm Eagle Rockets":["Limited Ammunition"],
    "Griffon Heavy Mortar":["Accurate Bombardment"],"Twin-linked Hydra Autocannon":["Auto-targeting System"],
    "Deathstrike Missile":["T-minus five minutes to launch...and counting"],
    "T-minus five minutes to launch...and counting":["Deathstrike Missile"],
    "Missile Launcher (Frag)":["Missile Launcher (Krak)"],"Missile Launcher (Krak)":["Missile Launcher (Frag)"],
    "Grenade Launcher (Frag)":["Grenade Launcher (Krak)"],"Grenade Launcher (Krak)":["Grenade Launcher (Frag)"]
  };
  function prepareGuard(item){
    if(item.source!=="Imperial Guard"||item.type==="Vehicle"||item.type==="Unit")return;
    if(item.name==="Psyker (Santioned Psykers Only)")item.name="Psyker (Sanctioned Psykers Only)";
    const name=item.name,profile=item.stats;
    if(guardPages.has(name))item.origin=guardPages.get(name);
    if(profile&&Object.hasOwn(guardStats,name)){
      Object.assign(profile,guardStats[name]);
      item.summary=true;
    }
    if(Object.hasOwn(officers,name)){
      const [printed,lead,indices]=officers[name];
      item.text=lead+"\n\n"+indices.map(i=>orders[i][0]).join("\n");
      item.origin={book:"Imperial Guard",printed};
      item.summary=true;
    }else if(Object.hasOwn(guardSummaries,name)){
      const [printed,body]=guardSummaries[name];
      if(profile)profile[item.type==="Weapons"?"Notes":"Description"]=body;
      else item.text=body;
      item.origin={book:"Imperial Guard",printed};
      item.summary=true;
    }
  }
  // Imperial Armour Vol. 1, August 2009 update, command vehicles.
  const tanks={
    "Command Crew":"The command crew has Ballistic Skill 4. The vehicle profile already includes this change.",
    "Grace of the Throne":"Grizmund commands this Mars Alpha Leman Russ. It starts with a battle cannon and hull heavy bolter and uses the usual Leman Russ options. See Command Crew and Best of the Best for the command benefits.",
    "My Boys Love It!":"When Schfeer’s tank forces a Tank Shock test, reduce the enemy unit’s Leadership by 1 for that test.",
    "Veteran Tank Hunters":"Schfeer’s crew adds 1 to its armour penetration rolls.",
    "Best of the Best":"Other tanks under Grizmund can buy multiple Ace Crew skills. Each vehicle can take a given skill only once."
  };

  // The pinned fifth-edition catalogues include old Warhound search terms
  // and Forge World characters. Use exact IDs so these reminders also work
  // before a public download, without changing unrelated namesakes. See
  // docs/supplement-sources.md for editions and the limits of each source.
  const warhound="Apocalypse · Warhound Scout Titan · p. 125";
  const shen="Forge World · Master Harath Shen";
  const supplementReminders=[
    [["f205-10e4-a0df-0ded","271c-f21a-d02a-082c","f955-c063-85ab-1641"],"Agile",warhound,
      "In the Shooting phase the Warhound can shoot normally, fire one primary weapon and move another D6″, or skip shooting and move another 2D6″. Use Fleet of Foot for the extra move."],
    [["a606-4d3e-721a-5e01","1299-87c6-5116-3f53","a144-4749-3646-122d"],"Reactor Meltdown",warhound,
      "Only an Apocalyptic Explosion on the Warhound’s catastrophic damage roll triggers a meltdown. Increase the radius to 6D6″. Every model in that radius takes a Destroyer hit."],
    // IA3 predates fifth edition. Its headings remain searchable, but the
    // applicable Warhound uses the original Apocalypse super-heavy rules.
    [["bc44-05b7-255c-4187"],"Enginseer Repairs","Apocalypse · Damage Control",
      "For the Apocalypse Warhound, use Damage Control in place of this older IA3 rule. At the start of your turn, give up the Titan’s whole turn and roll one D6 per remaining Structure Point. Each 5+ cancels one Weapon Destroyed or Drive Damaged result. You cannot do this while engaged with a gargantuan creature or another super-heavy walker."],
    [["3175-44a2-4b2a-6ff4"],"Leg Armour","Apocalypse · Warhound Scout Titan and fifth-edition Walkers",
      "The Apocalypse Warhound uses walker armour in place of the older IA3 leg rule. In close combat, roll armour penetration against its front armour of 14. Against shooting, use the facing presented to the firer, with 14 at the front, 13 at the side and 12 at the rear."],
    [["052f-fd30-28f5-8c67"],"Targeting","Apocalypse · Super-heavy vehicles",
      "The Apocalypse equivalent of this IA3 rule lets each Warhound weapon choose a different target. Check each gun’s arc of fire, line of sight and range separately."],
    [["3843-a768-1f64-66d4"],"Titan Stomp!","Apocalypse · Super-heavy walkers and gargantuan creatures",
      "For an Apocalypse Warhound, use the stomp attack in place of the older IA3 rule. Instead of normal attacks, roll once to hit each engaged enemy model separately. Charging adds no attacks. Ignore any extra attacks or Destroyer effect from a Titan melee weapon. Driver Stunned prevents stomping until the end of the Titan’s next turn."],
    [["cd13-57f8-3dc3-d05d"],"Titan Tank Shock","Apocalypse · Super-heavy walkers and gargantuan creatures",
      "The Apocalypse equivalent of this IA3 rule lets a Warhound Tank Shock enemies blocking its path, except gargantuan creatures and other super-heavy walkers. Apply −1 Leadership to the enemy’s Morale test. Death or Glory is allowed against front armour 14."],
    [["f2a2-e822-296d-b74d"],"Master of Chirurgery",shen,
      "While Shen lives, his Narthecium gives him and the Space Marine models in the unit he joins Feel No Pain. For rolls granted by his Narthecium, you may re-roll a failed Feel No Pain roll of 1."],
    [["8795-3004-2c2b-8369"],"Pride of the Chapter",shen,
      "While Shen is part of a unit, add 1 to its assault result. Once per Assault phase you may transfer one wound from Shen to another friendly model in the Space Marine infantry unit he has joined. The recipient can attempt any eligible save. Neither benefit applies when Shen is alone."],
    [["5f1e-6fba-d6c3-999b","de13-6f02-6cb0-2d4b"],"Void Hardened Armour","Imperial Armour IX · Blood in the Void · p. 152",
      "Commodus wears void-hardened power armour. Enkomi can choose it instead of a jump pack. Both have a normal 3+ armour save. Dark Void Elite also grants void hardening to Narvaez and his chosen Tactical squad for boarding actions. The scenario effects are unverified here. Check Blood in the Void in Imperial Armour IX, page 152, before applying them."]
  ];
  const supplementTopics={
    "Agile":["Reactor Meltdown","Super-Heavy Walker"],
    "Reactor Meltdown":["Agile","Super-Heavy Walker"],
    "Leg Armour":["Walker","Super-Heavy Walker"],
    "Targeting":["Super-Heavy Vehicle","Agile"],
    "Titan Stomp!":["Super-Heavy Walker","Gargantuan Creature"],
    "Titan Tank Shock":["Super-Heavy Walker","Gargantuan Creature"],
    "Master of Chirurgery":["Narthecium","Pride of the Chapter"],
    "Pride of the Chapter":["Master of Chirurgery"]
  };
  function prepareSupplements(db){
    for(const [ids,name,source,body] of supplementReminders){
      for(const id of ids){
        const item=db.rules[id]||db.profiles[id];
        if(!item||item.name!==name&&!(name==="Master of Chirurgery"&&item.name==="Master of Chirugery"))continue;
        const fields=item.stats||item,field=item.stats?"Description":"text";
        if(fields[field]&&!stub(fields[field]))continue;
        item.name=name;
        item.source=sourceName(item.source)+" · "+source;
        fields[field]=body;
        item.summary=true;
      }
    }
  }
  function prepare(db,game){
    for(const [name,pageOrText,body] of reminders[game]||[]){
      const order=!!body,reserve=game==="hh"&&/^(?:Deep Strike Assault|Flanking Assault|Reserve Reactions)$/.test(name);
      const corePage=game==="fifth"&&({"Leadership Test":8,"Invulnerable Save":20,"Armour Penetration":60,"Morale Test":43,
        "Regrouping":46,"Outflank":94,"Psychic Shooting Attack":50,"Going to Ground":24,
        "Instant Death":26,"Perils of the Warp":50,"Ordnance Barrage":58,"Night Fighting":95})[name];
      db.rules["guide-"+key(name)]={
        name,text:body||pageOrText,summary:true,order,
        source:order?"Imperial Guard":reserve?"Age of Darkness · Reserve actions":game==="hh"?"Age of Darkness · Weapon types":"Warhammer 40,000 5e",
        ...(order?{origin:{book:"Imperial Guard",printed:pageOrText}}:{}),
        ...(corePage?{origin:{book:"Rulebook",printed:corePage}}:{})
      };
    }
    if(game!=="fifth")return;
    prepareSupplements(db);
    db.rules["guide-heavy-weapons-teams"]={
      name:"Heavy Weapons Teams",source:"Imperial Guard",summary:true,origin:{book:"Imperial Guard",printed:29},
      text:"Each two-man team is a single model for play. When it embarks, count two places against the vehicle’s transport capacity."
    };
    const profiles=Object.values(db.profiles), rules=Object.values(db.rules);
    // Some Guard entries point to another codex whose full entry already
    // exists. Resolve only those specific redirects, including plural forms.
    const redirects={
      "Psychic Beacon":rules.find(x=>x.source==="Grey Knights"&&x.name==="Psychic Beacon")?.text,
      "Servo-skull":profiles.find(x=>x.source==="Grey Knights"&&x.name==="Servo-skulls")?.stats.Description,
      "Psyk-out Grenades":profiles.find(x=>x.source==="Grey Knights"&&x.name==="Psyk-out Grenade")?.stats.Description
    };
    function fix(item,fields,k){
      const text=fields[k],origin=citation(text);
      if(!origin)return;
      // These supplement upgrades cite an older Guard book. Page 36 in the
      // fifth-edition codex covers Platoon Command Squads, not these items.
      if(origin.book==="Imperial Guard"&&origin.printed===36&&
        ["Mine Sweeper","Rough Terrain Modification","Track Guards","Improved Comms"].includes(item.name))return;
      item.origin=origin;
      if(Object.hasOwn(corrections,item.name)&&(origin.book==="Imperial Guard"||stub(text))){
        fields[k]=corrections[item.name];item.summary=true;
      }else if(stub(text)&&origin.book==="Grey Knights"&&Object.hasOwn(redirects,item.name)&&redirects[item.name]){
        fields[k]=redirects[item.name];
      }
    }
    for(const item of rules){
      if(/^See IA1, pg\. 21[24]/i.test(item.text)&&Object.hasOwn(tanks,item.name)){
        item.text=tanks[item.name];
        item.summary=true;
        item.source="Imperial Armour I · 2009 update";
      }
      fix(item,item,"text");
      prepareGuard(item);
    }
    for(const item of profiles){
      for(const k of ["Description","Notes","Ability"])fix(item,item.stats,k);
      prepareGuard(item);
    }
  }

  const aliases={
    hh:{"template":"template weapons","one shot":"one use one shot","one use":"one use one shot",
        "large blast":"blast","massive blast":"blast","apocalyptic blast":"blast",
        "get hot":"gets hot","poison":"poisoned","ordinance":"ordnance","ordnance1":"ordnance","sundering":"sunder",
        "assult":"assault","deflagerate":"deflagrate","reaping blows":"reaping blow","master 0crafted":"master crafted",
        "pyromanric desolation":"pyromantic desolation","santic":"sanctic"},
    fifth:{"one shot":"one shot only","scout":"scouts","infiltrators":"infiltrate","turbo boost":"turbo boosters",
        "master of chirugery":"master of chirurgery",
        "frfsrf":"first rank fire second rank fire","fnp":"feel no pain","atsknf":"and they shall know no fear",
        "heavy weapons team":"heavy weapons teams","heavy weapon team":"heavy weapons teams","melta bombs":"melta bomb",
        "morale check":"morale test","morale checks":"morale test","morale tests":"morale test","leadership tests":"leadership test",
        "invulnerable saves":"invulnerable save","regroup test":"regrouping",
        "order":"orders","twinlinked":"twin linked","ignore cover":"ignores cover","look out arrrgh":"look out arghh",
        "poison":"poisoned","one use only":"one shot only","orgnance":"ordnance"},
    tow:{"magic missile":"magic missiles","magic vortex":"magical vortex","armourbane":"armour bane",
         "multiple wound":"multiple wounds","extra attack":"extra attacks","strikes last":"strike last",
         "quick shoot":"quick shot","require two hands":"requires two hands"}
  };
  const ignore=new Set(("an the all normal one two only must may special rule rules models model units unit base bases turn movement "+
    "phase shooting combat weapons weapon hits damage wound wounds attacks attack strength toughness leadership initiative save saves "+
    "armour range points type dice victory example characters character target enemy order army force line light heavy assault "+
    "move charge fire rapid blast template run fast tank vehicle vehicles march skirmish magic transport building formation "+
    "end start test power pistol melee artillery cavalry infantry standard command champion general size roll rolls "+
    "independent important summary notes note special targeting additional effects rules area long short range armour").split(" "));
  const commonPhrases=new Set(["the turn","the unit","the model","the enemy","a unit","a model","special rules","unit type","a weapon","one shot","the game"]);
  function family(name){
    return key(name?.replace(/\s*\([+\dDXx"″ -]+\)\s*$/,""));
  }
  // Old World tables start with a blank row and an alignment row. A few
  // tables have no headings, so leave their first result in the body.
  function blocks(text){
    const parts=[];
    const table=/^[ \t]*\|(?:[ \t]*\|)+[ \t]*\r?\n\|(?::--\|)+[ \t]*\r?\n/gm;
    const row=/[ \t]*\|([\s\S]*?)\|[ \t]*(?:\r?\n|$)/y;
    let last=0;
    for(const m of text.matchAll(table)){
      // A list of special rules can span multiple lines in the same cell.
      const rows=[];
      let end=m.index+m[0].length,match;
      row.lastIndex=end;
      while((match=row.exec(text))){
        rows.push(match[1].split("|").map(s=>s.trim()));
        end=row.lastIndex;
      }
      if(!rows.length)continue;
      if(m.index>last)parts.push({text:text.slice(last,m.index)});
      const head=/^(?:\*{0,2}(?:2?D6|name|troop type|size of game)\b|$)/i.test(rows[0][0])?rows.shift():[];
      parts.push({head,rows});
      last=end;
    }
    if(last<text.length)parts.push({text:text.slice(last)});
    return parts;
  }
  const token=/[\p{L}\d]+(?:['’][\p{L}\d]+)*|&/gu;
  const category=field=>/^(?:unit type|troop type|sub-type)$/i.test(field)?"unit":
    /^(?:type|special rules?|range|gear|spell|equipment)$/i.test(field)?"field":"body";
  const sourceName=s=>(s||"").split(/ · |, p\. /)[0];
  function create(db,game){
    prepare(db,game);
    const candidates=new Map(), starts=new Map(), traits=new Map(), sections=new Map();
    const entries=[],names=aliases[game]||{};
    function register(term,entry){
      if(!term||term.length<3||/^\d+$/.test(term))return;
      if(!candidates.has(term))candidates.set(term,[]);
      candidates.get(term).push(entry);
      const words=term.split(" ");
      starts.set(words[0],Math.max(starts.get(words[0])||0,words.length));
    }
    function add(kind,id,item){
      const term=key(item.name);
      if(!term)return;
      const entry={kind,id,item,term,num:entries.length};
      entries.push(entry);
      if(kind==="section"){
        if(!sections.has(term))sections.set(term,entry);
        if(/^(?:models|units|bases|weapons|summary|example)$/.test(term))return;
      }
      if(kind==="profile"&&/^(?:Unit|Model|Base|Vehicle|Transport|Fortification|Knights and Titans|.*Walker.*|Super-Heavy Vehicle)$/.test(item.type))return;
      if(game==="hh"&&item.name==="Melee Weapon*")return;
      register(term,entry);
      if(/\s*\(X\+?\)$/i.test(item.name))register(key(item.name.replace(/\s*\(X\+?\)$/i,"")),entry);
      if(kind==="rule"&&game==="hh"&&/ (?:unit )?(?:sub )?type$/.test(term)){
        const stem=term.replace(/ (?:unit )?(?:sub )?type$/,"");
        traits.set(stem,entry);
        if(stem!=="heavy")register(stem,entry);
      }
    }
    for(const [id,item] of Object.entries(db.rules))add("rule",id,item);
    for(const [id,item] of Object.entries(db.profiles))add("profile",id,item);
    for(const [id,item] of (db.sections||[]).entries())add("section",id,item);
    for(const [alias,to] of Object.entries(names))if(!candidates.has(alias)){
      for(const entry of candidates.get(to)||[])register(alias,entry);
    }
    function pick(term,ctx={}){
      const mode=category(ctx.field||"");
      if(mode==="unit"&&traits.has(term))return traits.get(term);
      const group=candidates.get(term);
      if(!group)return;
      const source=sourceName(ctx.owner?.source),force=ctx.force;
      let winner,score=-1,ambiguous=false;
      for(const e of group){
        const {item,kind}=e;
        const s=sourceName(item.source);
        if(kind!=="profile"&&(!item.text||stub(item.text)||item.text.length<80&&key(item.text)===e.term))continue;
        if(kind==="profile"&&!Object.values(item.stats).some(v=>v&&v!=="-"&&!stub(v)))continue;
        const core=/^(?:Main Rules|Both Astartes Army Books|Warhammer 40,000 5e|Warhammer The Old World|Core Rulebook|Age of Darkness)/.test(s);
        const weapon=mode==="field"&&/^(?:type|special rules?)$/i.test(ctx.field);
        let rank=kind==="section"?1:kind==="profile"?2:6;
        if(e.term===term)rank+=1;
        if(kind!=="section"){
          // "Command Squad" and "Behind Enemy Lines" otherwise open Marine
          // and Wolf Scout rules while reading Guard orders and operations.
          if(game==="fifth"&&source==="Imperial Guard"&&!core&&s!==source&&s!==ctx.owner?.origin?.book)continue;
          if(core)rank+=6;
          if(game==="hh"&&term.startsWith("legiones astartes ")&&/^LA - /.test(s))rank+=12;
          if(s&&s===force)rank+=7;
          if(s&&s===source)rank+=8;
          if(item.order&&force!=="Imperial Guard"&&!/^Imperial Guard|Death Korps/.test(source)&&ctx.owner)continue;
          if(game==="fifth"&&weapon&&s==="Warhammer 40,000 5e Rulebook")rank+=30;
          if(game==="hh"&&weapon&&term==="psy shock"&&s==="Liber Imperium")rank+=16;
          if(game==="hh"&&weapon&&term==="fearsome ruin"&&item.text?.includes("a weapon with this"))rank+=16;
          if(game==="fifth"&&term==="heavy"&&mode==="unit"&&s.endsWith("Rulebook"))continue;
        }
        if(rank>score){score=rank;winner=e;ambiguous=false;}
        else if(rank===score&&rank<10){
          const body=x=>x.text||JSON.stringify(x.stats);
          if(key(body(winner.item))!==key(body(item)))ambiguous=true;
        }
      }
      if(!ambiguous)return winner;
    }
    function resolve(label,ctx={}){
      const base=label.trim().replace(/\s*\((?:[+X\dD"″/ -]+|[a-z]+ only)\)\s*$/i,"")
        .replace(/\s+(?:\d+|\d*d\d+)(?:\+\d+)?$/i,"");
      return pick(key(label),ctx)||pick(key(base),ctx);
    }
    // Match the longest complete name, preserving the actual printed value,
    // punctuation and case. Links are rendered lazily, so cycles are safe.
    function links(value,ctx={}){
      const mode=category(ctx.field||""), prose=mode==="body";
      const tokens=Array.from(value.matchAll(token),m=>({start:m.index,end:m.index+m[0].length,word:key(m[0])}));
      const found=[],seen=new Set(),owner=family(ctx.owner?.name);
      for(let i=0;i<tokens.length;i++){
        const t=tokens[i],limit=starts.get(t.word);
        if(!limit)continue;
        if(game==="fifth"&&prose&&ctx.owner?.source==="Imperial Guard"&&
          ((t.word==="fleet"&&/officer of the\s+$/i.test(value.slice(0,t.start)))||
           (t.word==="ordnance"&&/master of\s+$/i.test(value.slice(0,t.start)))))continue;
        let best,term="";
        for(let j=i;j<Math.min(i+limit,tokens.length);j++){
          const w=tokens[j];
          if(j>i&&/[.;:\n!?/]/.test(value.slice(tokens[j-1].end,w.start))&&t.word!=="first"&&t.word!=="move")break;
          term+=(j===i?"":" ")+w.word;
          const prayer=game==="tow"&&term==="prayer"&&ctx.owner?.name==="Battle Howl";
          if(!candidates.has(term)&&!prayer)continue;
          if(prose&&commonPhrases.has(term))continue;
          const typed=prose&&/^(?:heavy|assault|pistol|melee|blast|template)$/.test(term)&&/^\s+(?:weapons?\b|\d+\b)/i.test(value.slice(w.end));
          if(prose&&j===i&&!typed&&(ignore.has(term)||term.length<4||!/[A-Z]/.test(value[t.start])&&!/^(?:orders|twinlinked|bolter|lasgun|outflank)$/.test(term)))continue;
          const match=pick(prayer?"prayers of ulric":term,typed?{...ctx,field:"Type"}:ctx);
          if(!match)continue;
          if(prose&&match.kind==="profile"&&j===i&&!/^(?:Spell|Psychic Power|Wargear Item|Ability|Weapons?)$/.test(match.item.type))continue;
          best={start:t.start,end:w.end,index:j,entry:match};
        }
        if(!best)continue;
        i=best.index;
        if(value.slice(t.start,best.end).includes("(")){
          const closing=value.slice(best.end).match(/^[+"″]*\)/);
          if(closing)best.end+=closing[0].length;
        }
        const tail=value.slice(best.end);
        const suffix=tail.match(/^\s*\([\dDXx+″" /-]+\)/)||(!prose&&tail.match(/^\s+(?:\d*D\d+|\d+)(?:\+\d+)?\b/i));
        if(suffix){
          best.end+=suffix[0].length;
          const exact=pick(key(value.slice(t.start,best.end)),ctx);
          if(exact)best.entry=exact;
          while(tokens[i+1]?.start<best.end)i++;
        }
        if((prose||!ctx.owner?.stats||best.entry.kind==="profile")&&family(best.entry.item.name)===owner)continue;
        if(seen.has(best.entry.num)&&prose)continue;
        if(prose&&best.entry.kind==="section"&&tokens[best.index]===t)continue;
        seen.add(best.entry.num);
        found.push(best);
      }
      return found;
    }
    function related(item,force){
      const name=key(item.name);
      const targets=[];
      if(game==="tow"&&name==="giants club")targets.push("Giant Attacks");
      if(game==="tow"&&name==="bonegrinder giants club")targets.push("Bonegrinder Giant Attacks");
      if(game==="hh"&&item.name.endsWith("Legion Inductii Template")){
        targets.push("Inductii Sub-type");
        const legion=item.name.split(" Legion Inductii")[0];
        const trait={"White Scars":"Proof of Valour","World Eaters":"Ravening Madmen","Space Wolves":"Headstrong",
          "Blood Angels":"The Revenant Legion","Salamanders":"Wargear of Heroes","Night Lords":"Unscrupulous Murderers",
          "Word Bearers":"Empty Vessels","Sons of Horus":"Creed of Brutality","Emperor’s Children":"Perfection Embodied"}[legion];
        if(trait)targets.push(trait);
      }
      if(game==="hh"&&name==="archmagos anacharis scoria")targets.push("Rites of the Beast","Patris Cybernetica","Pride of Place");
      if(game==="fifth"&&item.order){
        if(name==="orders")targets.push(...orders.slice(1).map(o=>o[0]));
        else targets.push("Orders");
      }
      if(game==="fifth"&&item.source==="Imperial Guard"&&Object.hasOwn(guardTopics,item.name))
        targets.push(...guardTopics[item.name]);
      if(game==="fifth"&&item.summary&&Object.hasOwn(supplementTopics,item.name))
        targets.push(...supplementTopics[item.name]);
      if(game==="tow"&&["detachment","regimental unit"].includes(name)){
        targets.push("Creating a Detachment","Creating a Regimental Unit","Detachment Special Rules",
          "Regimental Deployment","Regimental Leadership","Regimental Psychology");
      }
      return targets.map(s=>resolve(s,{owner:item,force})).filter(Boolean);
    }
    return {resolve,links,entries,sections,related};
  }
  return {create,stub,key,blocks};
})();
if(typeof module!=="undefined")module.exports=References;
