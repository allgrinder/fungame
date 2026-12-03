// PROTOTYPE - NOT FOR PRODUCTION
// Question: Macht es Spaß, Truppen in Echtzeit über ein echtes Wegenetz zu verteilen, wenn die Gefechte realistisch-autonom ablaufen?
// Date: 2026-11-25
// Visual effects: smoke, fire, dust, debris, tracers, muzzle flashes and flash light.
// Pure presentation: never reads or changes gameplay, never calls rng().
'use strict';
const FX = (() => {
  let scene, camera, renderer;
  let fr = 99; const fRand = () => { fr = (fr * 1664525 + 1013904223) >>> 0; return fr / 4294967296; };

  // ---- a CPU particle pool drawn as soft sprites ------------------------------------------
  function Pool(max, additive) {
    const pos = new Float32Array(max * 3), col = new Float32Array(max * 4), size = new Float32Array(max), seed = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('pcolor', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('psize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('pseed', new THREE.BufferAttribute(seed, 1));
    for (let i = 0; i < max; i++) seed[i] = fRand() * 100;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 600 }, fogColor: { value: new THREE.Color(0xb3b5ac) }, fogNear: { value: 2600 }, fogFar: { value: 9500 }, uSun: { value: new THREE.Vector3(-0.6, 0.6, -0.4).normalize() } },
      vertexShader: `attribute vec4 pcolor; attribute float psize; attribute float pseed; uniform float uScale;
        varying vec4 vC; varying float vS; varying float vD;
        void main(){ vC = pcolor; vS = pseed; vec4 mv = modelViewMatrix * vec4(position,1.0); vD = -mv.z;
          gl_PointSize = psize * uScale / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vC; varying float vS; varying float vD; uniform vec3 fogColor; uniform float fogNear, fogFar;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){
          vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0;
          float puff = n(p * 4.0 + vS) * 0.6 + n(p * 9.0 - vS) * 0.4;
          float a = smoothstep(1.0, 0.35, r + (puff - 0.5) * 0.55);
          if (a <= 0.01) discard;
          vec3 c = ${additive ? 'vC.rgb' : 'pow(vC.rgb, vec3(2.0)) * 1.15 * (0.7 + 0.5 * (0.5 - p.y) + 0.25 * puff)'};
          float f = smoothstep(fogNear, fogFar, vD);
          ${additive ? 'gl_FragColor = vec4(c * vC.a * a, 1.0);' : 'gl_FragColor = vec4(mix(c, fogColor, f), vC.a * a);'}
        }`,
    });
    const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = additive ? 3 : 2;
    const P = [];   // live particles
    return {
      pts, mat,
      add(o) { if (P.length < max) P.push(o); },
      update(dt) {
        let k = 0;
        for (let i = P.length - 1; i >= 0; i--) {
          const p = P[i]; p.age += dt;
          if (p.age >= p.life) { P[i] = P[P.length - 1]; P.pop(); }
        }
        for (const p of P) {
          const t = p.age / p.life;
          p.vx *= 1 - p.drag * dt; p.vz *= 1 - p.drag * dt; p.vy = p.vy * (1 - p.drag * dt) + (p.rise || 0) * dt - (p.grav || 0) * dt;
          p.x += (p.vx + (p.wind || 0)) * dt; p.y += p.vy * dt; p.z += p.vz * dt;
          if (p.grav) { const gy = World.height(p.x, p.z); if (p.y < gy) { p.y = gy; p.vy *= -0.2; p.vx *= 0.5; p.vz *= 0.5; } }
          pos[k * 3] = p.x; pos[k * 3 + 1] = p.y; pos[k * 3 + 2] = p.z;
          const c0 = p.c0, c1 = p.c1 || p.c0;
          col[k * 4] = c0[0] + (c1[0] - c0[0]) * t; col[k * 4 + 1] = c0[1] + (c1[1] - c0[1]) * t; col[k * 4 + 2] = c0[2] + (c1[2] - c0[2]) * t;
          const fadeIn = Math.min(1, p.age / (p.fin || 0.05));
          // soft contact with the ground: a puff fades where it would cut into the terrain
          const sz = p.s0 + (p.s1 - p.s0) * Math.sqrt(t), above = p.y - World.height(p.x, p.z);
          const soft = additive ? 1 : Math.min(1, Math.max(0, above / (sz * 0.45) + 0.15));
          col[k * 4 + 3] = p.a * fadeIn * soft * (1 - Math.pow(t, p.fexp || 1.5));
          size[k] = p.s0 + (p.s1 - p.s0) * Math.sqrt(t);
          k++;
        }
        g.setDrawRange(0, k);
        g.attributes.position.needsUpdate = g.attributes.pcolor.needsUpdate = g.attributes.psize.needsUpdate = true;
      },
      count: () => P.length,
    };
  }

  let smoke, fire, tracers, lights = [], emitters = [];
  // ---- tracers: short bright streaks flying from muzzle to target --------------------------
  function Tracers(max) {
    const pos = new Float32Array(max * 6), col = new Float32Array(max * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const lines = new THREE.LineSegments(g, mat); lines.frustumCulled = false; lines.renderOrder = 4;
    const T = [];
    return {
      lines,
      add(a, b, c, speed = 750, len = 14) { if (T.length < max) T.push({ a, b, c, d: a.distanceTo(b), t: 0, speed, len }); },
      update(dt) {
        let k = 0;
        for (let i = T.length - 1; i >= 0; i--) { T[i].t += dt * T[i].speed; if (T[i].t - T[i].len > T[i].d) { T[i] = T[T.length - 1]; T.pop(); } }
        for (const r of T) {
          const h = Math.min(r.d, r.t) / r.d, tl = Math.max(0, r.t - r.len) / r.d;
          for (const [j, f] of [[0, tl], [1, h]]) {
            pos[k * 6 + j * 3] = r.a.x + (r.b.x - r.a.x) * f; pos[k * 6 + j * 3 + 1] = r.a.y + (r.b.y - r.a.y) * f; pos[k * 6 + j * 3 + 2] = r.a.z + (r.b.z - r.a.z) * f;
            const fade = j ? 1 : 0.15;
            col[k * 6 + j * 3] = r.c[0] * fade; col[k * 6 + j * 3 + 1] = r.c[1] * fade; col[k * 6 + j * 3 + 2] = r.c[2] * fade;
          }
          k++;
        }
        g.setDrawRange(0, k * 2);
        g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
      },
    };
  }

  // rain: streaks falling in a box around the point the camera looks at
  let rain = null;
  function Rain(n) {
    const pos = new Float32Array(n * 6), seeds = [];
    for (let i = 0; i < n; i++) seeds.push([fRand(), fRand(), fRand()]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.LineBasicMaterial({ color: 0xb8c0c4, transparent: true, opacity: 0, depthWrite: false });
    const lines = new THREE.LineSegments(g, mat); lines.frustumCulled = false;
    let t = 0;
    return { lines, update(dt, cx, cy, cz, size, amount) {
      t += dt; mat.opacity = 0.2 * amount; lines.visible = amount > 0.02;
      if (!lines.visible) return;
      const H = size * 0.7, len = size * 0.018;
      g.setDrawRange(0, Math.floor(n * Math.min(1, amount * 1.2)) * 2);
      for (let i = 0; i < n; i++) {
        const [a, b, c] = seeds[i];
        const x = cx + (a - 0.5) * size, z = cz + (b - 0.5) * size;
        const y = cy + H - ((c * H + t * 60) % H);
        pos[i * 6] = x; pos[i * 6 + 1] = y; pos[i * 6 + 2] = z;
        pos[i * 6 + 3] = x - 0.08 * len; pos[i * 6 + 4] = y - len; pos[i * 6 + 5] = z;
      }
      g.attributes.position.needsUpdate = true;
    } };
  }
  function init(sc, cam, rend) {
    rain = Rain(5000); sc.add(rain.lines);
    scene = sc; camera = cam; renderer = rend;
    smoke = Pool(5000, false); fire = Pool(2500, true); tracers = Tracers(600);
    scene.add(smoke.pts); scene.add(fire.pts); scene.add(tracers.lines);
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffaa55, 0, 90, 1.6); l.userData.until = 0; scene.add(l); lights.push(l); }
  }
  let now = 0;
  function flash(p, power, range = 80, dur = 0.12, color = 0xffaa55) {
    let l = lights.find(q => q.userData.until < now) || lights[0];
    l.position.copy(p); l.position.y += 4; l.color.setHex(color); l.intensity = power; l.distance = range; l.userData.until = now + dur; l.userData.p0 = power; l.userData.dur = dur;
  }

  // ---- compound effects ----------------------------------------------------------------------
  function muzzle(p, dir, big) {
    const n = big ? 10 : 2;
    for (let i = 0; i < n; i++) fire.add({ x: p.x, y: p.y, z: p.z, vx: dir.x * (big ? 30 : 6) + (fRand() - .5) * 4, vy: (fRand() - .3) * 3, vz: dir.z * (big ? 30 : 6) + (fRand() - .5) * 4, drag: 6, age: 0, life: big ? 0.18 : 0.06, s0: big ? 3.5 : 0.9, s1: big ? 6 : 0.4, c0: [1, 0.75, 0.35], c1: [1, 0.35, 0.1], a: 1.6 });
    if (big) {
      for (let i = 0; i < 14; i++) smoke.add({ x: p.x, y: p.y, z: p.z, vx: dir.x * 14 + (fRand() - .5) * 8, vy: fRand() * 2, vz: dir.z * 14 + (fRand() - .5) * 8, drag: 2.2, rise: 0.6, wind: 1.5, age: 0, life: 3 + fRand() * 2, s0: 3, s1: 11, c0: [0.62, 0.6, 0.56], a: 0.45 });
      // the muzzle blast kicks up dust around the tank
      for (let i = 0; i < 10; i++) { const a = fRand() * 6.28; smoke.add({ x: p.x + Math.cos(a) * 3, y: World.height(p.x, p.z) + 0.5, z: p.z + Math.sin(a) * 3, vx: Math.cos(a) * 9, vy: 0.5, vz: Math.sin(a) * 9, drag: 2.5, rise: 0.2, age: 0, life: 2.5, s0: 2, s1: 8, c0: [0.58, 0.52, 0.42], a: 0.35 }); }
      flash(p, 260, 120, 0.1);
    }
  }
  function explosion(x, z, big, kind) {
    const y = World.height(x, z);
    const p = new THREE.Vector3(x, y, z);
    // the fireball
    for (let i = 0; i < (big ? 16 : 8); i++) fire.add({ x, y: y + 1, z, vx: (fRand() - .5) * 20, vy: 5 + fRand() * 14, vz: (fRand() - .5) * 20, drag: 5, age: 0, life: 0.25 + fRand() * 0.2, s0: big ? 7 : 4, s1: big ? 12 : 7, c0: [1, 0.8, 0.45], c1: [0.9, 0.3, 0.05], a: 1.5 });
    // a fountain of earth, then a drifting brown-grey cloud
    for (let i = 0; i < (big ? 34 : 18); i++) {
      const a = fRand() * 6.28, sp = fRand();
      smoke.add({ x, y: y + 0.5, z, vx: Math.cos(a) * sp * 9, vy: 8 + fRand() * (big ? 26 : 16), vz: Math.sin(a) * sp * 9, drag: 1.6, rise: -3, wind: 2, age: 0, life: 2.5 + fRand() * 3, s0: 3, s1: big ? 15 : 10, c0: [0.36, 0.3, 0.24], c1: [0.55, 0.52, 0.48], a: 0.75, fexp: 2 });
    }
    for (let i = 0; i < (big ? 10 : 5); i++) smoke.add({ x: x + (fRand() - .5) * 6, y: y + 1, z: z + (fRand() - .5) * 6, vx: (fRand() - .5) * 3, vy: 1 + fRand() * 2, vz: (fRand() - .5) * 3, drag: 0.5, rise: 0.8, wind: 2.5, age: 0, life: 9 + fRand() * 6, s0: 6, s1: big ? 26 : 18, c0: [0.5, 0.48, 0.44], c1: [0.66, 0.65, 0.62], a: 0.4, fin: 0.6 });
    // clods of earth falling back
    for (let i = 0; i < (big ? 24 : 10); i++) { const a = fRand() * 6.28; fire.add({ x, y: y + 1, z, vx: Math.cos(a) * (6 + fRand() * 14), vy: 10 + fRand() * 18, vz: Math.sin(a) * (6 + fRand() * 14), drag: 0.3, grav: 30, age: 0, life: 1.6, s0: 0.6, s1: 0.5, c0: [0.25, 0.18, 0.1], a: 0.0 }); }
    for (let i = 0; i < (big ? 18 : 8); i++) { const a = fRand() * 6.28; smoke.add({ x, y: y + 1, z, vx: Math.cos(a) * (6 + fRand() * 14), vy: 10 + fRand() * 18, vz: Math.sin(a) * (6 + fRand() * 14), drag: 0.2, grav: 30, age: 0, life: 1.8, s0: 0.7, s1: 0.6, c0: [0.16, 0.13, 0.1], a: 1, fexp: 6 }); }
    flash(p, big ? 900 : 400, big ? 160 : 100, 0.18);
    World.scar(x, z, big ? 7 : 4, 0.7); World.crater(x, z, big ? 3.6 : 2.2);
  }
  function smokeScreen(x, z) {
    const y = World.height(x, z);
    for (let i = 0; i < 10; i++) fire.add({ x, y: y + 2, z, vx: (fRand() - .5) * 26, vy: 6 + fRand() * 10, vz: (fRand() - .5) * 26, drag: 2, age: 0, life: 0.4, s0: 2, s1: 1, c0: [1, 1, 0.9], a: 1.2 });
    emitters.push({ x, z, until: now + tune.smoke_time * 0.8, rate: 9, kind: 'ws', acc: 0 });
  }
  function brewup(x, z) {
    explosion(x, z, true);
    emitters.push({ x, z, until: now + 150, rate: 8, kind: 'burn', acc: 0, born: now });
  }
  function updateEmitters(dt) {
    emitters = emitters.filter(e => e.until > now);
    for (const e of emitters) {
      e.acc += dt * e.rate;
      const y = World.height(e.x, e.z);
      while (e.acc > 1) {
        e.acc--;
        if (e.kind === 'ws') smoke.add({ x: e.x + (fRand() - .5) * 40, y: y + 1, z: e.z + (fRand() - .5) * 40, vx: (fRand() - .5) * 2, vy: 0.6 + fRand(), vz: (fRand() - .5) * 2, drag: 0.4, rise: 0.25, wind: 1.6, age: 0, life: 14 + fRand() * 6, s0: 10, s1: 34, c0: [0.92, 0.92, 0.9], c1: [0.85, 0.86, 0.86], a: 0.55, fin: 1.2 });
        else if (e.kind === 'burn') {
          const age = now - e.born, hot = Math.max(0, 1 - age / 60);
          if (fRand() < hot) fire.add({ x: e.x + (fRand() - .5) * 2, y: y + 2, z: e.z + (fRand() - .5) * 2, vx: (fRand() - .5), vy: 3 + fRand() * 3, vz: (fRand() - .5), drag: 1, age: 0, life: 0.6 + fRand() * 0.4, s0: 3, s1: 1, c0: [1, 0.7, 0.3], c1: [0.8, 0.2, 0.05], a: 1.4 });
          smoke.add({ x: e.x + (fRand() - .5) * 2, y: y + 3, z: e.z + (fRand() - .5) * 2, vx: (fRand() - .5), vy: 3 + fRand() * 2, vz: (fRand() - .5), drag: 0.3, rise: 0.4, wind: 3, age: 0, life: 12 + fRand() * 6, s0: 3, s1: 22, c0: [0.08, 0.07, 0.06], c1: [0.32, 0.31, 0.3], a: 0.65 * (0.4 + hot), fin: 0.4 });
        } else if (e.kind === 'city') {
          smoke.add({ x: e.x + (fRand() - .5) * 8, y: y + 6, z: e.z + (fRand() - .5) * 8, vx: 0, vy: 2.5 + fRand(), vz: 0, drag: 0.2, rise: 0.3, wind: 4, age: 0, life: 30, s0: 8, s1: 50, c0: [0.18, 0.17, 0.16], c1: [0.55, 0.54, 0.52], a: 0.35, fin: 2 });
        } else if (e.kind === 'dust') {
          smoke.add({ x: e.x, y: y + 1, z: e.z, vx: 0, vy: 0.5, vz: 0, drag: 1, wind: 1.5, age: 0, life: 4, s0: 3, s1: 10, c0: [0.6, 0.55, 0.45], a: 0.3 });
        }
      }
    }
  }
  function dust(x, z, a = 0.22) {
    smoke.add({ x: x + (fRand() - .5) * 3, y: World.height(x, z) + 0.8, z: z + (fRand() - .5) * 3, vx: (fRand() - .5), vy: 0.6, vz: (fRand() - .5), drag: 1, rise: 0.1, wind: 1.2, age: 0, life: 3.5, s0: 2.5, s1: 9, c0: [0.62, 0.57, 0.46], a, fin: 0.3 });
  }
  function update(dt, cam, viewH) {
    now += dt;
    smoke.mat.uniforms.uScale.value = fire.mat.uniforms.uScale.value = viewH * cam.projectionMatrix.elements[5] / 2;
    updateEmitters(dt);
    smoke.update(dt); fire.update(dt); tracers.update(dt);
    for (const l of lights) { const left = l.userData.until - now; l.intensity = left > 0 ? l.userData.p0 * left / l.userData.dur : 0; }
  }
  return {
    init, update, muzzle, rain: (...a) => rain && rain.update(...a), explosion, smokeScreen, brewup, dust, flash,
    tracer: (a, b, c, sp, len) => tracers.add(a, b, c, sp, len),
    city: (x, z, rate = 1.2) => emitters.push({ x, z, until: 1e9, rate, kind: 'city', acc: 0 }),
    clear() { emitters = []; },
  };
})();
