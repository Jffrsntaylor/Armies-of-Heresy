"use strict";

// Only mutable battle data goes into a save. Unit profiles and wound limits
// stay on the roster-derived descriptors supplied by BattleUnits.
const BattleState = (() => {
  function phases(game) {
    return game === "tow"
      ? ["Strategy","Movement","Shooting","Combat"]
      : ["Movement","Shooting","Assault"];
  }

  function create(game,units,first="own") {
    return {
      game,round:1,phase:phases(game)[0],side:first,first,
      units:Object.fromEntries(units.map(u => [u.id,{status:[],done:[],damage:{}}])),
      orders:[]
    };
  }

  function advance(state) {
    const sequence = phases(state.game);
    const next = sequence.indexOf(state.phase) + 1;
    if (next < sequence.length) {
      state.phase = sequence[next];
      return;
    }
    state.phase = sequence[0];
    state.side = state.side === "own" ? "enemy" : "own";
    if (state.side === state.first) state.round++;
    state.orders.length = 0;
    for (const row of Object.values(state.units)) row.done.length = 0;
  }

  function flip(list,label) {
    const i = list.indexOf(label);
    if (i < 0) list.push(label);
    else list.splice(i,1);
  }

  function mark(unit,state) {
    flip(state.units[unit.id].done,state.phase);
  }

  // Flattened indices never move when a model dies. An absent damage entry
  // means full wounds, including on a model that was restored after a loss.
  function capacity(unit,index) {
    if (!Number.isInteger(index) || index < 0) return 0;
    for (const track of unit.tracks) {
      if (index < track.count) return track.wounds;
      index -= track.count;
    }
    return 0;
  }

  function health(unit,state,index) {
    return Math.max(0,capacity(unit,index) - (state.units[unit.id].damage[index] || 0));
  }

  function remaining(unit,state) {
    let alive = unit.max;
    const {damage} = state.units[unit.id];
    for (const index of Object.keys(damage)) {
      const limit = capacity(unit,+index);
      if (limit && damage[index] >= limit) alive--;
    }
    return alive;
  }

  function syncDestroyed(unit,state) {
    const row = state.units[unit.id];
    const lost = remaining(unit,state) === 0;
    if (row.status.includes("Destroyed") === lost) return;
    flip(row.status,"Destroyed");
    if (lost) row.destroyedAt = {round:state.round,side:state.side};
    else delete row.destroyedAt;
  }

  function wound(unit,state,index,delta) {
    const limit = capacity(unit,index);
    if (!limit || !Number.isInteger(delta)) return;
    const {damage} = state.units[unit.id];
    const lost = Math.min(limit,(damage[index] || 0) - delta);
    if (lost > 0) damage[index] = lost;
    else delete damage[index];
    syncDestroyed(unit,state);
  }

  function adjust(unit,state,delta) {
    if (!Number.isInteger(delta) || !delta) return;
    const {damage} = state.units[unit.id];
    // BattleUnits puts regular troops first and officers last. Reverse that
    // order for reinforcements. Only dead models can be restored this way.
    const restore = delta > 0;
    const step = restore ? -1 : 1;
    let left = Math.abs(delta);
    for (let i = restore ? unit.max-1 : 0; left && i >= 0 && i < unit.max; i += step) {
      const limit = capacity(unit,i);
      const dead = (damage[i] || 0) >= limit;
      if (dead !== restore) continue;
      if (restore) delete damage[i];
      else damage[i] = limit;
      left--;
    }
    syncDestroyed(unit,state);
  }

  function toggle(unit,state,label) {
    if (label === "Destroyed") {
      adjust(unit,state,remaining(unit,state) ? -unit.max : unit.max);
    } else {
      flip(state.units[unit.id].status,label);
    }
  }

  // Guard pp. 65, 97. Chenkov unlocks the purchase when building the list.
  // His own command squad also references the rule but cannot be replaced.
  function canWave(unit,units,state) {
    return state.game === "fifth" && unit.report?.root?.name === "Conscripts" &&
      !!state.units[unit.id] &&
      !!unit.report.chosen?.some(c => c.n.kind === "item" && c.n.name === "Send in the Next Wave") &&
      units.some(u => state.units[u.id] && u.report?.chosen?.some(c =>
        c.n.kind === "model" && c.n.name === "Commander Chenkov"));
  }

  function waveReason(unit,units,state) {
    if (!canWave(unit,units,state))
      return "Only fifth edition Conscripts with Send in the Next Wave and Chenkov in the starting army can return.";
    if (remaining(unit,state)) return "Only a destroyed Conscript squad can return.";
    const lost = state.units[unit.id].destroyedAt;
    if (!lost) return "No destruction turn was saved. Check the timing and restore the squad manually.";
    // An enemy acting first can destroy a squad just before our Movement in
    // the same round. Count player turns to handle both possible turn orders.
    const turn = when => 2*(when.round-1) + (when.side === state.first ? 0 : 1);
    const due = turn(lost) + (lost.side === "own" ? 2 : 1);
    const now = turn(state);
    if (now < due) return `Return at the start of your next Movement phase in round ${1+Math.floor(due/2)}.`;
    if (now > due || state.phase !== "Movement") return "This squad missed its next Movement phase.";
    return "";
  }

  function wave(unit,units,state) {
    const reason = waveReason(unit,units,state);
    if (reason) return reason;
    adjust(unit,state,unit.max);
    const row = state.units[unit.id];
    row.status.length = 0;
    row.done.length = 0;
    return "";
  }

  return {create,phases,advance,remaining,health,wound,adjust,toggle,mark,canWave,waveReason,wave};
})();
if (typeof module !== "undefined") module.exports = BattleState;
