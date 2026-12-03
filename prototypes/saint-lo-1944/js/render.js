// PROTOTYPE - NOT FOR PRODUCTION
// Question: Macht es Spaß, Truppen in Echtzeit über ein echtes Wegenetz zu verteilen, wenn die Gefechte realistisch-autonom ablaufen?
// Date: 2026-11-25
// Draws the simulation: soldiers (instanced), MG teams, tanks and wrecks; turns the sim's
// one-step events into effects and sound.
'use strict';
const Units = (() => {
  let scene, up = {}, legs = {}, weap = {}, tanks = new Map(), wrecks = [], cap = 900, planesM = new Map();
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color();
  const mb = new THREE.Matrix4(), mp = new THREE.Matrix4(), mr = new THREE.Matrix4();
  let vr0 = 5; const vr = () => { vr0 = (vr0 * 1664525 + 1013904223) >>> 0; return vr0 / 4294967296; };
  const IM = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; scene.add(m); return m; };
  function init(sc) {
    scene = sc;
    const wm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.4 });
    for (const side of ['us', 'de']) {
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
      const parts = Models.soldierParts(side);
      up[side] = IM(parts.upper, mat, cap); legs[side] = IM(parts.leg, mat, cap * 2);
      for (let i = 0; i < cap; i++) up[side].setColorAt(i, col.setRGB(1, 1, 1));
      for (let i = 0; i < cap * 2; i++) legs[side].setColorAt(i, col.setRGB(1, 1, 1));
      weap[side] = { mg: IM(Models.mg(side), wm, 60), mortar: IM(Models.mortar(), wm, 30), at: IM(Models.pak40(), wm, 30) };
    }
  }
  let scale = 1;
  function setScale(s) { scale = s; }
  function manPos(sq, m, out) {
    const x = sq.x + m.ox, z = sq.z + m.oz;
    return out.set(x, World.height(x, z), z);
  }
  // world position of a squad's shooter, for tracers and muzzle flashes
  function muzzleOf(sq, out) {
    if (Sim.veh(sq)) {
      const a = sq.heading + sq.turret, L = sq.side === 'us' ? 4.0 : 5.2;
      return out.set(sq.x + Math.cos(a) * L * scale, World.height(sq.x, sq.z) + 2.3 * scale, sq.z + Math.sin(a) * L * scale);
    }
    if (sq.type === 'at') { const a = sq.heading; return out.set(sq.x + Math.cos(a) * 3.4 * scale, World.height(sq.x, sq.z) + 0.9 * scale, sq.z + Math.sin(a) * 3.4 * scale); }
    const live = sq.men.filter(m => m.alive); const m = live[(vr() * live.length) | 0] || sq.men[0];
    manPos(sq, m, out); out.y += (m.prone > 0.5 ? 0.4 : 1.3) * scale; return out;
  }
  function targetOf(sq, out) {
    if (Sim.veh(sq)) return out.set(sq.x, World.height(sq.x, sq.z) + 1.5 * scale, sq.z);
    const live = sq.men.filter(m => m.alive); const m = live[(vr() * live.length) | 0] || sq.men[0];
    manPos(sq, m, out); out.x += (vr() - 0.5) * 3; out.z += (vr() - 0.5) * 3; out.y += 0.5; return out;
  }

  function sync(S, t) {
    const n = { us: 0, de: 0 }, nl = { us: 0, de: 0 }, nw = { us: { mg: 0, mortar: 0, at: 0 }, de: { mg: 0, mortar: 0, at: 0 } };
    // one figure: body rotated for lying, hips lowered for kneeling, legs swinging when walking
    const put = (side, x, y, z, yaw, prone, kneel, swing, tint, recoil) => {
      if (n[side] >= cap) return;
      e.set(0, -yaw, -prone * Math.PI / 2 * 0.97, 'YXZ'); q.setFromEuler(e);
      v.set(x, y + prone * 0.22 * scale, z); s3.set(scale, scale, scale);
      mb.compose(v, q, s3);
      const hip = 0.82 - kneel * 0.42;
      mp.makeTranslation(-recoil * 0.06, hip, 0); mr.makeRotationZ(kneel * -0.12 + recoil * 0.12); m4.multiplyMatrices(mb, mp).multiply(mr);
      up[side].setMatrixAt(n[side], m4); up[side].setColorAt(n[side], col.setRGB(tint, tint, tint)); n[side]++;
      const a1 = kneel > 0.5 ? 1.35 : swing, a2 = kneel > 0.5 ? -1.45 : -swing;
      for (const [dz, ang] of [[-0.1, a1], [0.1, a2]]) {
        mp.makeTranslation(0, hip, dz); mr.makeRotationZ(ang); m4.multiplyMatrices(mb, mp).multiply(mr);
        legs[side].setMatrixAt(nl[side], m4); legs[side].setColorAt(nl[side], col.setRGB(tint, tint, tint)); nl[side]++;
      }
    };
    const weapon = (sq, kind, x, z, yaw) => {
      const w = weap[sq.side][kind]; if (!w || nw[sq.side][kind] >= w.instanceMatrix.count) return;
      e.set(0, -yaw, 0); q.setFromEuler(e); v.set(x, World.height(x, z), z); s3.set(scale, scale, scale);
      m4.compose(v, q, s3); w.setMatrixAt(nw[sq.side][kind]++, m4);
    };
    for (const sq of S.squads) {
      if (Sim.veh(sq)) continue;
      const fired = t - (sq.firedAt || -9) < 0.15 ? 1 : 0;
      sq.men.forEach((m, i) => {
        if (!m.alive) return;
        const x = sq.x + m.ox, z = sq.z + m.oz, y = World.height(x, z);
        const walking = sq.moving && m.prone < 0.5;
        const swing = walking ? Math.sin(t * 8 + m.ph) * 0.55 : 0;
        const kneel = !walking && m.prone < 0.5 && sq.state !== 'moving' && (sq.target || sq.type !== 'rifle') ? 1 : 0;
        put(sq.side, x, y + (walking ? Math.abs(Math.cos(t * 8 + m.ph)) * 0.05 * scale : 0), z, sq.heading + (i % 3 - 1) * 0.15, m.prone, kneel, swing, 1, fired && (i % 3 === 0) ? 1 : 0);
      });
      const lead = sq.men.find(m => m.alive);
      if (lead && (sq.type === 'mg' || sq.type === 'mortar' || sq.type === 'at')) {
        const off = sq.type === 'at' ? 2.2 : 1.2;
        weapon(sq, sq.type, sq.x + lead.ox + Math.cos(sq.heading) * off * scale, sq.z + lead.oz + Math.sin(sq.heading) * off * scale, sq.heading);
      }
    }
    for (const c of S.corpses) {
      const fade = Math.min(1, (S.t - c.t) / 2);
      put(c.side, c.x, World.height(c.x, c.z) - 0.15 * fade * scale, c.z, c.h, 1, 0, 0.2, 0.55, 0);
    }
    for (const side of ['us', 'de']) {
      up[side].count = n[side]; legs[side].count = nl[side];
      for (const m of [up[side], legs[side]]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
      for (const k of ['mg', 'mortar', 'at']) { weap[side][k].count = nw[side][k]; weap[side][k].instanceMatrix.needsUpdate = true; }
    }
    // tanks
    const seen = new Set();
    for (const sq of S.squads) {
      if (!Sim.veh(sq)) continue;
      seen.add(sq.id);
      let tk = tanks.get(sq.id);
      if (!tk) { tk = sq.type === 'rhino' ? Models.rhino() : sq.type === 'td' ? (sq.side === 'us' ? Models.m10() : Models.stug()) : sq.side === 'us' ? Models.sherman() : Models.panzer4(); tanks.set(sq.id, tk); scene.add(tk.group); tk.vis = { x: sq.x, z: sq.z, h: sq.heading }; }
      // smooth the hull on the slope: pitch and roll from the ground under the tracks
      const k = 0.25; tk.vis.x += (sq.x - tk.vis.x) * k; tk.vis.z += (sq.z - tk.vis.z) * k;
      let dh = Math.atan2(Math.sin(sq.heading - tk.vis.h), Math.cos(sq.heading - tk.vis.h)); tk.vis.h += dh * 0.15;
      const x = tk.vis.x, z = tk.vis.z, h = tk.vis.h, ca = Math.cos(h), sa = Math.sin(h), L = 2.6 * scale, W = 1.3 * scale;
      const yf = World.height(x + ca * L, z + sa * L), yb = World.height(x - ca * L, z - sa * L);
      const yl = World.height(x - sa * W, z + ca * W), yr = World.height(x + sa * W, z - ca * W);
      tk.group.position.set(x, (yf + yb + yl + yr) / 4 - 0.05, z);
      tk.group.rotation.set(0, 0, 0); tk.group.rotateY(-h);
      tk.group.rotateZ(Math.atan2(yf - yb, 2 * L)); tk.group.rotateX(Math.atan2(yl - yr, 2 * W));
      tk.group.scale.setScalar(scale);
      tk.turret.rotation.y = -sq.turret;
      if (sq.moving && vr() < 0.35) FX.dust(x - ca * L, z - sa * L);
    }
    // fighter-bombers
    const live = new Set();
    for (const pl of S.planes) {
      live.add(pl);
      let m = planesM.get(pl);
      if (!m) { m = Models.p47(); scene.add(m); planesM.set(pl, m); Sound.play('plane', 0, 0); }
      const along = (pl.x - pl.tx) * pl.dx + (pl.z - pl.tz) * pl.dz;
      const alt = along < -900 ? 180 : along < 0 ? 60 + (-along / 900) * 120 : 60 + along * 0.35;
      const gy = World.height(pl.x, pl.z);
      m.position.set(pl.x, gy + alt, pl.z);
      m.rotation.set(0, 0, 0); m.rotateY(-Math.atan2(pl.dz, pl.dx));
      m.rotateZ(along < -900 ? -0.12 : along < 0 ? -0.18 : 0.25); m.rotateX(Math.sin(pl.t * 0.7) * 0.15);
      m.scale.setScalar(Math.max(1.6, scale));
    }
    for (const [pl, m] of planesM) if (!live.has(pl)) { scene.remove(m); planesM.delete(pl); }
    for (const [id, tk] of tanks) if (!seen.has(id)) {
      // leave a burnt-out wreck where it died
      tk.group.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color = new THREE.Color(0.22, 0.2, 0.18); o.material.map = o.material.map; } });
      tk.turret.rotation.y += 0.6; tk.gun.rotation.z = -0.12;
      wrecks.push(tk); tanks.delete(id);
    }
  }

  // turn the sim's events into light, smoke, tracers and sound
  const A = new THREE.Vector3(), B = new THREE.Vector3();
  const TR = { us: [1.0, 0.45, 0.25], de: [1.0, 0.85, 0.5] };
  function events(S, focus) {
    const byId = id => S.squads.find(q => q.id === id);
    const dist = (x, z) => Math.hypot(x - focus.x, z - focus.z);
    for (const ev of S.fx) {
      const sh = ev.from ? byId(ev.from) : null, tg = ev.to ? byId(ev.to) : null;
      switch (ev.k) {
        case 'mortar': if (sh) {
          sh.firedAt = performance.now() / 1000; muzzleOf(sh, A); FX.muzzle(A, new THREE.Vector3(0, 1, 0), false); FX.dust(A.x, A.z, 0.35);
          Sound.play('mortar', dist(sh.x, sh.z), 0);
        } break;
        case 'breach': FX.dust(ev.x, ev.z, 0.6); FX.dust(ev.x + 4, ev.z - 3, 0.5); Sound.play('clang', dist(ev.x, ev.z), 0); break;
        case 'collapse':
          for (let i = 0; i < 6; i++) FX.dust(ev.x + (vr() - 0.5) * 16, ev.z + (vr() - 0.5) * 16, 0.7);
          FX.explosion(ev.x, ev.z, false); Sound.play('collapse', dist(ev.x, ev.z), 0); break;
        case 'rifle': if (sh && tg) {
          sh.firedAt = performance.now() / 1000;
          for (let i = 0; i < Math.min(3, ev.n); i++) { muzzleOf(sh, A); FX.muzzle(A, B.set(tg.x - sh.x, 0, tg.z - sh.z).normalize(), false); }
          Sound.play('rifle', dist(sh.x, sh.z), 0, { n: ev.n });
        } break;
        case 'mg': case 'coax': if (sh && tg) {
          sh.firedAt = performance.now() / 1000;
          for (let i = 0; i < 4; i++) { muzzleOf(sh, A); targetOf(tg, B); if (i % 2 === 0) FX.tracer(A.clone(), B.clone(), TR[sh.side], 650, 12); }
          muzzleOf(sh, A); FX.muzzle(A, B.sub(A).normalize(), false);
          Sound.play(sh.side === 'de' && ev.k === 'mg' ? 'mg_de' : 'mg_us', dist(sh.x, sh.z), 0);
        } break;
        case 'cannon': if (sh) {
          muzzleOf(sh, A);
          const dir = new THREE.Vector3(Math.cos(sh.heading + sh.turret), 0, Math.sin(sh.heading + sh.turret));
          FX.muzzle(A, dir, true);
          if (tg) {
            targetOf(tg, B); if (ev.x !== undefined) B.set(ev.x, World.height(ev.x, ev.z) + 0.5, ev.z);
            if (!ev.hit) { B.x += (vr() - 0.5) * 30; B.z += (vr() - 0.5) * 30; B.y = World.height(B.x, B.z); }
            FX.tracer(A.clone(), B.clone(), [1, 0.75, 0.4], 800, 22);
            if (!ev.ap || !ev.hit) setTimeout(() => FX.explosion(B.x, B.z, false), 250);
          }
          Sound.play('cannon', dist(sh.x, sh.z), 0);
        } break;
        case 'at': if (sh && tg) {
          muzzleOf(sh, A); targetOf(tg, B); FX.tracer(A.clone(), B.clone(), [1, 0.6, 0.3], 120, 8);
          FX.muzzle(A, B.clone().sub(A).normalize(), false); Sound.play('at', dist(sh.x, sh.z), 0);
          if (!ev.hit) setTimeout(() => FX.explosion(B.x + 6, B.z + 4, false), 500);
        } break;
        case 'armor':
          B.set(ev.x, World.height(ev.x, ev.z) + 2, ev.z);
          FX.flash(B, ev.through ? 700 : 300, 60, 0.1, ev.through ? 0xffaa44 : 0xffffff);
          FX.muzzle(B, new THREE.Vector3(0, 1, 0), ev.through);
          Sound.play(ev.through ? 'cannon' : 'clang', dist(ev.x, ev.z), 0); break;
        case 'shell': FX.explosion(ev.x, ev.z, ev.big); Sound.play('shell', dist(ev.x, ev.z), 0); break;
        case 'smoke': FX.smokeScreen(ev.x, ev.z); Sound.play('at', dist(ev.x, ev.z), 0); break;
        case 'brewup': FX.brewup(ev.x, ev.z); Sound.play('shell', dist(ev.x, ev.z), 0); break;
        case 'radio': Sound.play('radio', 0, 0); break;
        case 'strafe':
          A.set(ev.px, World.height(ev.px, ev.pz) + 70, ev.pz); B.set(ev.x, World.height(ev.x, ev.z), ev.z);
          FX.tracer(A.clone(), B.clone(), [1, 0.8, 0.5], 900, 25); FX.dust(ev.x, ev.z, 0.5); FX.dust(ev.x + 3, ev.z - 2, 0.4);
          if (vr() < 0.3) Sound.play('mg_us', dist(ev.x, ev.z), 0); break;
        case 'alarm': Sound.play('ui', 0, 0, { f: 220 }); break;
        case 'captured': Sound.play('ui', 0, 0, { f: ev.side === 'us' ? 880 : 330 }); break;
      }
    }
    S.fx.length = 0;
  }
  // a flag on every node: the Stars and Stripes for the Americans, a field-grey pennant with the
  // Balkenkreuz for the Germans (no Nazi flag), a bare pole while it is no one's
  const flags = new Map();
  function flagTex(side) {
    return World.canvasTex(128, 80, (g, w, h) => {
      if (side === 'us') {
        for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#f1eee4' : '#a8282c'; g.fillRect(0, i * h / 13, w, h / 13 + 1); }
        g.fillStyle = '#2a3263'; g.fillRect(0, 0, w * 0.42, h * 7 / 13);
        g.fillStyle = '#f1eee4'; for (let r = 0; r < 6; r++) for (let c = 0; c < 8; c++) g.fillRect(3 + c * 6.3, 3 + r * 6.6, 2.2, 2.2);
      } else {
        g.fillStyle = '#5d625a'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#f1eee4'; g.fillRect(w / 2 - 24, h / 2 - 7, 48, 14); g.fillRect(w / 2 - 7, h / 2 - 24, 14, 48);
        g.fillStyle = '#111'; g.fillRect(w / 2 - 19, h / 2 - 3.5, 38, 7); g.fillRect(w / 2 - 3.5, h / 2 - 19, 7, 38);
      }
    }, false);
  }
  const FT = {};
  function flagsUpdate(S, t, camDist) {
    if (!FT.us) { FT.us = flagTex('us'); FT.de = flagTex('de'); }
    const k = Math.max(1, camDist / 220);
    for (const n of S.nodes) {
      let f = flags.get(n.id);
      if (!f) {
        const grp = new THREE.Group();
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 10, 6), new THREE.MeshStandardMaterial({ color: 0x4a3c2c, roughness: 0.8 }));
        pole.position.y = 5; pole.castShadow = true; grp.add(pole);
        const geo = new THREE.PlaneGeometry(3.6, 2.2, 12, 4); geo.translate(1.8, 0, 0);
        const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }));
        cloth.position.y = 8.7; cloth.castShadow = true; grp.add(cloth);
        const fx = n.x - 20, fz = n.z - 22;
        grp.position.set(fx, World.height(fx, fz), fz);
        scene.add(grp); f = { grp, cloth, base: geo.attributes.position.array.slice(), owner: null };
        flags.set(n.id, f);
      }
      if (f.owner !== n.owner) {
        f.owner = n.owner; f.cloth.visible = n.owner !== 'neutral';
        if (n.owner !== 'neutral') { f.cloth.material.map = FT[n.owner]; f.cloth.material.needsUpdate = true; }
      }
      // the cloth climbs the pole as a capture fills, and flutters in the westerly breeze
      f.cloth.position.y = 1.8 + 6.9 * Math.min(1, Math.abs(n.cap));
      const P = f.cloth.geometry.attributes.position, B = f.base;
      for (let i = 0; i < P.count; i++) {
        const x = B[i * 3], y = B[i * 3 + 1];
        P.setZ(i, Math.sin(x * 1.7 - t * 5 + y * 0.6) * 0.28 * (x / 3.6));
        P.setY(i, y - (x / 3.6) * 0.25);
      }
      P.needsUpdate = true; f.cloth.geometry.computeVertexNormals();
      f.grp.scale.setScalar(k); f.grp.rotation.y = 0.6;
    }
  }

  // supply lorries driving from each HQ to the nodes it still reaches: the supply line made visible
  const trucks = []; let truckT = 0;
  function trucksUpdate(S, dt) {
    truckT -= dt;
    if (truckT <= 0 && trucks.length < 14) {
      truckT = 5 + vr() * 4;
      for (const side of ['us', 'de']) {
        const hq = side === 'us' ? 'us_hq' : 'stlo';
        const targets = S.nodes.filter(n => n.owner === side && n.connected && n.id !== hq);
        if (!targets.length || vr() < 0.35) continue;
        const goal = targets[(vr() * targets.length) | 0];
        const hops = Sim.route(hq, goal.id, side); if (!hops) continue;
        const pts = [];
        for (let i = 0; i + 1 < hops.length; i++) {
          const e = World.M.edges.find(e => (e.a === hops[i] && e.b === hops[i + 1]) || (e.b === hops[i] && e.a === hops[i + 1]));
          const path = e.a === hops[i] ? e.path : e.path.slice().reverse();
          for (const q of path) pts.push(q);
        }
        const m = Models.truck(side); scene.add(m);
        trucks.push({ m, pts, i: 0, f: 0, side, goal: goal.id, back: false });
      }
    }
    for (const t of trucks) {
      // a lorry turns back when its destination is cut off or lost
      const g = Sim.nodeById(t.goal);
      if (!t.back && (g.owner !== t.side || !g.connected)) { t.back = true; t.pts = t.pts.slice(0, t.i + 1).reverse(); t.i = 0; t.f = 0; }
      let step = 16 * dt;
      while (step > 0 && t.i + 1 < t.pts.length) {
        const a = t.pts[t.i], b = t.pts[t.i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const left = (1 - t.f) * L;
        if (step < left) { t.f += step / L; step = 0; } else { step -= left; t.i++; t.f = 0; }
      }
      if (t.i + 1 >= t.pts.length) { t.done = true; continue; }
      const a = t.pts[t.i], b = t.pts[t.i + 1];
      const x = a[0] + (b[0] - a[0]) * t.f, z = a[1] + (b[1] - a[1]) * t.f, h = Math.atan2(b[1] - a[1], b[0] - a[0]);
      // keep to the right of the road
      const ox = -Math.sin(h) * 2.2, oz = Math.cos(h) * 2.2;
      t.m.position.set(x + ox, World.height(x + ox, z + oz) + 0.05, z + oz); t.m.rotation.set(0, -h, 0); t.m.scale.setScalar(scale);
      if (vr() < 0.15) FX.dust(x - Math.cos(h) * 4, z - Math.sin(h) * 4, 0.12);
      // the enemy shoots up lorries that drive into a fight
      for (const q of S.squads) if (q.side !== t.side && Math.hypot(q.x - x, q.z - z) < 120) { t.done = true; FX.brewup(x, z); break; }
    }
    for (const t of trucks) if (t.done) scene.remove(t.m);
    for (let i = trucks.length - 1; i >= 0; i--) if (trucks[i].done) trucks.splice(i, 1);
  }
  // burnt-out vehicles from the earlier fighting, left in the ditches along the roads
  function staticWrecks(list) {
    for (const [x, z, a, kind] of list || []) {
      const obj = kind === 0 ? Models.sherman().group : kind === 1 ? Models.panzer4().group : Models.truck(kind === 2 ? 'us' : 'de');
      obj.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color = new THREE.Color(0.2, 0.18, 0.16); o.material.roughness = 1; } });
      obj.position.set(x, World.height(x, z) - 0.3, z); obj.rotation.set((vr() - 0.5) * 0.15, -a, (vr() - 0.5) * 0.2);
      obj.scale.setScalar(1.3);
      scene.add(obj);
      if (vr() < 0.4) FX.city(x, z, 0.25);
    }
  }
  function clear() {
    for (const t of trucks) scene.remove(t.m); trucks.length = 0;
    for (const tk of tanks.values()) scene.remove(tk.group);
    for (const tk of wrecks) scene.remove(tk.group);
    tanks.clear(); wrecks = [];
  }
  return { init, sync, events, setScale, clear, staticWrecks, trucksUpdate, flagsUpdate, get trucks() { return trucks; }, get scale() { return scale; } };
})();
