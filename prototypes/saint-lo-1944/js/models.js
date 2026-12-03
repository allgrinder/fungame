// PROTOTYPE - NOT FOR PRODUCTION
// Question: Macht es Spaß, Truppen in Echtzeit über ein echtes Wegenetz zu verteilen, wenn die Gefechte realistisch-autonom ablaufen?
// Date: 2026-11-25
// Unit models built in code: US and German infantry (different helmets, uniforms, weapons),
// machine-gun teams (M1919 / MG 42), the M4 Sherman and the Panzer IV Ausf. H.
'use strict';
const Models = (() => {
  const { merge, paint, canvasTex } = World;
  let vs = 777; const vr = () => { vs = (vs * 1664525 + 1013904223) >>> 0; return vs / 4294967296; };
  const lin = c => c.map(v => Math.pow(v, 2.2));   // colours below are written in sRGB; vertex colours are linear
  const box = (w, h, d, x, y, z, c0, rx = 0, ry = 0, rz = 0) => { const c = lin(c0);
    const g = new THREE.BoxGeometry(w, h, d); if (rx || ry || rz) g.rotateX(rx).rotateY(ry).rotateZ(rz);
    g.translate(x, y, z); return paint(g, ...c);
  };
  const cyl = (rt, rb, h, seg, x, y, z, c0, rx = 0, rz = 0, open = false) => { const c = lin(c0);
    const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz);
    g.translate(x, y, z); return paint(g, ...c);
  };

  // ---- infantry: one figure, merged, facing +x -------------------------------------------
  const UNI = {
    us: { cloth: [0.33, 0.31, 0.2], pants: [0.36, 0.33, 0.22], helm: [0.27, 0.29, 0.17], gear: [0.52, 0.47, 0.33], skin: [0.72, 0.55, 0.42] },
    de: { cloth: [0.33, 0.35, 0.31], pants: [0.31, 0.33, 0.3], helm: [0.26, 0.28, 0.26], gear: [0.12, 0.11, 0.1], skin: [0.72, 0.55, 0.42] },
  };
  function soldier(side) {
    const u = UNI[side], p = [];
    p.push(box(0.16, 0.82, 0.16, 0, 0.41, -0.1, u.pants)); p.push(box(0.16, 0.82, 0.16, 0.05, 0.41, 0.1, u.pants));
    p.push(box(0.17, 0.14, 0.2, 0.06, 0.07, -0.1, [0.13, 0.11, 0.09])); p.push(box(0.17, 0.14, 0.2, 0.11, 0.07, 0.1, [0.13, 0.11, 0.09]));
    p.push(box(0.3, 0.62, 0.44, 0, 1.12, 0, u.cloth));                          // torso
    p.push(box(0.12, 0.6, 0.12, 0.12, 1.08, -0.27, u.cloth, 0, 0, -0.5));       // arms forward to the rifle
    p.push(box(0.12, 0.6, 0.12, 0.16, 1.1, 0.26, u.cloth, 0, 0, -0.9));
    p.push(box(0.22, 0.1, 0.46, 0.02, 0.86, 0, u.gear));                        // belt
    p.push(box(0.14, 0.32, 0.3, -0.21, 1.15, 0, u.gear));                       // pack
    const head = new THREE.SphereGeometry(0.11, 8, 6); head.translate(0.02, 1.56, 0); p.push(paint(head, ...lin(u.skin)));
    if (side === 'us') {
      const h = new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2); h.scale(1.05, 0.9, 1); h.translate(0.01, 1.6, 0); p.push(paint(h, ...lin(u.helm)));
      p.push(cyl(0.17, 0.17, 0.025, 12, 0.01, 1.6, 0, u.helm));               // M1 rim
    } else {
      const h = new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2); h.translate(0.0, 1.62, 0); p.push(paint(h, ...lin(u.helm)));
      p.push(cyl(0.155, 0.2, 0.1, 12, -0.01, 1.57, 0, u.helm, 0, 0, true));   // the flared Stahlhelm skirt
    }
    p.push(box(1.05, 0.05, 0.05, 0.42, 1.18, 0.04, [0.2, 0.15, 0.1], 0, 0, 0.2)); // rifle
    return merge(p);
  }

  // the same figure in two parts for animation: everything above the hips, and one leg; both
  // with the hip joint at the origin so a leg can swing and the body can kneel
  function soldierParts(side) {
    const u = UNI[side], p = [];
    p.push(box(0.3, 0.62, 0.44, 0, 1.12, 0, u.cloth));
    p.push(box(0.12, 0.6, 0.12, 0.12, 1.08, -0.27, u.cloth, 0, 0, -0.5));
    p.push(box(0.12, 0.6, 0.12, 0.16, 1.1, 0.26, u.cloth, 0, 0, -0.9));
    p.push(box(0.22, 0.1, 0.46, 0.02, 0.86, 0, u.gear));
    p.push(box(0.14, 0.32, 0.3, -0.21, 1.15, 0, u.gear));
    const head = new THREE.SphereGeometry(0.11, 8, 6); head.translate(0.02, 1.56, 0); p.push(paint(head, ...lin(u.skin)));
    if (side === 'us') {
      const h = new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2); h.scale(1.05, 0.9, 1); h.translate(0.01, 1.6, 0); p.push(paint(h, ...lin(u.helm)));
      p.push(cyl(0.17, 0.17, 0.025, 12, 0.01, 1.6, 0, u.helm));
    } else {
      const h = new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2); h.translate(0.0, 1.62, 0); p.push(paint(h, ...lin(u.helm)));
      p.push(cyl(0.155, 0.2, 0.1, 12, -0.01, 1.57, 0, u.helm, 0, 0, true));
    }
    p.push(box(1.05, 0.05, 0.05, 0.42, 1.18, 0.04, [0.2, 0.15, 0.1], 0, 0, 0.2));
    const upper = merge(p); upper.translate(0, -0.82, 0);
    const leg = merge([box(0.16, 0.82, 0.16, 0, -0.41, 0, u.pants), box(0.2, 0.14, 0.17, 0.04, -0.75, 0, [0.13, 0.11, 0.09])]);
    return { upper, leg };
  }

  // ---- machine guns ------------------------------------------------------------------------
  function mg(side) {
    const p = [], metal = [0.12, 0.12, 0.12];
    if (side === 'us') {      // Browning M1919A4 on the low tripod
      p.push(box(1.0, 0.13, 0.13, 0.3, 0.42, 0, metal)); p.push(cyl(0.04, 0.04, 0.6, 6, 0.9, 0.44, 0, metal, 0, Math.PI / 2));
      p.push(box(0.2, 0.18, 0.16, -0.25, 0.42, 0, [0.4, 0.3, 0.2]));
      p.push(box(0.05, 0.5, 0.05, 0.25, 0.2, -0.25, metal, 0.5)); p.push(box(0.05, 0.5, 0.05, 0.25, 0.2, 0.25, metal, -0.5)); p.push(box(0.7, 0.05, 0.05, -0.15, 0.16, 0, metal, 0, 0, 0.4));
      p.push(box(0.25, 0.2, 0.12, 0.2, 0.3, 0.25, [0.32, 0.33, 0.2])); // ammo box
    } else {                  // MG 42 on the Lafette 34 tripod
      p.push(box(1.22, 0.1, 0.09, 0.3, 0.55, 0, metal)); p.push(box(0.3, 0.12, 0.08, -0.4, 0.53, 0, [0.15, 0.13, 0.11]));
      p.push(cyl(0.05, 0.05, 0.08, 8, 0.92, 0.55, 0, metal, 0, Math.PI / 2));
      p.push(box(0.05, 0.75, 0.05, 0.2, 0.28, -0.3, metal, 0.6)); p.push(box(0.05, 0.75, 0.05, 0.2, 0.28, 0.3, metal, -0.6)); p.push(box(0.9, 0.05, 0.05, -0.35, 0.25, 0, metal, 0, 0, 0.45));
      p.push(box(0.22, 0.16, 0.1, 0.25, 0.44, 0.2, [0.24, 0.27, 0.22])); // belt drum box
    }
    return merge(p);
  }

  // ---- tanks ------------------------------------------------------------------------------
  function camoTex(base, blots, mark) {
    return canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (const [c, n, s] of blots) for (let i = 0; i < n; i++) {
        g.fillStyle = c; g.beginPath();
        let x = vr() * w, y = vr() * h; g.moveTo(x, y);
        for (let k = 0; k < 7; k++) { x += (vr() - 0.5) * s; y += (vr() - 0.3) * s * 0.6; g.lineTo(x, y); }
        g.closePath(); g.fill();
      }
      for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${vr() < 0.5 ? '40,30,20' : '200,190,160'},${vr() * 0.07})`; g.fillRect(vr() * w, vr() * h, 3, 3); }
      // mud and dust low on the hull (bottom of the texture)
      const gr = g.createLinearGradient(0, h * 0.6, 0, h); gr.addColorStop(0, 'rgba(90,75,50,0)'); gr.addColorStop(1, 'rgba(90,75,50,0.55)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      if (mark) mark(g, w, h);
    }, true);
  }
  function uvBox(w, h, d, x, y, z, rx = 0) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    const p = g.attributes.position, uv = g.attributes.uv, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const sideFace = Math.abs(n.getZ(i)) > 0.5;
      uv.setXY(i, (sideFace ? p.getX(i) : p.getZ(i) + p.getX(i)) / 3 + 0.5, p.getY(i) / 3 + 0.5);
    }
    if (rx) g.rotateX(rx);
    g.translate(x, y, z); return g;
  }
  function wedge(len, w, h, x, y, z, slopeFront) {
    // upper hull with a sloped front plate (the Sherman's 56 degree glacis)
    const fl = h / Math.tan(slopeFront);
    const L = len / 2, W = w / 2;
    const v = [[-L, 0, -W], [L, 0, -W], [L - fl, h, -W], [-L, h, -W], [-L, 0, W], [L, 0, W], [L - fl, h, W], [-L, h, W]];
    const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [1, 2, 6], [1, 6, 5], [3, 7, 6], [3, 6, 2], [0, 4, 7], [0, 7, 3]];
    const pos = [], uv = [];
    for (const t of f) for (const k of t) { pos.push(v[k][0] + x, v[k][1] + y, v[k][2] + z); uv.push((v[k][0] + v[k][2]) / 3 + 0.5, v[k][1] / 3 + 0.5); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals(); return g;
  }
  function wheelsAndTracks(len, w, wheelN, wheelR, trackH, y0) {
    const parts = [];
    const tc = [0.15, 0.14, 0.12];
    for (const s of [-1, 1]) {
      parts.push(box(len, trackH, 0.5, 0, y0 + trackH / 2, s * (w / 2 - 0.25), tc));
      for (let i = 0; i < wheelN; i++) {
        const x = -len / 2 + 0.55 + i * (len - 1.1) / (wheelN - 1);
        parts.push(cyl(wheelR, wheelR, 0.18, 10, x, y0 + wheelR * 0.9, s * (w / 2 - 0.02), [0.2, 0.2, 0.17], Math.PI / 2));
      }
    }
    return merge(parts);
  }
  function starMark(g, w, h) {
    g.save(); g.translate(w * 0.5, h * 0.5);
    g.strokeStyle = '#e8e6dc'; g.lineWidth = 7; g.beginPath(); g.arc(0, 0, 62, 0, 7); g.stroke();
    g.fillStyle = '#e8e6dc'; g.beginPath();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 22 : 56, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.fill(); g.restore();
  }
  function crossMark(g, w, h) {
    g.save(); g.translate(w * 0.3, h * 0.45);
    g.fillStyle = '#e9e6dc'; g.fillRect(-34, -10, 68, 20); g.fillRect(-10, -34, 20, 68);
    g.fillStyle = '#151515'; g.fillRect(-26, -5, 52, 10); g.fillRect(-5, -26, 10, 52);
    g.restore();
    g.fillStyle = '#e9e6dc'; g.font = 'bold 44px sans-serif'; g.fillText('623', w * 0.6, h * 0.5);
  }
  const once = f => { let t = null; return () => t || (t = f()); };   // one canvas per paint scheme, shared by every vehicle
  const shermanTex = once(() => camoTex('#4a4a2c', [['#55553a', 30, 140], ['#3f3f25', 20, 110]]));
  const shermanDeck = once(() => camoTex('#4a4a2c', [['#55553a', 20, 140]], starMark));
  const pz4Tex = once(() => camoTex('#a8915a', [['#4d5a34', 22, 160], ['#6a4b32', 16, 140]], crossMark));
  const stugTex = once(() => camoTex('#9f8a56', [['#56603a', 26, 150], ['#6d4e34', 12, 120]], crossMark));

  function sherman() {
    const T = shermanTex(), D = shermanDeck();
    const mat = new THREE.MeshStandardMaterial({ map: T, roughness: 0.8, metalness: 0.15 });
    const deckMat = new THREE.MeshStandardMaterial({ map: D, roughness: 0.8, metalness: 0.15 });
    const dark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.2 });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(wheelsAndTracks(5.8, 2.62, 6, 0.33, 0.95, 0), dark));
    g.add(new THREE.Mesh(uvBox(5.5, 0.6, 2.1, 0, 0.75, 0), mat));
    g.add(new THREE.Mesh(wedge(5.7, 2.62, 1.0, 0, 1.05, 0, 0.98), mat));
    const deck = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), deckMat); deck.rotation.x = -Math.PI / 2; deck.position.set(-1.6, 2.06, 0); g.add(deck);
    // stowage: bedrolls and jerricans on the rear deck
    g.add(new THREE.Mesh(merge([box(0.9, 0.35, 2.2, -2.5, 2.2, 0, [0.42, 0.38, 0.26]), box(0.35, 0.4, 0.25, -2.6, 2.25, 0.9, [0.3, 0.32, 0.2])]), dark));
    const tur = new THREE.Group(); tur.position.set(0.3, 2.05, 0);
    const shell = new THREE.SphereGeometry(1.0, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2); shell.scale(1.25, 0.82, 1.05);
    const tm = new THREE.Mesh(shell, mat); tur.add(tm);
    tur.add(new THREE.Mesh(uvBox(0.35, 0.62, 1.1, 1.25, 0.38, 0), mat));               // mantlet
    const gun = new THREE.Group(); gun.position.set(1.35, 0.4, 0);
    gun.add(new THREE.Mesh(cyl(0.075, 0.085, 2.6, 10, 1.3, 0, 0, [0.29, 0.29, 0.19], 0, Math.PI / 2), dark));
    tur.add(gun);
    tur.add(new THREE.Mesh(merge([cyl(0.32, 0.32, 0.18, 12, -0.45, 0.86, 0.3, [0.29, 0.29, 0.19]), box(0.9, 0.06, 0.06, 0.2, 1.15, -0.35, [0.1, 0.1, 0.1]), box(0.1, 0.35, 0.08, -0.2, 0.98, -0.35, [0.1, 0.1, 0.1])]), dark));
    g.add(tur);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return { group: g, turret: tur, gun, muzzle: new THREE.Vector3(4.0, 2.45, 0), height: 2.9 };
  }
  function panzer4() {
    const T = pz4Tex();
    const mat = new THREE.MeshStandardMaterial({ map: T, roughness: 0.82, metalness: 0.12 });
    const dark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.2 });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(wheelsAndTracks(5.9, 2.88, 8, 0.3, 0.9, 0), dark));
    g.add(new THREE.Mesh(uvBox(5.9, 0.7, 2.1, 0, 0.75, 0), mat));
    g.add(new THREE.Mesh(uvBox(5.4, 0.8, 2.86, -0.15, 1.5, 0), mat));
    g.add(new THREE.Mesh(uvBox(0.4, 0.95, 2.6, 2.75, 1.0, 0, 0.0), mat));             // near-vertical 80 mm front plate
    for (const s of [-1, 1]) g.add(new THREE.Mesh(uvBox(4.6, 0.95, 0.06, -0.2, 1.25, s * 1.62), mat)); // Schürzen
    g.add(new THREE.Mesh(merge([box(0.5, 0.25, 0.4, -2.4, 2.0, -0.9, [0.16, 0.16, 0.14]), box(0.7, 0.2, 0.8, 2.2, 2.0, 0.6, [0.35, 0.3, 0.2])]), dark));
    const tur = new THREE.Group(); tur.position.set(0.2, 1.9, 0);
    tur.add(new THREE.Mesh(uvBox(2.2, 0.8, 1.8, 0, 0.42, 0), mat));
    tur.add(new THREE.Mesh(uvBox(2.4, 0.8, 0.05, -0.3, 0.42, 1.15), mat));             // turret skirts
    tur.add(new THREE.Mesh(uvBox(2.4, 0.8, 0.05, -0.3, 0.42, -1.15), mat));
    tur.add(new THREE.Mesh(uvBox(1.3, 0.8, 0.05, -1.5, 0.42, 0.55, 0), mat));
    tur.add(new THREE.Mesh(merge([cyl(0.33, 0.33, 0.35, 12, -0.6, 0.95, 0, [0.5, 0.44, 0.28])]), dark));  // cupola
    const gun = new THREE.Group(); gun.position.set(1.15, 0.45, 0);
    gun.add(new THREE.Mesh(merge([cyl(0.065, 0.075, 3.6, 10, 1.8, 0, 0, [0.55, 0.47, 0.3], 0, Math.PI / 2),
      cyl(0.12, 0.12, 0.35, 10, 3.65, 0, 0, [0.2, 0.2, 0.18], 0, Math.PI / 2), box(0.5, 0.42, 0.55, 0.1, 0, 0, [0.55, 0.47, 0.3])]), dark));
    tur.add(gun);
    g.add(tur);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return { group: g, turret: tur, gun, muzzle: new THREE.Vector3(5.2, 2.35, 0), height: 2.7 };
  }

  // P-47D Thunderbolt in olive drab with the black-and-white invasion stripes of June-August 1944
  function p47() {
    const od = [0.33, 0.33, 0.21], w = [0.86, 0.85, 0.8], k = [0.08, 0.08, 0.08], p = [];
    p.push(cyl(0.72, 0.6, 9.2, 12, -0.4, 0, 0, od, 0, Math.PI / 2));                  // fuselage
    p.push(cyl(0.88, 0.8, 1.6, 14, 4.6, 0, 0, od, 0, Math.PI / 2));                   // cowling
    p.push(cyl(0.35, 0.6, 2.2, 10, -5.9, 0.15, 0, od, 0, Math.PI / 2));               // tail cone
    p.push(box(1.6, 0.45, 0.7, 1.0, 0.75, 0, [0.25, 0.3, 0.32]));                       // canopy
    // wings: olive outboard, five stripes inboard
    for (const sd of [-1, 1]) {
      p.push(box(2.3, 0.22, 3.4, 1.2, -0.3, sd * 4.8, od));
      for (let i = 0; i < 5; i++) p.push(box(2.3, 0.23, 0.52, 1.2, -0.3, sd * (0.75 + i * 0.52 + 0.26), i % 2 ? w : k));
      p.push(box(1.4, 0.18, 2.2, -5.9, 0.25, sd * 1.4, od));                            // tailplane
    }
    for (let i = 0; i < 5; i++) p.push(cyl(0.66, 0.66, 0.42, 12, -3.0 - i * 0.42, 0, 0, i % 2 ? w : k, 0, Math.PI / 2)); // fuselage bands
    p.push(box(1.6, 1.7, 0.14, -6.2, 1.0, 0, od));                                      // fin
    p.push(box(0.12, 3.6, 0.22, 5.45, 0, 0, [0.12, 0.12, 0.12]));                       // propeller blur
    p.push(box(0.12, 0.22, 3.6, 5.45, 0, 0, [0.12, 0.12, 0.12]));
    const g = new THREE.Mesh(merge(p), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 }));
    g.castShadow = true;
    return g;
  }
  // supply lorries: the GMC "Deuce and a half" and the Opel Blitz, canvas over the bed
  function truck(side) {
    const body = side === 'us' ? [0.33, 0.33, 0.21] : [0.36, 0.38, 0.34], canvas = side === 'us' ? [0.42, 0.4, 0.28] : [0.4, 0.4, 0.36], dk = [0.1, 0.1, 0.09], p = [];
    p.push(box(6.6, 0.35, 2.2, 0, 0.75, 0, dk));                         // chassis
    p.push(box(1.7, 1.3, 2.1, 2.0, 1.55, 0, body));                     // cab
    p.push(box(1.1, 0.9, 1.9, 3.2, 1.3, 0, body));                      // bonnet
    p.push(box(3.6, 0.6, 2.25, -1.25, 1.25, 0, body));                  // bed
    const tarp = new THREE.CylinderGeometry(1.15, 1.15, 3.6, 10, 1, false, 0, Math.PI); tarp.rotateZ(Math.PI / 2); tarp.rotateX(Math.PI / 2); tarp.rotateY(Math.PI / 2); tarp.translate(-1.25, 1.55, 0);
    p.push(paint(tarp, ...lin(canvas)));
    for (const x of [2.5, -0.6, -2.0]) for (const sd of [-1, 1]) p.push(cyl(0.48, 0.48, 0.35, 10, x, 0.48, sd * 1.0, dk, Math.PI / 2));
    const m = new THREE.Mesh(merge(p), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
    m.castShadow = true; return m;
  }
  // the Rhino: the same Sherman with the Culin hedgerow cutter, steel prongs at the bow
  function rhino() {
    const r = sherman();
    const dk = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.5 });
    const p = [box(0.3, 0.3, 2.5, 2.95, 0.75, 0, [0.22, 0.22, 0.2])];
    for (let i = 0; i < 6; i++) p.push(box(0.9, 0.12, 0.12, 3.45, 0.75 + (i % 2) * 0.25, -1.05 + i * 0.42, [0.24, 0.24, 0.22], 0, 0, -0.25));
    const m = new THREE.Mesh(merge(p), dk); m.castShadow = true; r.group.add(m);
    return r;
  }
  // M10 Wolverine: sloped hull, a big open-topped five-sided turret and the long 3-inch gun
  function m10() {
    const mat = new THREE.MeshStandardMaterial({ map: shermanTex(), roughness: 0.8, metalness: 0.15 });
    const dark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.2 });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(wheelsAndTracks(5.8, 3.0, 6, 0.33, 0.95, 0), dark));
    g.add(new THREE.Mesh(uvBox(5.5, 0.6, 2.3, 0, 0.75, 0), mat));
    g.add(new THREE.Mesh(wedge(5.9, 3.0, 0.95, 0, 1.05, 0, 0.8), mat));
    const tur = new THREE.Group(); tur.position.set(0.1, 2.0, 0);
    const ring = new THREE.CylinderGeometry(1.35, 1.5, 0.95, 5, 1, true); ring.rotateY(Math.PI / 5);
    tur.add(new THREE.Mesh(ring, new THREE.MeshStandardMaterial({ map: shermanTex(), roughness: 0.8, metalness: 0.15, side: THREE.DoubleSide })));
    tur.add(new THREE.Mesh(merge([box(0.9, 0.6, 1.6, -1.55, 0.25, 0, [0.29, 0.29, 0.19])]), dark));       // counterweights
    const gun = new THREE.Group(); gun.position.set(1.2, 0.35, 0);
    gun.add(new THREE.Mesh(merge([cyl(0.07, 0.08, 3.4, 10, 1.7, 0, 0, [0.29, 0.29, 0.19], 0, Math.PI / 2), box(0.5, 0.5, 0.6, 0, 0, 0, [0.29, 0.29, 0.19])]), dark));
    tur.add(gun); g.add(tur);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return { group: g, turret: tur, gun, height: 2.6 };
  }
  // StuG III G: low, no turret, the gun in a fixed casemate with the "Saukopf" mantlet
  function stug() {
    const mat = new THREE.MeshStandardMaterial({ map: stugTex(), roughness: 0.82, metalness: 0.12 });
    const dark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.2 });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(wheelsAndTracks(5.5, 2.95, 6, 0.32, 0.85, 0), dark));
    g.add(new THREE.Mesh(uvBox(5.4, 0.7, 2.2, 0, 0.72, 0), mat));
    g.add(new THREE.Mesh(wedge(3.6, 2.4, 0.85, -0.4, 1.07, 0, 0.6), mat));
    for (const sd of [-1, 1]) g.add(new THREE.Mesh(uvBox(4.4, 0.85, 0.05, -0.3, 1.25, sd * 1.55), mat));
    const tur = new THREE.Group(); tur.position.set(1.0, 1.55, 0);
    const gun = new THREE.Group(); gun.position.set(0.3, 0.05, 0);
    const sau = new THREE.SphereGeometry(0.42, 10, 8); sau.scale(1.3, 0.9, 0.9);
    gun.add(new THREE.Mesh(merge([paint(sau, 0.4, 0.34, 0.2), cyl(0.065, 0.075, 3.4, 10, 1.9, 0, 0, [0.55, 0.47, 0.3], 0, Math.PI / 2), cyl(0.12, 0.12, 0.32, 10, 3.6, 0, 0, [0.2, 0.2, 0.18], 0, Math.PI / 2)]), dark));
    tur.add(gun); g.add(tur);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return { group: g, turret: tur, gun, height: 2.2 };
  }
  // Pak 40: split trail, a double gun shield, the long 75 mm barrel with muzzle brake; facing +x
  function pak40() {
    const gr = [0.42, 0.44, 0.38], dk = [0.14, 0.14, 0.13], p = [];
    p.push(box(0.08, 1.15, 2.1, 0.35, 0.75, 0, gr)); p.push(box(0.08, 0.5, 2.0, 0.42, 0.2, 0, gr));
    p.push(cyl(0.06, 0.07, 3.2, 10, 1.6, 0.85, 0, dk, 0, Math.PI / 2)); p.push(cyl(0.11, 0.11, 0.3, 10, 3.25, 0.85, 0, dk, 0, Math.PI / 2));
    p.push(box(1.2, 0.35, 0.45, -0.2, 0.85, 0, gr));
    for (const sd of [-1, 1]) { p.push(box(2.6, 0.12, 0.12, -1.3, 0.3, sd * 0.45, gr, 0, sd * 0.35, 0)); p.push(cyl(0.38, 0.38, 0.16, 12, 0.1, 0.38, sd * 0.95, dk, Math.PI / 2)); }
    return merge(p);
  }
  // mortar on its base plate and bipod (M1 81 mm / 8 cm Granatwerfer 34), tube pointing +x and up
  function mortar() {
    const dk = [0.16, 0.17, 0.14], p = [];
    p.push(box(0.55, 0.06, 0.55, -0.4, 0.03, 0, dk));
    p.push(cyl(0.05, 0.05, 1.25, 8, 0, 0.55, 0, dk, 0, -0.75));
    p.push(box(0.03, 0.75, 0.03, 0.3, 0.35, -0.2, dk, 0.35)); p.push(box(0.03, 0.75, 0.03, 0.3, 0.35, 0.2, dk, -0.35));
    p.push(box(0.35, 0.22, 0.25, -0.2, 0.11, 0.6, [0.32, 0.33, 0.22]));
    return merge(p);
  }
  return { soldier, soldierParts, mg, sherman, panzer4, p47, truck, rhino, m10, stug, pak40, mortar };
})();
