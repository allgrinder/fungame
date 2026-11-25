// PROTOTYPE - NOT FOR PRODUCTION
// Question: Macht es Spaß, Truppen in Echtzeit über ein echtes Wegenetz zu verteilen, wenn die Gefechte realistisch-autonom ablaufen?
// Date: 2026-11-25
// The German commander: reads the board every few seconds, reinforces threatened nodes,
// counterattacks where it is stronger, buys troops, and fires mortars at concentrations.
'use strict';
const AI = (() => {
  let next = 0;
  const SIDE = 'de', FOE = 'us';
  const VALUE = { stlo: 10, bridge: 4, madeleine: 4, h122: 5, sgm: 5, mesnil: 3, rampan: 2, us_hq: 8 };

  function garrison(S, id, side) {
    let s = 0; for (const sq of S.squads) if (sq.side === side && sq.node === id && sq.state !== 'moving') s += Sim.strength(sq); return s;
  }
  // enemy strength at or marching on a node
  function threat(S, n, side) {
    let s = 0; const foe = Sim.ENEMY[side];
    for (const sq of S.squads) {
      if (sq.side !== foe) continue;
      const d = Math.hypot(sq.x - n.x, sq.z - n.z);
      const heading = sq.hops && sq.hops[sq.hops.length - 1] === n.id;
      if (d < 450 || heading) s += Sim.strength(sq);
    }
    return s;
  }
  function reset() { next = 0; }
  function step(S) {
    if (S.t < next || S.over) return;
    next = S.t + tune.ai_think;
    // buy: answer tanks with tanks once they are available, otherwise infantry with MGs
    const foeTanks = S.squads.filter(q => q.side === FOE && q.type === 'tank').length;
    const ownTanks = S.squads.filter(q => q.side === SIDE && q.type === 'tank').length;
    const mgs = S.squads.filter(q => q.side === SIDE && q.type === 'mg').length;
    const rifles = S.squads.filter(q => q.side === SIDE && q.type === 'rifle').length;
    let want = mgs * 2 < rifles ? 'mg' : 'rifle';
    if (S.t >= tune.ai_tank_time && ownTanks < Math.max(1, foeTanks)) want = 'tank';
    if (S.supply[SIDE] >= tune['cost_' + want]) Sim.buy(SIDE, want);

    const mine = S.nodes.filter(n => n.owner === SIDE);
    // 1. defend: move strength to the most threatened node from its quieter neighbours
    let worst = null, wv = 0;
    for (const n of mine) {
      const need = threat(S, n, SIDE) * 1.1 - garrison(S, n.id, SIDE);
      const v = need * (VALUE[n.id] || 2);
      if (need > 0.5 && v > wv) { wv = v; worst = n; }
    }
    if (worst) {
      for (const nb of Sim.neighbours(worst.id)) {
        const o = Sim.nodeById(nb);
        if (o.owner !== SIDE) continue;
        const spare = garrison(S, nb, SIDE) - threat(S, o, SIDE) - 1;
        if (spare > 1) { Sim.send(SIDE, nb, worst.id, 0.5); break; }
      }
    }
    // 2. counterattack after the first minutes
    if (S.t > tune.ai_first_attack) {
      let best = null, bs = 0;
      for (const n of mine) {
        const g = garrison(S, n.id, SIDE), keep = threat(S, n, SIDE) + (n.id === 'stlo' ? 3 : 1);
        if (g - keep < 1.5) continue;
        for (const nb of Sim.neighbours(n.id)) {
          const o = Sim.nodeById(nb); if (o.owner === SIDE) continue;
          const enemy = garrison(S, nb, FOE) + threat(S, o, FOE) * 0.3;
          const ratio = (g - keep) / (enemy + 0.3);
          if (ratio < tune.ai_attack_ratio) continue;
          const sc = (VALUE[nb] || 2) * Math.min(ratio, 3) - enemy;
          if (sc > bs) { bs = sc; best = [n.id, nb, Math.min(0.85, (g - keep) / g)]; }
        }
      }
      if (best) { Sim.send(SIDE, best[0], best[1], best[2]); }
    }
    // 3. feed reinforcements forward from Saint-Lô
    const home = garrison(S, 'stlo', SIDE), homeThreat = threat(S, Sim.nodeById('stlo'), SIDE);
    if (home > homeThreat + 4) {
      const front = mine.filter(n => n.id !== 'stlo').sort((a, b) => threat(S, b, SIDE) - threat(S, a, SIDE))[0];
      if (front) Sim.send(SIDE, 'stlo', front.id, 0.4);
    }
    // 4. mortars on the thickest American concentration in view
    if (S.cooldown[SIDE].arty <= 0) {
      let tgt = null, tv = 2.4;
      for (const sq of S.squads) {
        if (sq.side !== FOE || sq.type === 'tank') continue;
        let v = 0; for (const o of S.squads) if (o.side === FOE && Math.hypot(o.x - sq.x, o.z - sq.z) < 70) v += Sim.strength(o);
        const seen = S.squads.some(o => o.side === SIDE && Math.hypot(o.x - sq.x, o.z - sq.z) < 700);
        if (seen && v > tv) { tv = v; tgt = sq; }
      }
      if (tgt) Sim.callArty(SIDE, tgt.x, tgt.z);
    }
  }
  return { step, reset };
})();
