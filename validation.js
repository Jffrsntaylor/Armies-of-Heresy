"use strict";

// Advisory checks for one standard fifth edition Guard detachment. They consume
// evaluated choices only, so hidden upgrades and removed squads don't count.
const Validation = (() => {
  // Rulebook pp. 67, 87, Guard pp. 89, 93, 96, 99. Count top-level purchases.
  const chart = [["HQ",1,2],["Troops",2,6],["Elites",0,3],["Fast Attack",0,3],["Heavy Support",0,3]];
  const outsideChart = new Map([["Ministorum Priest",5],["Techpriest Enginseer",2]]);
  const unique = new Set([
    "Lord Castellan Creed", "Colour Sergeant Kell", "Colonel 'Iron Hand' Straken", "Nork Deddog",
    "Commissar Yarrick", "Guardsman Marbo", "Commander Chenkov", "Captain Al'rahem",
    "Gunnery Sergeant 'Stonetooth' Harker", "Sergeant Lukas Bastonne", "Mogul Kamir",
    "Knight Commander Pask",
    // Additional roster limits from the Guard catalogue's Imperial Armour entries.
    "General Grizmund", "General Myndoras Odon", "Colonel 'Snake' Stranski",
    "Inquisitor Solomon Lok", "Captain Obadiah Schfeer"
  ]);
  const supplementary = new Set([
    "Centaur (dedicated transport)", "Sabre Gun Defence Platform Squad", "Tallarn Mukaali Riders",
    "Leman Russ Conqueror", "Leman Russ Annihilator", "Imperial Mine Plough", "Use Imperial Armour version"
  ]);

  function check(db, army, evaluated) {
    if (db.edition !== "fifth") return null;
    const guard = db.factions.find(f => f.name === "Imperial Guard");
    if (!guard || !army.forces.includes(guard.id)) return null;
    const primary = army.forces[0] === guard.id;
    const units = army.units.filter(u => u.faction === guard.id);
    const slots = primary ? chart.map(([role,min,max]) => ({role,min,max,count:0})) : [];
    const issues = [];
    const total = army.units.reduce((sum,u) => sum + evaluated.get(u.key).cost,0);
    if (total > army.limit) issues.push({kind:"budget",message:`Over the points limit by ${total - army.limit} pts.`});
    if (army.forces.length > 1) issues.push({kind:"allies",review:true,message:primary
      ? "Only Imperial Guard selections count towards this chart. Check allied rules separately."
      : "Checking Imperial Guard allies only. Confirm allied slots and your primary force separately."});

    const hasChenkov = units.some(u => evaluated.get(u.key).chosen.some(c => c.n.name === "Commander Chenkov"));
    const hasGrizmund = units.some(u => evaluated.get(u.key).root.name === "General Grizmund");
    const seen = new Set();
    const support = new Map();
    for (const unit of units) {
      const r = evaluated.get(unit.key);
      const {name,role} = r.root;
      const issue = (message,review=false) => issues.push({key:unit.key,message,review});
      if (outsideChart.has(name)) {
        const count = (support.get(name) || 0) + 1;
        support.set(name,count);
        if (count > outsideChart.get(name))
          issue(`Take up to ${outsideChart.get(name)} ${name}s per army. They use no HQ slots.`);
      } else {
        const slot = slots.find(s => s.role === role);
        if (slot) slot.count++;
      }
      if (unit.extras?.length) issue("Custom items count towards points. Check their rules separately.",true);

      // A platoon's own report aggregates warnings from its squads. Preserve
      // their individual targets without repeating the aggregate text.
      const warnings = new Set(r.warnings);
      for (const s of r.squads || []) for (const w of s.report.warnings) warnings.delete(w);
      for (const warning of warnings) issue(warning);
      for (const squad of r.squads || [{report:r}]) {
        const {report,path} = squad;
        const warn = path ? (message,review=false) =>
          issues.push({key:unit.key,path,message:squad.label + " · " + message,review}) : issue;
        if (path) for (const warning of report.warnings) warn(warning);
        for (const c of report.chosen) {
          const character = c.n.name;
          // Some Imperial Armour units have a model with the same name.
          if (!unique.has(character) || (c.depth && character === report.root.name)) continue;
          if (seen.has(character) || c.copies > 1)
            warn(character + " is unique. Keep only one in the army.");
          seen.add(character);
        }
        checkOptions(report, warn, hasChenkov, hasGrizmund);
      }
    }
    for (const {role,min,max,count} of slots) {
      if (count < min) issues.push({kind:"slot",role,message:`Add ${min-count} more ${role} ${min-count === 1 ? "choice" : "choices"}.`});
      if (count > max) issues.push({kind:"slot",role,message:`${role} exceeds the ${max}-slot limit by ${count-max}.`});
    }
    return {slots,issues,hasChenkov};
  }

  function checkOptions(report, warn, hasChenkov, hasGrizmund) {
    const {chosen,root} = report;
    const picks = new Map();
    for (const {n,copies} of chosen) picks.set(n.name,(picks.get(n.name) || 0) + copies);
    const has = name => picks.has(name);
    const count = name => picks.get(name) || 0;
    // Guard pp. 91, 97–98. Kell doesn't require Creed. Chenkov can be
    // anywhere in the army, even in a different platoon.
    if (has("Send in the Next Wave") && !hasChenkov)
      warn("Send in the Next Wave requires Commander Chenkov in the army.");
    if (has("Colour Sergeant Kell") && has("Veteran with regimental standard"))
      warn("Kell carries the regimental standard. Remove the other standard bearer.");
    if (has("Nork Deddog") && has("Bodyguard"))
      warn("Choose Nork Deddog or regular Bodyguards.");
    if (has("Gunnery Sergeant 'Stonetooth' Harker") && has("Grenadiers"))
      warn("Harker cannot lead Grenadiers. Change the sergeant or remove that doctrine.");
    if (root.name === "Veteran Squad" && count("Veteran with special weapon") + count("Veteran with heavy flamer") > 3)
      warn("A Veteran Squad can take three special weapons in total, including the heavy flamer.");

    const chimera = has("Chimera (dedicated transport)");
    const centaur = has("Centaur (dedicated transport)");
    if (chimera && centaur) warn("Choose one dedicated transport for this squad.");
    // A squad can still buy a Chimera and deploy on foot (Guard pp. 42, 94, 99).
    if (chimera && root.name === "Ogryn Squad" && report.models > 6)
      warn("Only six Ogryns fit in a Chimera. This squad must deploy outside it.",true);
    if (centaur && root.name === "Storm Trooper Squad" && count("Storm Trooper") + count("Storm Trooper with special weapon") > 4)
      warn("A Centaur can carry five Storm Troopers including their sergeant.",true);

    // The public graph only marks supplemental roots. Recognise nested
    // options separately and check the dependencies encoded in the catalogue.
    const parents = new Map(chosen.map(c => [c.path,c.n.name]));
    const parent = path => path.slice(0,path.lastIndexOf("/"));
    const inGroup = (c,name) => parents.get(parent(c.path)) === name;
    const crew = chosen.some(c => inGroup(c,"Crew skills (General Grizmund)"));
    const versions = new Set(chosen.filter(c => c.n.name === "Use Imperial Armour version")
      .map(c => parent(parent(c.path))));
    const coaxial = chosen.some(c => inGroup(c,"Co-axial weapon (Imperial Armour version)") &&
      !versions.has(parent(parent(c.path))));
    const missiles = root.name === "Manticore Rocket Launcher" && (has("Sky Eagle Rockets") || has("Manticore Missile"));
    if (crew && !hasGrizmund) warn("Veteran crew skills require General Grizmund in the army.");
    if (coaxial || (missiles && !has("Use Imperial Armour version")))
      warn("Select the Imperial Armour version to use " + (coaxial ? "a co-axial weapon." : "these missiles."));
    if (has("Mogul Kamir") && has("Tallarn Mukaali Riders"))
      warn("Mogul Kamir cannot lead Tallarn Mukaali Riders.");
    const turret = chosen.some(c => inGroup(c,"Turret weapon") &&
      ["Autocannon","Twin-linked Heavy Bolter"].includes(c.n.name));
    if (root.expansion || chosen.some(c => supplementary.has(c.n.name)) || turret)
      warn("Check Imperial Armour eligibility, slots and costs separately.",true);
  }

  return {check};
})();
if (typeof module !== "undefined") module.exports = Validation;
