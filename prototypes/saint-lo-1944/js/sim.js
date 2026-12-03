// PROTOTYPE - NOT FOR PRODUCTION
// Question: Macht es Spaß, Truppen in Echtzeit über ein echtes Wegenetz zu verteilen, wenn die Gefechte realistisch-autonom ablaufen?
// Date: 2026-11-25
// The simulation: nodes on the road network, supply and encirclement, squads that march,
// deploy into cover, fight with suppression and angle-dependent armour, artillery and smoke.
// Runs on the fixed step; every random call goes through rng().
'use strict';
const Sim = (() => {
  const M = World.M;
  // Every unit type, per side. Vehicles (veh) have armour, hit points and a gun with a penetration
  // table (mm at 100, 500, 1000, 1500 m); the rest are crews of men who can be shot one by one.
  const TYPES = {
    rifle: { us: { name: 'Schützengruppe', men: 12, at: 'Bazooka', atPen: 90 }, de: { name: 'Grenadiergruppe', men: 10, at: 'Panzerfaust', atPen: 160 }, str: 1 },
    mg: { us: { name: 'MG-Trupp .30', men: 5 }, de: { name: 'MG-42-Trupp', men: 5 }, str: 1.6 },
    mortar: { us: { name: 'Mörsertrupp 81 mm', men: 5 }, de: { name: 'Granatwerfer 8 cm', men: 5 }, str: 1.3 },
    at: { de: { name: 'Pak 40', men: 4, pen: [143, 135, 116, 98] }, str: 3 },
    tank: { us: { name: 'M4 Sherman', men: 5, pen: [104, 93, 81, 70], armor: { front: 93, side: 38, rear: 38 } },
            de: { name: 'Panzer IV H', men: 5, pen: [130, 118, 104, 92], armor: { front: 80, side: 30, rear: 20 } }, str: 7, veh: true },
    rhino: { us: { name: 'Sherman „Rhino“', men: 5, pen: [104, 93, 81, 70], armor: { front: 93, side: 38, rear: 38 } }, str: 7, veh: true },
    td: { us: { name: 'M10 Wolverine', men: 5, pen: [125, 116, 102, 89], armor: { front: 62, side: 25, rear: 19 }, open: true },
          de: { name: 'StuG III G', men: 4, pen: [130, 118, 104, 92], armor: { front: 80, side: 30, rear: 30 }, casemate: true, low: true }, str: 6, veh: true },
  };
  const veh = sq => !!TYPES[sq.type].veh;
  // which unit types each side can call up
  const ROSTER = { us: ['rifle', 'mg', 'mortar', 'tank', 'rhino', 'td'], de: ['rifle', 'mg', 'mortar', 'at', 'tank', 'td'] };
  // penetration by range: 100, 500, 1000, 1500 m (KwK 40 L/48 vs 75 mm M3, APCBC, mm at 0 degrees)
  function penAt(tab, d) {
    const r = [100, 500, 1000, 1500]; if (d <= 100) return tab[0];
    for (let i = 1; i < 4; i++) if (d <= r[i]) return tab[i - 1] + (tab[i] - tab[i - 1]) * (d - r[i - 1]) / (r[i] - r[i - 1]);
    return tab[3];
  }
  const ENEMY = { us: 'de', de: 'us' };
  // what holding a node is worth, beyond the ground itself (shown under its name)
  const BONUS = {
    h122: { text: 'Artilleriebeobachtung: Feuer schneller bereit', arty: 0.6 },
    mesnil: { text: 'Höhenrücken: Artilleriebeobachtung', arty: 0.8 },
    bridge: { text: 'Vire-Übergang: +Nachschub', supply: 0.8 },
    madeleine: { text: 'Straße nach Bayeux: +Nachschub', supply: 0.6 },
    rampan: { text: 'Weiler: +Nachschub', supply: 0.35 },
    sgm: { text: 'Dorf: +Nachschub', supply: 0.35 },
  };
  function artyFactor(side) {
    let f = 1; for (const n of S.nodes) if (n.owner === side && n.connected && BONUS[n.id] && BONUS[n.id].arty) f *= BONUS[n.id].arty;
    return f;
  }
  let S;   // the whole simulation state lives here, so window.game.state can report it

  function nodeById(id) { return S.nodes.find(n => n.id === id); }
  function edgePath(a, b) {
    for (const e of M.edges) {
      if (e.a === a && e.b === b) return e.path;
      if (e.b === a && e.a === b) return e.path.slice().reverse();
    }
    return null;
  }
  const neighbours = id => M.edges.filter(e => e.a === id || e.b === id).map(e => e.a === id ? e.b : e.a);
  // shortest route through the graph; enemy-held nodes end a route (units stop to fight there)
  function route(from, to, side) {
    const dist = { [from]: 0 }, prev = {}, open = [from];
    while (open.length) {
      open.sort((a, b) => dist[a] - dist[b]); const u = open.shift();
      if (u === to) break;
      const nu = nodeById(u);
      if (u !== from && nu.owner !== side) continue;    // cannot pass through a node you do not hold
      for (const e of M.edges) {
        if (e.a !== u && e.b !== u) continue;
        const v = e.a === u ? e.b : e.a, nd = dist[u] + e.len;
        if (dist[v] === undefined || nd < dist[v]) { dist[v] = nd; prev[v] = u; if (!open.includes(v)) open.push(v); }
      }
    }
    if (dist[to] === undefined) return null;
    const hops = [to]; while (hops[0] !== from) hops.unshift(prev[hops[0]]);
    return hops;
  }

  // ---- setup ----------------------------------------------------------------------------
  function reset() {
    S = {
      t: 0, nextId: 1, over: null,
      supply: { us: tune.supply_start, de: tune.supply_start * 0.8 },
      nodes: M.nodes.map(n => ({ id: n.id, name: n.name, sub: n.sub, kind: n.kind, owner: n.owner, x: n.pos[0], z: n.pos[1],
        cap: n.owner === 'us' ? 1 : n.owner === 'de' ? -1 : 0, connected: true, cover: (M.cover[n.id] || []).map(c => ({ x: c[0], z: c[1], kind: c[2], by: 0 })) })),
      squads: [], wrecks: [], shells: [], smokes: [], corpses: [],
      cooldown: { us: { arty: 10, smoke: 0, air: 45 }, de: { arty: 40, smoke: 30, air: 1e9 } },
      planes: [], alerts: [], alertAt: {}, dom: { us: null, de: null },
      rain: 0, showers: [],    // July 1944 was one of the wettest in years: passing showers
      stats: { us: { lost: 0, killed: 0, tanksLost: 0 }, de: { lost: 0, killed: 0, tanksLost: 0 } },
      fx: [],       // one-step events for the renderer and audio: shots, hits, explosions
      log: [],      // messages for the HUD
    };
    // a shower every few minutes, each one to two minutes long
    for (let t = 150 + rng() * 120; t < 7200; t += 220 + rng() * 260) S.showers.push([t, t + 60 + rng() * 70]);
    const G = (node, side, list) => list.forEach(t => spawn(side, t, node));
    G('us_hq', 'us', ['rifle', 'rifle', 'rifle', 'mg', 'tank']);
    G('sgm', 'us', ['rifle', 'rifle', 'mg', 'mortar']);
    G('stlo', 'de', ['rifle', 'rifle', 'mg']);
    G('h122', 'de', ['rifle', 'mg']);
    G('madeleine', 'de', ['rifle', 'mg', 'at']);
    G('stlo', 'de', ['mortar']);
    G('bridge', 'de', ['rifle']);
    return S;
  }

  function spawn(side, type, nodeId) {
    const n = nodeById(nodeId), spec = TYPES[type][side];
    const sq = {
      id: S.nextId++, side, type, name: spec.name, node: nodeId, dest: null, hops: null, path: null, pi: 0,
      x: n.x + (rng() - 0.5) * 30, z: n.z + (rng() - 0.5) * 30, heading: side === 'us' ? Math.PI / 2 : -Math.PI / 2, turret: 0,
      men: Array.from({ length: spec.men }, (_, i) => ({ alive: true, ox: 0, oz: 0, prone: 0, ph: rng() * 6.28 })),
      supp: 0, lastHit: -99, cool: rng() * 2, atCool: rng() * 4, mgCool: rng(), target: null, state: 'garrison',
      slot: null, hp: TYPES[type].veh ? 2 : 0, moving: false, engagedUntil: -1, retreat: false, spawnT: S.t,
    };
    S.squads.push(sq); placeAtNode(sq, n);
    return sq;
  }
  const alive = sq => veh(sq) ? sq.hp > 0 : sq.men.some(m => m.alive);
  const menAlive = sq => sq.men.reduce((a, m) => a + (m.alive ? 1 : 0), 0);
  const strength = sq => veh(sq) ? (sq.hp > 0 ? TYPES[sq.type].str : 0) : menAlive(sq) / sq.men.length * TYPES[sq.type].str;

  // ---- cover: take a hedge or a building facing the threat --------------------------------
  function threatDir(n, side) {
    let bx = 0, bz = 0;
    for (const nb of neighbours(n.id)) { const o = nodeById(nb); if (o.owner !== side) { bx += o.x - n.x; bz += o.z - n.z; } }
    for (const sq of S.squads) if (sq.side !== side && Math.hypot(sq.x - n.x, sq.z - n.z) < 900) { bx += (sq.x - n.x) * 3; bz += (sq.z - n.z) * 3; }
    const l = Math.hypot(bx, bz) || 1; return [bx / l, bz / l];
  }
  function placeAtNode(sq, n) {
    if (sq.slot) { sq.slot.by = 0; sq.slot = null; }
    const [tx, tz] = threatDir(n, sq.side);
    if (veh(sq)) {
      // tanks hold on the road or open ground near the centre, hull toward the threat
      const k = S.squads.filter(o => o.node === n.id && veh(o) && o !== sq).length;
      sq.goal = { x: n.x + tx * 30 - tz * (k * 16 - 8), z: n.z + tz * 30 + tx * (k * 16 - 8) };
      sq.face = Math.atan2(tz, tx);
      return;
    }
    let best = null, bs = -1e9;
    for (const c of n.cover) {
      if (c.by) continue;
      const dx = c.x - n.x, dz = c.z - n.z, d = Math.hypot(dx, dz) || 1;
      const front = (dx * tx + dz * tz) / d;
      const s = front * 60 - Math.abs(d - 90) * 0.4 + (c.kind === 2 ? 25 : 0) + (sq.type === 'mg' ? front * 30 : 0) + rng() * 12;
      if (s > bs) { bs = s; best = c; }
    }
    if (best) { best.by = sq.id; sq.slot = best; sq.goal = { x: best.x - tx * 3, z: best.z - tz * 3 }; }
    else sq.goal = { x: n.x + (rng() - 0.5) * 80, z: n.z + (rng() - 0.5) * 80 };
    sq.face = Math.atan2(tz, tx);
  }

  // ---- orders -----------------------------------------------------------------------------
  // send a share of a node's garrison along the roads to another node
  function send(side, fromId, toId, share, filter) {
    if (fromId === toId) return 0;
    const hops = route(fromId, toId, side); if (!hops) return 0;
    let pool = S.squads.filter(sq => sq.side === side && sq.node === fromId && sq.state !== 'moving' && alive(sq) && (!filter || sq.type === filter));
    if (!pool.length) return 0;
    pool.sort((a, b) => veh(a) - veh(b) || a.id - b.id);
    // keep the mix: interleave types
    const byType = {}; pool.forEach(sq => (byType[sq.type] = byType[sq.type] || []).push(sq));
    const n = Math.max(1, Math.round(pool.length * share));
    const chosen = [];
    while (chosen.length < n) for (const t of Object.keys(byType)) if (byType[t].length && chosen.length < n) chosen.push(byType[t].shift());
    chosen.forEach((sq, i) => { orderMove(sq, hops); sq.delay = i * 1.2; });
    return chosen.length;
  }
  function orderMove(sq, hops) {
    if (sq.slot) { sq.slot.by = 0; sq.slot = null; }
    sq.hops = hops.slice(); sq.node = null; sq.state = 'moving'; sq.retreat = false;
    nextLeg(sq);
  }
  function nextLeg(sq) {
    const a = sq.hops[0], b = sq.hops[1];
    sq.path = edgePath(a, b); sq.pi = 0;
    // join the road at the nearest point to where the squad stands
    let bi = 0, bd = 1e9;
    for (let i = 0; i < Math.min(sq.path.length, 30); i++) { const d = Math.hypot(sq.path[i][0] - sq.x, sq.path[i][1] - sq.z); if (d < bd) { bd = d; bi = i; } }
    sq.pi = bi;
  }
  function retreatNode(sideOrSq, fromId) {
    // retreat toward the HQ along held nodes
    const side = sideOrSq;
    const hq = side === 'us' ? 'us_hq' : 'stlo';
    const hops = route(fromId, hq, side);
    return hops;
  }
  function orderRetreat(side, nodeId) {
    const n = nodeById(nodeId); let k = 0;
    const hops = route(nodeId, side === 'us' ? 'us_hq' : 'stlo', side); if (!hops || hops.length < 2) return 0;
    const back = hops.slice(0, 2);
    for (const sq of S.squads) if (sq.side === side && sq.node === nodeId && alive(sq)) { orderMove(sq, back); sq.retreat = true; k++; }
    return k;
  }
  function buy(side, type) {
    const cost = tune['cost_' + type];
    if (S.supply[side] < cost) return false;
    if (!ROSTER[side].includes(type)) return false;
    if (side === 'de' && (type === 'tank' || type === 'td') && S.t < tune.ai_tank_time) return false;
    const hq = side === 'us' ? 'us_hq' : 'stlo';
    if (nodeById(hq).owner !== side) return false;
    S.supply[side] -= cost;
    const sq = spawn(side, type, hq);
    if (side === 'de' && TYPES[type].veh) say('de', `${TYPES[type].de.name} bei Saint-Lô gemeldet`);
    return sq;
  }
  function callArty(side, x, z) {
    if (S.cooldown[side].arty > 0) return false;
    S.cooldown[side].arty = (side === 'us' ? tune.arty_cooldown : tune.arty_cooldown * 1.35) * artyFactor(side);
    const n = side === 'us' ? tune.arty_shells : Math.round(tune.arty_shells * 0.7);
    for (let i = 0; i < n; i++) {
      const a = rng() * 6.283, r = Math.sqrt(rng()) * tune.arty_radius;
      S.shells.push({ side, x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, t: S.t + tune.arty_delay + i * (side === 'us' ? 0.45 : 0.7) + rng() * 0.4, kind: side === 'us' ? 'he105' : 'mortar' });
    }
    S.fx.push({ k: 'radio', side, x, z });
    return true;
  }
  // P-47 Thunderbolt fighter-bombers: the Allies owned the sky over Normandy. A pass along a
  // line through the target: two rockets at the aim point, .50 calibre strafing along the run.
  function callAir(side, x, z, dirx = 0, dirz = 1) {
    if (S.cooldown[side].air > 0) return false;
    if (S.rain > 0.3) { say(side, 'Bei diesem Wetter fliegen keine Jabos'); return false; }
    S.cooldown[side].air = tune.air_cooldown;
    const L = Math.hypot(dirx, dirz) || 1; dirx /= L; dirz /= L;
    S.planes.push({ side, x: x - dirx * 2600, z: z - dirz * 2600, dx: dirx, dz: dirz, tx: x, tz: z, t: 0, fired: 0, strafe: 0 });
    S.fx.push({ k: 'radio', side, x, z });
    say(side, 'Jabos angefordert – P-47 im Anflug');
    return true;
  }
  function planes(dt) {
    for (const pl of S.planes) {
      const v = 150; pl.x += pl.dx * v * dt; pl.z += pl.dz * v * dt; pl.t += dt;
      const along = (pl.x - pl.tx) * pl.dx + (pl.z - pl.tz) * pl.dz;   // negative before the target
      if (along > -420 && along < 60) {                                // strafing run
        pl.strafe -= dt;
        if (pl.strafe <= 0) {
          pl.strafe = 0.12;
          const hx = pl.x + pl.dx * 260 + (rng() - 0.5) * 14, hz = pl.z + pl.dz * 260 + (rng() - 0.5) * 14;
          S.fx.push({ k: 'strafe', x: hx, z: hz, px: pl.x, pz: pl.z });
          for (const o of S.squads) if (o.side !== pl.side && Math.hypot(o.x - hx, o.z - hz) < 22) {
            suppress(o, 0.12);
            if (!veh(o)) { if (rng() < 0.05 * coverOf(o)) killMan(o); }
            else if (rng() < 0.01) o.hp = Math.max(0, o.hp - 1);
          }
        }
      }
      if (!pl.fired && along > -330) {
        pl.fired = 1;
        for (const k of [-1, 1]) S.shells.push({ side: pl.side, x: pl.tx + k * 9 * -pl.dz + (rng() - 0.5) * 20, z: pl.tz + k * 9 * pl.dx + (rng() - 0.5) * 20, t: S.t + 1.6 + k * 0.1, kind: 'rocket' });
      }
    }
    S.planes = S.planes.filter(pl => pl.t < 40);
  }
  // an enemy closing on one of your nodes raises an alert (once a minute per node)
  function alerts() {
    for (const n of S.nodes) {
      if (n.owner === 'neutral') continue;
      const foe = ENEMY[n.owner];
      if ((S.alertAt[n.id] || -99) > S.t - 60) continue;
      if (S.squads.some(q => q.side === foe && Math.hypot(q.x - n.x, q.z - n.z) < 330)) {
        S.alertAt[n.id] = S.t;
        if (n.owner === 'us') { S.alerts.push({ node: n.id, t: S.t, x: n.x, z: n.z }); say('us', `${n.name} wird angegriffen!`); S.fx.push({ k: 'alarm' }); }
      }
    }
  }

  function callSmoke(side, x, z) {
    if (S.cooldown[side].smoke > 0) return false;
    S.cooldown[side].smoke = tune.smoke_cooldown;
    for (let i = 0; i < 4; i++) S.shells.push({ side, x: x + (rng() - 0.5) * 60, z: z + (rng() - 0.5) * 60, t: S.t + 3 + i * 0.5, kind: 'smoke' });
    return true;
  }
  function say(side, text) { S.log.push({ t: S.t, side, text }); if (S.log.length > 8) S.log.shift(); }

  // ---- step -------------------------------------------------------------------------------
  function step(dt) {
    if (S.over) return;
    S.t += dt;
    for (const s of ['us', 'de']) for (const k of ['arty', 'smoke', 'air']) S.cooldown[s][k] = Math.max(0, S.cooldown[s][k] - dt);
    planes(dt); alerts();
    const raining = S.showers.some(([a, b]) => S.t >= a && S.t < b);
    const wasRain = S.rain > 0.5;
    S.rain = Math.max(0, Math.min(1, S.rain + (raining ? 1 : -1) * dt / 12));
    if (!wasRain && S.rain > 0.5) say('us', 'Regenschauer: Sicht eingeschränkt, Jabos bleiben am Boden');
    if (wasRain && S.rain <= 0.5) say('us', 'Der Regen lässt nach');
    supply(dt);
    for (const sq of S.squads) if (alive(sq)) { move(sq, dt); formation(sq, dt); }
    for (const sq of S.squads) if (alive(sq)) fight(sq, dt);
    shells(dt);
    S.smokes = S.smokes.filter(sm => sm.until > S.t);
    capture(dt);
    // clean up the dead
    for (const sq of S.squads) if (!alive(sq) && !sq.dead) {
      sq.dead = true; if (sq.slot) sq.slot.by = 0;
      S.stats[sq.side].lost++; S.stats[ENEMY[sq.side]].killed++;
      if (veh(sq)) { S.stats[sq.side].tanksLost++; S.wrecks.push({ x: sq.x, z: sq.z, h: sq.heading, side: sq.side, t: S.t }); S.fx.push({ k: 'brewup', x: sq.x, z: sq.z }); say(sq.side, `${sq.name} abgeschossen`); }
    }
    S.squads = S.squads.filter(sq => !sq.dead);
    S.corpses = S.corpses.filter(c => S.t - c.t < 240);
    // the end
    const hqUS = nodeById('us_hq'), hqDE = nodeById('stlo');
    if (hqDE.owner === 'us') S.over = 'win';
    else if (hqUS.owner === 'de') S.over = 'lose';
    else if (!S.nodes.some(n => n.owner === 'us') ) S.over = 'lose';
    // dominance: hold most of the map long enough and the other side's front gives way
    for (const side of ['us', 'de']) {
      const held = S.nodes.filter(n => n.owner === side).length;
      if (held >= tune.dominance_nodes) {
        if (S.dom[side] === null) { S.dom[side] = S.t; say(side, side === 'us' ? `Überlegenheit: ${held} Stützpunkte – halten!` : `Der Feind hält ${held} Stützpunkte!`); }
        if (S.t - S.dom[side] >= tune.dominance_time) S.over = side === 'us' ? 'win' : 'lose';
      } else S.dom[side] = null;
    }
  }

  function supply(dt) {
    for (const side of ['us', 'de']) {
      const hq = side === 'us' ? 'us_hq' : 'stlo';
      // connected: reachable from the HQ through nodes this side holds
      const seen = new Set(); const q = [];
      if (nodeById(hq).owner === side) { seen.add(hq); q.push(hq); }
      while (q.length) { const u = q.shift(); for (const v of neighbours(u)) if (!seen.has(v) && nodeById(v).owner === side) { seen.add(v); q.push(v); } }
      let held = 0;
      for (const n of S.nodes) if (n.owner === side) { const was = n.connected; n.connected = seen.has(n.id); if (n.connected) held++; if (was && !n.connected) say(side, `${n.name} eingekesselt – kein Nachschub`); }
      let bonus = 0; for (const n of S.nodes) if (n.owner === side && n.connected && BONUS[n.id] && BONUS[n.id].supply) bonus += BONUS[n.id].supply;
      const rate = (tune.supply_base + tune.supply_per_node * Math.max(0, held - 1) + bonus) * (side === 'de' ? tune.ai_supply_mult : 1);
      S.supply[side] = Math.min(999, S.supply[side] + rate * dt);
    }
  }
  function supplied(sq) {
    if (sq.node) { const n = nodeById(sq.node); return n.owner !== sq.side || n.connected; }
    return true;
  }

  function nearestEnemy(sq, range) {
    let best = null, bd = range;
    for (const o of S.squads) {
      if (o.side === sq.side || !alive(o)) continue;
      const d = Math.hypot(o.x - sq.x, o.z - sq.z);
      if (d < bd) { bd = d; best = o; }
    }
    return best ? [best, bd] : [null, 1e9];
  }

  function move(sq, dt) {
    sq.moving = false;
    if (sq.delay > 0) { sq.delay -= dt; return; }
    const pinned = sq.supp > 0.55;
    const [en, ed] = nearestEnemy(sq, tune.combat_zone);
    const near = !!en;
    const inf = !veh(sq);
    const slow = sq.type === 'mg' ? 0.9 : sq.type === 'mortar' ? 0.85 : sq.type === 'at' ? 0.5 : 1;   // a towed Pak is slow
    const speed = (near ? (inf ? tune.combat_inf : tune.combat_tank) : (inf ? tune.march_inf : tune.march_tank)) * slow;
    if (sq.state === 'moving') {
      // a column on the road that meets the enemy stops and fights, unless it is falling back
      const range = veh(sq) ? tune.tank_range : sq.type === 'mg' ? tune.mg_range : tune.rifle_range;
      if (!sq.retreat && en && ed < range * 0.8 && World.los(sq.x, sq.z, en.x, en.z) && !veh(sq) && sq.type !== 'mortar') { sq.engagedUntil = S.t + 6; }
      if (pinned && !sq.retreat) return;
      // under fire the column fans out and works forward in short rushes instead of marching
      const engaged = sq.engagedUntil > S.t;
      let budget = speed * dt * (engaged ? 0.35 * (0.5 + 0.5 * Math.sin(S.t * 1.3 + sq.id)) + 0.05 : 1);
      while (budget > 0 && sq.path) {
        const p = sq.path[sq.pi + 1];
        if (!p) {  // reached the next node
          sq.hops.shift();
          const here = nodeById(sq.hops[0]);
          if (sq.hops.length > 1 && here.owner === sq.side) { nextLeg(sq); continue; }
          sq.node = here.id; sq.state = 'garrison'; sq.path = null; sq.hops = null; sq.retreat = false;
          placeAtNode(sq, here); break;
        }
        const dx = p[0] - sq.x, dz = p[1] - sq.z, d = Math.hypot(dx, dz);
        if (d <= budget) { sq.x = p[0]; sq.z = p[1]; sq.pi++; budget -= d; }
        else { sq.x += dx / d * budget; sq.z += dz / d * budget; budget = 0; }
        sq.heading = Math.atan2(dz, dx); sq.moving = true;
      }
      return;
    }
    // the Rhino: a Sherman with steel prongs welded to the bow drives through the hedgerows
    // toward the enemy, leaving gaps that kill their cover and open lines of sight
    if (sq.type === 'rhino' && sq.state !== 'moving') {
      const foe = nearestEnemy(sq, 320)[0];
      if (foe && !veh(foe)) { const d = Math.hypot(foe.x - sq.x, foe.z - sq.z) || 1; sq.goal = { x: foe.x - (foe.x - sq.x) / d * 35, z: foe.z - (foe.z - sq.z) / d * 35 }; sq.face = Math.atan2(foe.z - sq.z, foe.x - sq.x); }
      sq.cutCool = (sq.cutCool || 0) - dt;
      if (sq.cutCool <= 0 && sq.moving) { sq.cutCool = 0.8; const k = World.cutHedges(sq.x + Math.cos(sq.heading) * 5, sq.z + Math.sin(sq.heading) * 5, 7); if (k) S.fx.push({ k: 'breach', x: sq.x, z: sq.z }); }
    }
    // garrison: walk to the cover slot, then face the threat
    if (sq.goal && !pinned) {
      const dx = sq.goal.x - sq.x, dz = sq.goal.z - sq.z, d = Math.hypot(dx, dz);
      if (d > 1.5) { const st = Math.min(d, speed * dt * (near ? 1 : 0.6)); sq.x += dx / d * st; sq.z += dz / d * st; sq.heading = Math.atan2(dz, dx); sq.moving = true; }
      else if (sq.face !== undefined) {
        let da = sq.face - sq.heading; da = Math.atan2(Math.sin(da), Math.cos(da));
        sq.heading += Math.sign(da) * Math.min(Math.abs(da), dt * (veh(sq) ? 0.6 : 3));
      }
    }
    // a broken unit falls back on its own
    if (sq.supp > 0.93 && !sq.retreat && sq.node) {
      const hops = route(sq.node, sq.side === 'us' ? 'us_hq' : 'stlo', sq.side);
      if (hops && hops.length > 1) { say(sq.side, `${sq.name} weicht zurück`); orderMove(sq, hops.slice(0, 2)); sq.retreat = true; }
    }
  }

  // men spread out: a column on the march, a firing line along the hedge when deployed
  function formation(sq, dt) {
    if (veh(sq)) return;
    const live = sq.men.filter(m => m.alive), n = live.length;
    const h = sq.heading, ca = Math.cos(h), sa = Math.sin(h);
    const k = Math.min(1, dt * 1.5);
    live.forEach((m, i) => {
      let fx, fz;
      if (sq.state === 'moving' && !(sq.engagedUntil > S.t)) {
        const back = -i * 3.2, side = (i % 2 ? 1 : -1) * 2.2;         // two files either side of the road
        fx = ca * back - sa * side; fz = sa * back + ca * side;
      } else {
        const lat = (i - (n - 1) / 2) * (sq.type === 'mg' || sq.type === 'at' || sq.type === 'mortar' ? 1.5 : 3.4), dep = ((i * 7) % 3) * 0.9 - 1;
        fx = ca * dep - sa * lat; fz = sa * dep + ca * lat;
      }
      m.ox += (fx - m.ox) * k; m.oz += (fz - m.oz) * k;
      const want = sq.supp > 0.45 || (sq.state !== 'moving' && sq.target) ? 1 : 0;
      m.prone += (want - m.prone) * Math.min(1, dt * 3);
    });
  }

  // ---- combat ------------------------------------------------------------------------------
  function smokeBetween(ax, az, bx, bz) {
    for (const sm of S.smokes) {
      const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((sm.x - ax) * vx + (sm.z - az) * vz) / L2));
      if (Math.hypot(ax + vx * t - sm.x, az + vz * t - sm.z) < sm.r) return true;
    }
    return false;
  }
  function coverOf(sq) {
    if (veh(sq)) return 1;
    if (sq.moving) return tune.moving_penalty;
    const c = World.coverAt(sq.x, sq.z);
    const slot = sq.slot && Math.hypot(sq.slot.x - sq.x, sq.slot.z - sq.z) < 8 ? Math.min(sq.slot.kind, World.coverAt(sq.slot.x, sq.slot.z) === 2 ? 2 : World.coverAt(sq.slot.x, sq.slot.z) === 1 ? 1 : 0) : 0;
    const k = Math.max(c === 2 ? 2 : c === 1 ? 1 : 0, slot);
    const base = k === 2 ? tune.cover_building : k === 1 ? tune.cover_hedge : (c === 3 ? 0.55 : 1);
    return base * (sq.supp > 0.55 ? 0.6 : 1) * (sq.type === 'at' ? 0.6 : 1);   // pinned men hug the ground; a dug-in Pak is a small target
  }
  const rangeFall = (d, eff) => Math.max(0.05, Math.min(1.2, eff / Math.max(d, 25)));
  function killMan(sq, by) {
    const live = sq.men.filter(m => m.alive); if (!live.length) return;
    const m = live[(rng() * live.length) | 0]; m.alive = false;
    S.corpses.push({ x: sq.x + m.ox, z: sq.z + m.oz, side: sq.side, h: rng() * 6.28, t: S.t });
  }
  function suppress(sq, amt) { sq.supp = Math.min(1, sq.supp + amt * (veh(sq) ? 0.25 : 1)); sq.lastHit = S.t; }

  function pickTarget(sq, range, prefer) {
    let best = null, bs = -1e9;
    for (const o of S.squads) {
      if (o.side === sq.side || !alive(o)) continue;
      const d = Math.hypot(o.x - sq.x, o.z - sq.z); if (d > range * (1 - 0.35 * S.rain)) continue;
      if (!World.los(sq.x, sq.z, o.x, o.z, veh(sq) ? 2.6 : 1.4, veh(o) ? 2.4 : 1.2)) continue;
      const s = -d + (prefer(o) || 0) + (o === sq.target ? 120 : 0);
      if (s > bs) { bs = s; best = o; }
    }
    return best;
  }

  function fight(sq, dt) {
    // recover when not under fire
    if (S.t - sq.lastHit > 2) sq.supp = Math.max(0, sq.supp - tune.supp_recover * dt * (supplied(sq) ? 1 : 0.5));
    const sup = supplied(sq) ? 1 : tune.out_of_supply;
    const shaky = 1 - 0.75 * Math.min(1, sq.supp / 0.8);
    sq.cool -= dt; sq.atCool -= dt; sq.mgCool -= dt;
    if (sq.delay > 0 || sq.retreat) return;
    if (sq.type === 'rifle') {
      if (sq.cool <= 0) {
        sq.cool = 2.0 + rng() * 0.6;
        const t = pickTarget(sq, tune.rifle_range, o => veh(o) ? -200 : 0);
        sq.target = t;
        if (t && !veh(t)) {
          const d = Math.hypot(t.x - sq.x, t.z - sq.z), sm = smokeBetween(sq.x, sq.z, t.x, t.z) ? 0.12 : 1;
          const men = sq.men.filter(m => m.alive).length;
          const p = tune.hit_rifle * rangeFall(d, 100) * coverOf(t) * shaky * sup * sm;
          for (let i = 0; i < men; i++) if (rng() < p) killMan(t, sq);
          suppress(t, tune.supp_rifle * men * rangeFall(d, 150) * sm);
          S.fx.push({ k: 'rifle', side: sq.side, from: sq.id, to: t.id, n: men });
        }
      }
      // anti-tank at close range: the bazooka team or a Panzerfaust
      if (sq.atCool <= 0) {
        const tk = pickTarget(sq, tune.at_close_range, o => veh(o) ? 500 : -1e9);
        if (tk && veh(tk)) {
          sq.atCool = sq.side === 'us' ? 9 : 12;
          const d = Math.hypot(tk.x - sq.x, tk.z - sq.z);
          const hit = rng() < 0.75 * rangeFall(d, 50) * shaky;
          S.fx.push({ k: 'at', side: sq.side, from: sq.id, to: tk.id, hit });
          if (hit) armourHit(tk, sq, TYPES.rifle[sq.side].atPen * (0.85 + rng() * 0.3), d);
        } else sq.atCool = 1;
      }
    } else if (sq.type === 'mg') {
      if (sq.cool <= 0) {
        sq.cool = 1.15 + rng() * 0.4;
        const t = pickTarget(sq, tune.mg_range, o => veh(o) ? -400 : o.moving ? 80 : 0);
        sq.target = t;
        if (t && !veh(t)) {
          const d = Math.hypot(t.x - sq.x, t.z - sq.z), sm = smokeBetween(sq.x, sq.z, t.x, t.z) ? 0.12 : 1;
          const crew = menAlive(sq) / sq.men.length;
          const rof = sq.side === 'de' ? 1.25 : 1;   // the MG 42 fired about twice as fast as the M1919
          const p = tune.hit_mg * rangeFall(d, 220) * coverOf(t) * shaky * sup * sm * rof * Math.min(1, crew * 1.6);
          if (rng() < p) killMan(t, sq);
          if (rng() < p * 0.4) killMan(t, sq);
          suppress(t, tune.supp_mg * rangeFall(d, 350) * sm * rof);
          S.fx.push({ k: 'mg', side: sq.side, from: sq.id, to: t.id });
        }
      }
    } else if (sq.type === 'mortar') {
      // indirect fire: anything a friendly unit can see within range, no line of sight needed
      if (sq.cool <= 0) {
        sq.cool = 7.5 + rng() * 2;
        let best = null, bs = -1e9;
        for (const o of S.squads) {
          if (o.side === sq.side || !alive(o)) continue;
          const d = Math.hypot(o.x - sq.x, o.z - sq.z); if (d > tune.mortar_range || d < 90) continue;
          const seen = S.squads.some(f => f.side === sq.side && Math.hypot(f.x - o.x, f.z - o.z) < 420 && World.los(f.x, f.z, o.x, o.z));
          if (!seen) continue;
          const sc = (veh(o) ? -150 : 0) + (o.state !== 'moving' ? 60 : 0) + (o.type === 'at' || o.type === 'mg' ? 80 : 0) - d * 0.05 + rng() * 30;
          if (sc > bs) { bs = sc; best = o; }
        }
        sq.target = best;
        if (best) {
          const d = Math.hypot(best.x - sq.x, best.z - sq.z), spread = 10 + d * 0.025;
          S.shells.push({ side: sq.side, x: best.x + (rng() - 0.5) * spread * 2, z: best.z + (rng() - 0.5) * spread * 2, t: S.t + 3 + d / 300, kind: 'mortar' });
          S.fx.push({ k: 'mortar', side: sq.side, from: sq.id });
        }
      }
    } else if (sq.type === 'at') {
      // the Pak 40: an anti-tank gun that waits behind a hedge for a flank
      if (sq.cool <= 0) {
        const t = pickTarget(sq, tune.tank_range, o => veh(o) ? 500 : -300);
        sq.target = t;
        if (t) {
          const want = Math.atan2(t.z - sq.z, t.x - sq.x);
          sq.heading = want;
          const d = Math.hypot(t.x - sq.x, t.z - sq.z), sm = smokeBetween(sq.x, sq.z, t.x, t.z) ? 0.1 : 1;
          const crew = menAlive(sq) / sq.men.length;
          sq.cool = (4.5 + rng()) / Math.max(0.4, crew);
          if (veh(t)) {
            const hit = rng() < (0.95 - d / 1600) * sm * shaky * sup * (t.moving ? 0.6 : 1);
            S.fx.push({ k: 'cannon', side: sq.side, from: sq.id, to: t.id, hit, ap: true });
            if (hit) armourHit(t, sq, penAt(TYPES.at.de.pen, d) * (0.9 + rng() * 0.2), d);
          } else {
            const ex = t.x + (rng() - 0.5) * 10, ez = t.z + (rng() - 0.5) * 10;
            S.fx.push({ k: 'cannon', side: sq.side, from: sq.id, to: t.id, hit: true, ap: false, x: ex, z: ez });
            blast(ex, ez, 4, 10, 0.4 * sm, sq.side, false);
            sq.cool += 4;
          }
        } else sq.cool = 1;
      }
    } else if (veh(sq)) {
      const spec = TYPES[sq.type][sq.side];
      const t = pickTarget(sq, tune.tank_range, o => veh(o) ? 400 : o.type === 'at' ? 300 : o.type === 'mg' ? 60 : 0);
      sq.target = t;
      if (t) {
        const want = Math.atan2(t.z - sq.z, t.x - sq.x) - sq.heading;
        let da = Math.atan2(Math.sin(want - sq.turret), Math.cos(want - sq.turret));
        if (spec.casemate) {
          // no turret: a StuG swings the whole hull, the gun traverses only a few degrees
          if (sq.state !== 'moving') sq.face = Math.atan2(t.z - sq.z, t.x - sq.x);
          const lim = 0.18, tgt = Math.max(-lim, Math.min(lim, Math.atan2(Math.sin(want), Math.cos(want))));
          sq.turret += Math.sign(tgt - sq.turret) * Math.min(Math.abs(tgt - sq.turret), dt * 0.3);
          da = Math.atan2(Math.sin(want - sq.turret), Math.cos(want - sq.turret));
        } else sq.turret += Math.sign(da) * Math.min(Math.abs(da), dt * (spec.open ? 0.3 : 0.45));   // hand-cranked traverse; the M10's was slower still
        // a stopped tank in a garrison swings its hull toward an enemy tank: thickest armour forward
        if (veh(t) && sq.state !== 'moving') sq.face = Math.atan2(t.z - sq.z, t.x - sq.x);
        const aimed = Math.abs(da) < 0.06;
        const d = Math.hypot(t.x - sq.x, t.z - sq.z), sm = smokeBetween(sq.x, sq.z, t.x, t.z) ? 0.1 : 1;
        if (aimed && sq.cool <= 0) {
          sq.cool = 6.5 + rng() * 1.5;
          const moveP = sq.moving ? 0.25 : 1;
          if (veh(t)) {
            const low = TYPES[t.type][t.side] && TYPES[t.type][t.side].low ? 0.8 : 1;
            const p = (0.92 - d / 1500) * moveP * sm * shaky * sup * low;
            const hit = rng() < p;
            S.fx.push({ k: 'cannon', side: sq.side, from: sq.id, to: t.id, hit, ap: true });
            if (hit) armourHit(t, sq, penAt(spec.pen, d) * (0.9 + rng() * 0.2), d);
          } else {
            // high explosive into the hedge
            const ex = t.x + (rng() - 0.5) * d * 0.05, ez = t.z + (rng() - 0.5) * d * 0.05;
            S.fx.push({ k: 'cannon', side: sq.side, from: sq.id, to: t.id, hit: true, ap: false, x: ex, z: ez });
            blast(ex, ez, 6, 14, 0.55 * sm, sq.side, false);
          }
        }
        if (!veh(t) && sq.mgCool <= 0 && d < tune.mg_range * 0.8) {
          sq.mgCool = 1.3 + rng() * 0.4;
          const p = tune.hit_mg * 0.7 * rangeFall(d, 200) * coverOf(t) * sm * shaky;
          if (rng() < p) killMan(t, sq);
          suppress(t, tune.supp_mg * 0.7 * rangeFall(d, 300) * sm);
          S.fx.push({ k: 'coax', side: sq.side, from: sq.id, to: t.id });
        }
      }
    }
  }
  function armourHit(tk, by, pen, d) {
    // which face was hit: angle between the shot and the target's hull
    const shot = Math.atan2(by.z - tk.z, by.x - tk.x);
    let rel = Math.abs(Math.atan2(Math.sin(shot - tk.heading), Math.cos(shot - tk.heading)));
    const A = TYPES[tk.type][tk.side].armor;
    const face = rel < 0.75 ? 'front' : rel > 2.4 ? 'rear' : 'side';
    // obliquity: the further off-axis within the face, the thicker the plate the round meets
    const off = face === 'front' ? rel : face === 'rear' ? Math.PI - rel : Math.abs(rel - Math.PI / 2);
    const eff = A[face] / Math.max(0.35, Math.cos(Math.min(off, 1.2)));
    const through = pen > eff;
    S.fx.push({ k: 'armor', x: tk.x, z: tk.z, through, face, side: tk.side });
    if (through) {
      if (rng() < 0.65) tk.hp = 0; else { tk.hp = Math.max(0, tk.hp - 1); suppress(tk, 0.6); }
      if (tk.hp > 0) say(tk.side, `${tk.name} getroffen (${face === 'front' ? 'Front' : face === 'side' ? 'Flanke' : 'Heck'})`);
    } else { suppress(tk, 0.35); if (by.side === 'us' && rng() < 0.3) say('us', 'Abpraller! Die Front hält – Flanke suchen'); }
  }
  function blast(x, z, rKill, rSupp, pKill, side, big) {
    for (const o of S.squads) {
      if (!alive(o)) continue;
      const d = Math.hypot(o.x - x, o.z - z);
      if (veh(o)) {
        const open = TYPES[o.type][o.side].open ? 3 : 1;
        if (d < (big ? 4 : 2.5) * (open > 1 ? 2 : 1) && rng() < (big ? 0.25 : 0.05) * open) { o.hp = Math.max(0, o.hp - 1); }
        if (d < rSupp) suppress(o, 0.2 * open); continue;
      }
      if (d > rSupp + 12) continue;
      for (const m of o.men) {
        if (!m.alive) continue;
        const dm = Math.hypot(o.x + m.ox - x, o.z + m.oz - z);
        const pc = World.coverAt(o.x + m.ox, o.z + m.oz) === 1 ? 0.6 : 1;
        if (dm < rKill && rng() < pKill * pc * (m.prone ? 0.6 : 1)) { m.alive = false; S.corpses.push({ x: o.x + m.ox, z: o.z + m.oz, side: o.side, h: rng() * 6.28, t: S.t }); }
        else if (dm < rKill * 2.2 && rng() < pKill * 0.2 * pc) { m.alive = false; S.corpses.push({ x: o.x + m.ox, z: o.z + m.oz, side: o.side, h: rng() * 6.28, t: S.t }); }
      }
      if (d < rSupp) suppress(o, big ? 0.55 : 0.3);
    }
  }
  function shells(dt) {
    const rest = [];
    for (const sh of S.shells) {
      if (sh.t > S.t) { rest.push(sh); continue; }
      if (sh.kind === 'smoke') { S.smokes.push({ x: sh.x, z: sh.z, r: 38, until: S.t + tune.smoke_time, born: S.t }); S.fx.push({ k: 'smoke', x: sh.x, z: sh.z }); continue; }
      const big = sh.kind === 'he105' || sh.kind === 'rocket';
      S.fx.push({ k: 'shell', x: sh.x, z: sh.z, big });
      blast(sh.x, sh.z, big ? 9 : 6, big ? 35 : 22, big ? 0.7 : 0.5, sh.side, big);
      // heavy shells tear gaps in the hedgerows and bring houses down
      if (big) { if (World.cutHedges(sh.x, sh.z, 5)) S.fx.push({ k: 'breach', x: sh.x, z: sh.z }); }
      const fell = World.damageBuildings(sh.x, sh.z, big ? 9 : 5, big ? 1 : 0.4);
      for (const b of fell) S.fx.push({ k: 'collapse', x: b[0], z: b[1] });
    }
    S.shells = rest;
  }

  function capture(dt) {
    for (const n of S.nodes) {
      let us = 0, de = 0;
      for (const sq of S.squads) {
        if (!alive(sq) || sq.state === 'moving') continue;
        if (Math.hypot(sq.x - n.x, sq.z - n.z) > 170) continue;
        const w = veh(sq) ? 4 : menAlive(sq);
        if (sq.side === 'us') us += w; else de += w;
      }
      n.us = us; n.de = de;
      n.contested = us > 0 && de > 0;
      if (n.contested || (!us && !de)) continue;
      const side = us ? 'us' : 'de', sgn = side === 'us' ? 1 : -1, men = us || de;
      const before = n.cap;
      n.cap = Math.max(-1, Math.min(1, n.cap + sgn * dt / tune.capture_time * Math.min(1.5, men / 8)));
      if (n.owner !== side && n.owner !== 'neutral' && Math.sign(n.cap) !== Math.sign(before) && before !== 0) { n.owner = 'neutral'; say(side === 'us' ? 'de' : 'us', `${n.name} verloren`); }
      if (Math.abs(n.cap) >= 1 && n.owner !== side) {
        n.owner = side; say(side, `${n.name} ${side === 'us' ? 'eingenommen' : 'vom Feind besetzt'}`);
        S.fx.push({ k: 'captured', node: n.id, side });
        // squads that arrived settle into its cover
        for (const sq of S.squads) if (sq.node === n.id && sq.side === side) placeAtNode(sq, n);
      }
    }
  }

  return {
    TYPES, ROSTER, veh, BONUS, reset, step, send, buy, callArty, callSmoke, callAir, orderRetreat, alive, menAlive, strength, route, neighbours, nodeById, say,
    get S() { return S; }, ENEMY,
  };
})();
