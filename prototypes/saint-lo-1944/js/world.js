// PROTOTYPE - NOT FOR PRODUCTION
// Question: Macht es Spaß, Truppen in Echtzeit über ein echtes Wegenetz zu verteilen, wenn die Gefechte realistisch-autonom ablaufen?
// Date: 2026-11-25
// The world: real terrain from MAPDATA, ground shading with Poly Haven detail textures,
// the Vire, hedgerows, trees, Norman stone farms and the ruins of Saint-Lô, sky and light.
'use strict';
const World = (() => {
  const M = window.MAPDATA;
  const G = M.G, SX = M.SX, SY = M.SY;
  const DX = SX / (G - 1), DZ = SY / (G - 1);
  // ---- heights -------------------------------------------------------------------------
  const raw = atob(M.heights);
  const H = new Float32Array(G * G);
  for (let i = 0; i < G * G; i++) H[i] = (raw.charCodeAt(2 * i) | (raw.charCodeAt(2 * i + 1) << 8)) / 20 - 10;
  function height(x, z) {
    let c = (x + SX / 2) / DX, r = (z + SY / 2) / DZ;
    c = Math.min(Math.max(c, 0), G - 1.001); r = Math.min(Math.max(r, 0), G - 1.001);
    const c0 = c | 0, r0 = r | 0, fc = c - c0, fr = r - r0, i = r0 * G + c0;
    return H[i] * (1 - fc) * (1 - fr) + H[i + 1] * fc * (1 - fr) + H[i + G] * (1 - fc) * fr + H[i + G + 1] * fc * fr;
  }
  const inside = (x, z, m = 0) => Math.abs(x) < SX / 2 - m && Math.abs(z) < SY / 2 - m;

  // ---- line of sight / cover grid (4 m cells): 1 hedge, 2 building, 3 wood, 4 water ------
  const CELL = 4, GW = Math.ceil(SX / CELL), GH = Math.ceil(SY / CELL);
  const occ = new Uint8Array(GW * GH);
  const cellOf = (x, z) => { const c = ((x + SX / 2) / CELL) | 0, r = ((z + SY / 2) / CELL) | 0; return (c < 0 || r < 0 || c >= GW || r >= GH) ? -1 : r * GW + c; };
  function mark(x, z, v, rad = 0) {
    for (let dz = -rad; dz <= rad; dz += CELL) for (let dx = -rad; dx <= rad; dx += CELL) {
      const k = cellOf(x + dx, z + dz); if (k >= 0 && occ[k] < v) occ[k] = v;
    }
  }
  const HG = M.hedges;
  for (let i = 0; i < HG.length; i += 3) {
    const x = HG[i], z = HG[i + 1], a = HG[i + 2], ca = Math.cos(a), sa = Math.sin(a);
    for (let t = -4; t <= 4; t += 2) mark(x + ca * t, z + sa * t, 1);
  }
  const TR = M.trees;
  for (let i = 0; i < TR.length; i += 4) if (TR[i + 3] === 3) mark(TR[i], TR[i + 1], 3);
  for (const b of M.buildings) mark(b[0], b[1], 2, Math.max(b[3], b[4]) * 0.4);
  const coverAt = (x, z) => { const k = cellOf(x, z); return k < 0 ? 0 : occ[k]; };
  // Line of sight with eye height: terrain, hedges (about 3 m of bank and bush), woods and
  // buildings block it. Bocage made most fights short; this is why.
  function los(ax, az, bx, bz, eyeA = 1.6, eyeB = 1.4) {
    const ha = height(ax, az) + eyeA, hb = height(bx, bz) + eyeB;
    const d = Math.hypot(bx - ax, bz - az); if (d < 30) return true;
    const n = Math.ceil(d / 6);
    for (let i = 1; i < n; i++) {
      const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      const ly = ha + (hb - ha) * t, gy = height(x, z);
      if (gy > ly) return false;
      const s = t * d, e = (1 - t) * d;
      if (s < 14 || e < 14) continue;               // the hedge you stand behind is your cover, not a wall
      const o = coverAt(x, z);
      if (o === 1 && gy + 3.0 > ly) return false;
      if ((o === 3 || o === 2) && gy + 8 > ly) return false;
    }
    return true;
  }

  // ---- textures ---------------------------------------------------------------------------
  function img(src) { const i = new Image(); i.src = src; return i; }
  function tex(src, repeat, srgb = true) {
    const t = new THREE.Texture(img(src));
    t.image.onload = () => { t.needsUpdate = true; };
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  }
  // scars: craters and burns painted at runtime onto a canvas the ground shader reads
  const scarCanvas = document.createElement('canvas'); scarCanvas.width = scarCanvas.height = 1024;
  const scarCtx = scarCanvas.getContext('2d');
  scarCtx.fillStyle = '#000'; scarCtx.fillRect(0, 0, 1024, 1024);
  const scarTex = new THREE.CanvasTexture(scarCanvas); scarTex.colorSpace = THREE.NoColorSpace;
  let scarDirty = false;
  function scar(x, z, r, strength = 1) {
    const u = (x + SX / 2) / SX * 1024, v = (z + SY / 2) / SY * 1024, R = Math.max(1.5, r / SX * 1024);
    const g = scarCtx.createRadialGradient(u, v, 0, u, v, R);
    g.addColorStop(0, `rgba(255,${(200 * strength) | 0},0,${0.9 * strength})`);
    g.addColorStop(0.55, `rgba(200,${(120 * strength) | 0},0,${0.6 * strength})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    scarCtx.globalCompositeOperation = 'lighter';
    scarCtx.fillStyle = g; scarCtx.beginPath(); scarCtx.arc(u, v, R, 0, 7); scarCtx.fill();
    scarCtx.globalCompositeOperation = 'source-over';
    scarDirty = true;
  }

  const CLOUD = { value: 0 }, WET = { value: 0 };   // drifting cloud shadows, shared by the ground and the foliage
  const GLSL_CLOUD = `uniform float uCloud;
    float cloudShade(vec2 xz){ vec2 q = xz * 0.0016 + vec2(uCloud * 0.012, uCloud * 0.006);
      float c = vnoise(vec3(q, 0.0)) * 0.65 + vnoise(vec3(q * 2.7, 1.0)) * 0.35;
      return 1.0 - smoothstep(0.5, 0.72, c) * 0.24; }`;
  const GLSL_NOISE = `
    float hash3(vec3 p){ p = fract(p*0.3183099+vec3(.1,.2,.3)); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    float vnoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
      return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

  // ---- ground material ---------------------------------------------------------------------
  function groundMaterial() {
    const T = window.TEX;
    const mat = new THREE.MeshStandardMaterial({ map: tex(T.color), roughness: 0.95, metalness: 0 });
    const U = {
      maskMap: { value: tex(T.mask, false, false) }, scarMap: { value: scarTex },
      grassD: { value: tex(T.grass_d, true) }, grassN: { value: tex(T.grass_n, true, false) },
      dirtD: { value: tex(T.dirt_d, true) }, dirtN: { value: tex(T.dirt_n, true, false) },
      gravD: { value: tex(T.gravel_d, true) }, gravN: { value: tex(T.gravel_n, true, false) },
      rubD: { value: tex(T.rubble_d, true) }, rubN: { value: tex(T.rubble_n, true, false) },
    };
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U); sh.uniforms.uCloud = CLOUD; sh.uniforms.uWet = WET;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWXZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWXZ = (modelMatrix * vec4(transformed,1.0)).xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec2 vWXZ;
        uniform sampler2D maskMap, scarMap, grassD, grassN, dirtD, dirtN, gravD, gravN, rubD, rubN;
        uniform float uWet;
        ${GLSL_NOISE}
        ${GLSL_CLOUD}
        vec3 detN; float roadW;`)
        .replace('#include <map_fragment>', `
          vec4 macro = texture2D(map, vMapUv);
          vec3 mk = texture2D(maskMap, vMapUv).rgb;
          vec2 sc = texture2D(scarMap, vMapUv).rg;
          vec2 uvA = vWXZ / 7.0, uvB = vWXZ / 23.0 + 0.37;
          vec3 g = mix(texture2D(grassD, uvA).rgb, texture2D(grassD, uvB).rgb, 0.45);
          vec3 d = mix(texture2D(dirtD, uvA).rgb, texture2D(dirtD, uvB).rgb, 0.4);
          vec3 r = texture2D(gravD, vWXZ / 5.0).rgb;
          vec3 u = texture2D(rubD, vWXZ / 6.0).rgb;
          // detail as relative brightness around each texture's mean, so the macro colour stays
          vec3 detail = g / vec3(0.30, 0.27, 0.16);
          detail = mix(detail, d / vec3(0.31, 0.25, 0.17), mk.g * 0.75);
          float lumD = dot(detail, vec3(0.333));
          vec3 col = macro.rgb * mix(vec3(1.0), vec3(lumD) * 0.55 + detail * 0.45, 0.85);
          col = mix(col, r * 1.05, mk.r * 0.75);
          float rub = clamp(mk.b + sc.g * 0.9, 0.0, 1.0);
          col = mix(col, u * vec3(0.5, 0.48, 0.46) + col * 0.15, rub * 0.8);
          col = mix(col, col * 0.25, clamp(sc.r * 1.2, 0.0, 0.85));                   // crater scorch
          float far = vnoise(vec3(vWXZ * 0.004, 0.0));
          col *= (0.9 + 0.2 * far) * 1.32;
          float lc = dot(col, vec3(0.333)); col = mix(vec3(lc), col, 1.18);
          // rain: everything darkens, the lanes turn to brown mud
          col = mix(col, col * vec3(0.72, 0.7, 0.66), uWet);
          col = mix(col, vec3(0.2, 0.15, 0.1), uWet * mk.r * 0.55);
          diffuseColor.rgb *= col * mix(cloudShade(vWXZ), 1.0, uWet * 0.8);
          roadW = mk.r;
          vec3 nG = texture2D(grassN, uvA).xyz * 2.0 - 1.0;
          vec3 nD = texture2D(dirtN, uvA).xyz * 2.0 - 1.0;
          vec3 nR = texture2D(gravN, vWXZ / 5.0).xyz * 2.0 - 1.0;
          vec3 nU = texture2D(rubN, vWXZ / 6.0).xyz * 2.0 - 1.0;
          detN = mix(mix(mix(nG, nD, mk.g * 0.75), nR, mk.r), nU, rub);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = normalize(normal + (viewMatrix * vec4(detN.x, 0.0, -detN.y, 0.0)).xyz * 0.55);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(mix(0.97, 0.85, roadW), mix(0.62, 0.28, roadW), uWet);`);
    };
    return mat;
  }

  // ---- foliage material: lumpy leaf shading by world-space noise ---------------------------
  function foliageMaterial(opts = {}) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, ...opts });
    mat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec4 wpp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wpp = instanceMatrix * wpp;
          #endif
          vWP = (modelMatrix * wpp).xyz;`);
      sh.uniforms.uCloud = CLOUD;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP;\n${GLSL_NOISE}\n${GLSL_CLOUD}`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float lf = vnoise(vWP * 1.7) * 0.6 + vnoise(vWP * 4.3) * 0.4;
          float big = vnoise(vWP * 0.12);
          diffuseColor.rgb *= 0.62 + 0.62 * lf;
          diffuseColor.rgb *= mix(vec3(0.92, 1.0, 0.86), vec3(1.08, 1.02, 0.9), big) * cloudShade(vWP.xz);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          vec3 pn = vec3(vnoise(vWP*2.1)-0.5, vnoise(vWP*2.1+7.1)-0.5, vnoise(vWP*2.1+3.3)-0.5);
          normal = normalize(normal + (viewMatrix * vec4(pn, 0.0)).xyz * 1.4);`);
    };
    return mat;
  }

  // ---- geometry helpers ----------------------------------------------------------------------
  // merge non-indexed geometries that carry position, normal and optional color / uv
  function merge(geos0) {
    const geos = geos0.map(g => g.index ? g.toNonIndexed() : g);
    let n = 0; for (const g of geos) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    let o = 0;
    for (const g of geos) {
      const c = g.attributes.position.count;
      pos.set(g.attributes.position.array, o * 3);
      if (!g.attributes.normal) g.computeVertexNormals();
      nor.set(g.attributes.normal.array, o * 3);
      if (g.attributes.color) col.set(g.attributes.color.array, o * 3); else col.fill(1, o * 3, (o + c) * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
      o += c;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.computeBoundingSphere(); out.computeBoundingBox();
    return out;
  }
  function paint(g, r, gg, b, jitter = 0, rnd = Math.random) {
    g = g.index ? g.toNonIndexed() : g;
    const c = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < c.length; i += 3) { const j = 1 + (rnd() - 0.5) * jitter; c[i] = r * j; c[i + 1] = gg * j; c[i + 2] = b * j; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  }
  function lumpy(g, amt, seed) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + amt * (Math.sin(x * 3.1 + seed) * Math.sin(y * 2.7 + seed * 1.3) * Math.sin(z * 3.7 + seed * 0.7));
      p.setXYZ(i, x * k, y * k, z * k);
    }
    g.computeVertexNormals(); return g;
  }
  // deterministic scenery randomness (not gameplay)
  let vs = 12345; const vr = () => { vs = (vs * 1664525 + 1013904223) >>> 0; return vs / 4294967296; };

  // ---- build ------------------------------------------------------------------------------
  const CH = 8; // chunks per side for culling
  const chunkOf = (x, z) => {
    const cx = Math.min(CH - 1, Math.max(0, ((x + SX / 2) / SX * CH) | 0));
    const cz = Math.min(CH - 1, Math.max(0, ((z + SY / 2) / SY * CH) | 0));
    return cz * CH + cx;
  };

  function buildTerrain(scene) {
    const geo = new THREE.PlaneGeometry(SX, SY, G - 1, G - 1);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, groundMaterial());
    mesh.receiveShadow = true; mesh.name = 'terrain';
    scene.add(mesh);
    // a wide apron beyond the map edge so the horizon never shows a cliff
    const ap = new THREE.Mesh(new THREE.RingGeometry(Math.max(SX, SY) * 0.7, 30000, 64, 1),
      new THREE.MeshStandardMaterial({ color: 0x55653a, roughness: 1 }));
    ap.rotation.x = -Math.PI / 2; ap.position.y = 40; scene.add(ap);
    const ap2 = new THREE.Mesh(new THREE.PlaneGeometry(SX + 4000, SY + 4000), ap.material);
    ap2.rotation.x = -Math.PI / 2; ap2.position.y = 0; scene.add(ap2);
    return mesh;
  }

  function buildRiver(scene) {
    const R = M.river, w = M.riverW / 2 + 3;
    const pos = [], uv = [], idx = [];
    let acc = 0;
    for (let i = 0; i < R.length; i++) {
      const a = R[Math.max(0, i - 1)], b = R[Math.min(R.length - 1, i + 1)];
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), nx = -Math.sin(ang), nz = Math.cos(ang);
      if (i) acc += Math.hypot(R[i][0] - R[i - 1][0], R[i][1] - R[i - 1][1]);
      const y = R[i][2] + 0.6;
      pos.push(R[i][0] + nx * w, y, R[i][1] + nz * w, R[i][0] - nx * w, y, R[i][1] - nz * w);
      uv.push(0, acc / 20, 1, acc / 20);
      if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0x2c3a2c, roughness: 0.06, metalness: 0.3, transparent: true, opacity: 0.92 });
    mat.userData.time = { value: 0 };
    mat.onBeforeCompile = sh => {
      sh.uniforms.uTime = mat.userData.time;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP2;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP2 = (modelMatrix * vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP2;\nuniform float uTime;\n${GLSL_NOISE}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          vec3 q = vec3(vWP2.xz * 0.35, uTime * 0.4);
          vec3 q2 = vec3(vWP2.xz * 1.3, uTime * 0.9);
          float n1 = vnoise(q) + 0.5 * vnoise(q2);
          float n2 = vnoise(q + 5.2) + 0.5 * vnoise(q2 + 3.1);
          normal = normalize(normal + (viewMatrix * vec4((n1 - 0.75) * 0.35, 0.0, (n2 - 0.75) * 0.35, 0.0)).xyz);`);
    };
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m);
    return mat;
  }

  function buildHedges(scene) {
    // each hedge piece: an earth bank with a lumpy bush ridge on top, 8.6 m long, merged per chunk;
    // a coarse version with half the faces stands in for chunks away from the view
    const per = Array.from({ length: CH * CH }, () => []);
    for (let i = 0; i < HG.length; i += 3) per[chunkOf(HG[i], HG[i + 1])].push(i);
    const mat = foliageMaterial();
    // profile across the hedge (x across, y up), bank then bush
    const profHi = [[-2.0, -0.6, 0], [-1.7, 0.6, 0], [-2.1, 1.3, 1], [-1.9, 3.0, 1], [-1.1, 4.4, 1], [0.2, 4.9, 1], [1.3, 4.3, 1], [2.0, 2.9, 1], [2.1, 1.2, 1], [1.7, 0.6, 0], [2.0, -0.6, 0]];
    const profLo = [[-2.0, -0.6, 0], [-2.0, 1.6, 1], [-0.9, 4.4, 1], [1.1, 4.3, 1], [2.0, 1.6, 1], [2.0, -0.6, 0]];
    const bankC = [0.2, 0.19, 0.12], bushC = [0.085, 0.13, 0.045];
    for (let c = 0; c < per.length; c++) {
      const list = per[c]; if (!list.length) continue;
      const pieces = list.map(i => ({ i, k1: 0.75 + vr() * 0.55, k2: 0.75 + vr() * 0.55, wide: 0.85 + vr() * 0.35, tint: 0.8 + vr() * 0.4, olive: vr() }));
      const make = prof => {
        const P = [], C = [], starts = [];
        for (const pc of pieces) {
          starts.push(P.length / 3);
          const i = pc.i, x = HG[i], z = HG[i + 1], a = HG[i + 2], ca = Math.cos(a), sa = Math.sin(a);
          const nx = -sa, nz = ca, L = 4.3;
          const ring = (t, k) => prof.map(([px, py, bush]) => {
            const yy = py < 0 ? py : (bush ? 1.0 + (py - 1.0) * k : py);
            const wx = x + ca * t + nx * px * pc.wide, wz = z + sa * t + nz * px * pc.wide;
            return [wx, height(wx, wz) + yy, wz, bush];
          });
          const r0 = ring(-L, pc.k1), r1 = ring(L, pc.k2);
          for (let j = 0; j < prof.length - 1; j++) {
            for (const v of [r0[j], r1[j], r1[j + 1], r0[j], r1[j + 1], r0[j + 1]]) {
              P.push(v[0], v[1], v[2]);
              const b = v[3] ? bushC : bankC;
              C.push(b[0] * pc.tint * (1 + pc.olive * 0.25), b[1] * pc.tint, b[2] * pc.tint * (1 - pc.olive * 0.2));
            }
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
        g.computeVertexNormals(); g.computeBoundingSphere();
        const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; scene.add(m);
        const per = (prof.length - 1) * 6;
        pieces.forEach((pc, k) => { (hedgeRefs[pc.i / 3] = hedgeRefs[pc.i / 3] || []).push({ geo: g, start: starts[k], count: per }); });
        return m;
      };
      const hi = make(profHi), lo = make(profLo); lo.visible = false;
      hedgeChunks.push({ mesh: hi, lo, center: hi.geometry.boundingSphere.center, radius: hi.geometry.boundingSphere.radius });
    }
  }
  const hedgeChunks = [];
  const hedgeRefs = [], hedgeCut = new Uint8Array(HG.length / 3);
  // hedge pieces by 40 m cell, to find the ones near a shell burst quickly
  const HCELL = 40, hedgeGrid = new Map();
  for (let i = 0; i < HG.length; i += 3) { const k = Math.floor(HG[i] / HCELL) + ',' + Math.floor(HG[i + 1] / HCELL); (hedgeGrid.get(k) || hedgeGrid.set(k, []).get(k)).push(i / 3); }
  // tear a gap: the piece sinks into the ground and stops hiding or covering anyone
  function cutHedges(x, z, r) {
    let n = 0;
    const touched = new Set();
    for (let gx = Math.floor((x - r - 5) / HCELL); gx <= Math.floor((x + r + 5) / HCELL); gx++)
      for (let gz = Math.floor((z - r - 5) / HCELL); gz <= Math.floor((z + r + 5) / HCELL); gz++)
        for (const j of hedgeGrid.get(gx + ',' + gz) || []) {
          if (hedgeCut[j]) continue;
          const hx = HG[j * 3], hz = HG[j * 3 + 1], a = HG[j * 3 + 2];
          if (Math.hypot(hx - x, hz - z) > r + 3) continue;
          hedgeCut[j] = 1; n++;
          for (const rf of hedgeRefs[j] || []) {
            const p = rf.geo.attributes.position;
            for (let v = rf.start; v < rf.start + rf.count; v++) p.setY(v, p.getY(v) - 6);
            touched.add(rf.geo);
          }
          const ca = Math.cos(a), sa = Math.sin(a);
          for (let t = -4; t <= 4; t += 2) { const k = cellOf(hx + ca * t, hz + sa * t); if (k >= 0 && occ[k] === 1) occ[k] = 0; }
        }
    for (const g of touched) g.attributes.position.needsUpdate = true;
    if (n) { near.bx = 1e9; scar(x, z, r * 0.8, 0.35); }
    return n;
  }

  function treeGeometry(hi) {
    // canopy: overlapping lumpy blobs; trunk: a tapered cylinder. The far version has fewer,
    // coarser blobs: from more than a few hundred metres the eye cannot tell them apart
    const parts = [];
    const blobs = hi ? [[0, 7.2, 0, 3.6], [1.9, 6.1, 0.8, 2.7], [-1.6, 6.4, -1.0, 2.9], [0.4, 8.9, -0.4, 2.4]]
                     : [[0, 7.4, 0, 4.0], [1.6, 6.2, 0.7, 3.0], [-1.4, 6.5, -0.9, 3.1]];
    blobs.forEach(([x, y, z, r], i) => {
      const g = lumpy(new THREE.IcosahedronGeometry(r, hi ? 1 : 0), 0.22, i * 2.3);
      // radial normals: a canopy reads as a soft mass of leaves, not as facets
      const P = g.attributes.position, Nn = g.attributes.normal;
      for (let k = 0; k < P.count; k++) { const nx = P.getX(k), ny = P.getY(k) + r * 0.25, nz = P.getZ(k), l = Math.hypot(nx, ny, nz) || 1; Nn.setXYZ(k, nx / l, ny / l, nz / l); }
      g.translate(x, y, z); parts.push(paint(g, 0.12, 0.18, 0.065, 0.35, vr));
    });
    const t = new THREE.CylinderGeometry(0.22, 0.42, 5.4, hi ? 6 : 3, 1, true); t.translate(0, 2.7, 0);
    parts.push(paint(t, 0.24, 0.2, 0.16, 0.1, vr));
    return merge(parts);
  }

  const lodChunks = [];   // { cx, cz, hi, lo, hedge }
  function buildTrees(scene) {
    const geo = treeGeometry(true), geoLo = treeGeometry(false);
    const mat = foliageMaterial();
    const per = Array.from({ length: CH * CH }, () => []);
    for (let i = 0; i < TR.length; i += 4) if (TR[i + 3] !== 4) per[chunkOf(TR[i], TR[i + 1])].push(i);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    const col = new THREE.Color();
    // kinds: 0 hedgerow oak, 1 apple (orchard), 2 poplar, 3 wood
    const tints = [[1, 1, 1], [1.12, 1.18, 0.9], [0.95, 1.08, 0.95], [0.82, 0.92, 0.82]];
    for (const list of per) {
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((i, k) => {
        const x = TR[i], z = TR[i + 1], sc = TR[i + 2], kind = TR[i + 3];
        let sx = sc, sy = sc, sz = sc;
        if (kind === 1) { sx *= 0.55; sz *= 0.55; sy *= 0.42; }
        if (kind === 2) { sx *= 0.42; sz *= 0.42; sy *= 1.55; }
        if (kind === 3) { sy *= 1.12 + vr() * 0.3; }
        e.set((vr() - 0.5) * 0.08, vr() * 6.28, (vr() - 0.5) * 0.08);
        q.setFromEuler(e); s.set(sx, sy, sz); p.set(x, height(x, z) - 0.3, z);
        m4.compose(p, q, s); im.setMatrixAt(k, m4);
        const t = tints[kind], j = 0.85 + vr() * 0.3;
        col.setRGB(t[0] * j, t[1] * j, t[2] * j); im.setColorAt(k, col);
      });
      im.castShadow = true; im.receiveShadow = true;
      im.computeBoundingSphere();
      scene.add(im);
      const lo = new THREE.InstancedMesh(geoLo, mat, list.length);
      lo.instanceMatrix = im.instanceMatrix; lo.instanceColor = im.instanceColor;
      lo.castShadow = true; lo.receiveShadow = true; lo.computeBoundingSphere(); lo.visible = false;
      scene.add(lo);
      const c = im.boundingSphere.center;
      lodChunks.push({ cx: c.x, cz: c.z, r: im.boundingSphere.radius, hi: im, lo });
    }
  }
  // level of detail: full trees only around the point the camera looks at; shadows only nearby
  function updateLOD(tx, tz, dist) {
    for (const ch of lodChunks) {
      const d = Math.max(0, Math.hypot(ch.cx - tx, ch.cz - tz) - ch.r * 0.7);
      const near = dist < 900 && d < 380;
      ch.hi.visible = near; ch.lo.visible = !near;
      ch.lo.castShadow = d < Math.max(400, dist * 0.8);
    }
    for (const h of hedgeChunks) {
      const d = Math.max(0, Math.hypot(h.center.x - tx, h.center.z - tz) - h.radius * 0.7);
      const near = d < Math.max(450, dist * 0.6);
      h.mesh.visible = near; h.lo.visible = !near;
      h.mesh.castShadow = near; h.lo.castShadow = d < Math.max(400, dist * 0.8);
    }
  }

  // ---- buildings: Norman granite and limestone farms, slate roofs; Saint-Lô in ruins --------
  function canvasTex(w, h, draw, rep = true) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8; return t;
  }
  function stoneTex() {
    return canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#8d8676'; g.fillRect(0, 0, w, h);
      let y = 0;
      while (y < h) {
        const rh = 10 + vr() * 10; let x = -vr() * 30;
        while (x < w) {
          const rw = 14 + vr() * 26, l = 100 + vr() * 55, tone = vr();
          g.fillStyle = `rgb(${l * (1 + tone * 0.08) | 0},${l * 0.96 | 0},${l * (0.84 + tone * 0.06) | 0})`;
          g.fillRect(x + 1.5, y + 1.5, rw - 3, rh - 3);
          x += rw;
        }
        y += rh;
      }
      // windows and a door, repeating every 4 m along the wall (the texture is 4 m wide)
      g.fillStyle = '#26231f'; g.fillRect(96, 60, 46, 62); g.fillStyle = '#d8d2c2'; g.fillRect(92, 56, 54, 5); g.fillRect(92, 120, 54, 6);
      g.fillStyle = '#3c3a33'; g.fillRect(100, 66, 17, 23); g.fillRect(121, 66, 17, 23); g.fillRect(100, 93, 17, 24); g.fillRect(121, 93, 17, 24);
      g.fillStyle = '#4b5a49'; g.fillRect(82, 58, 12, 64); g.fillRect(144, 58, 12, 64);
      for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(30,30,20,${vr() * 0.12})`; g.fillRect(vr() * w, vr() * h, 2, 2); }
    });
  }
  function slateTex() {
    return canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#3d4247'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 8) for (let x = (y / 8 % 2) * 6; x < w; x += 12) {
        const l = 52 + vr() * 26; g.fillStyle = `rgb(${l | 0},${(l + 4) | 0},${(l + 9) | 0})`; g.fillRect(x, y, 11, 7);
      }
      for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(90,110,60,${vr() * 0.25})`; g.fillRect(vr() * w, vr() * h, 4 + vr() * 8, 3); }
    });
  }
  function charTex() {
    return canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#4a443c'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1400; i++) { const l = 30 + vr() * 90; g.fillStyle = `rgb(${l | 0},${(l * 0.95) | 0},${(l * 0.88) | 0})`; g.fillRect(vr() * w, vr() * h, 2 + vr() * 5, 2 + vr() * 4); }
    });
  }
  function boxUV(w, h, d) {
    // a box whose UVs are in metres / 4 so the wall texture keeps its scale
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)) > 0.5 ? 'z' : 'x';
      const u = (ax === 'x' ? p.getX(i) : p.getZ(i)) / 4, v = p.getY(i) / 4 + 0.5;
      uv.setXY(i, u, v);
    }
    return g;
  }
  function gable(w, d, rh) {
    // a pitched roof as a prism, ridge along x, with overhang
    const ow = w / 2 + 0.4, od = d / 2 + 0.5;
    const v = [[-ow, 0, -od], [ow, 0, -od], [ow, rh, 0], [-ow, rh, 0], [-ow, 0, od], [ow, 0, od]];
    const tri = (a, b, c) => [v[a], v[b], v[c]];
    const faces = [...tri(0, 3, 1), ...tri(1, 3, 2), ...tri(4, 5, 3), ...tri(5, 2, 3), ...tri(0, 4, 3), ...tri(1, 2, 5)];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(faces.flat(), 3));
    const uv = []; for (const f of faces) uv.push(f[0] / 3, (f[1] + Math.abs(f[2])) / 3);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals(); return g;
  }
  // Each house is put together from parts: storeys, a pitched or steep roof, chimneys at the
  // gable ends, dormers in town, an L-shaped wing or a lean-to on farms. Walls are Norman rubble
  // stone, dressed blocks, render or half-timbering; roofs slate, tile or thatch. Every part is
  // tagged with its building so a house can collapse under shellfire.
  const BLD = [];            // per building: { x, z, r, hp, type, ranges: [{ geo, start, count }] }
  let rubbleIM = null, rubbleN = 0;
  function winOverlay(timber) {
    // one 4 m x 3 m bay: a window with shutters; on half-timbered walls also the dark frame
    return canvasTex(256, 192, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      if (timber) {
        g.fillStyle = 'rgba(52,38,26,0.95)';
        g.fillRect(0, 0, 10, h); g.fillRect(0, h - 12, w, 12); g.fillRect(0, 0, w, 9); g.fillRect(w / 2 - 5, 0, 10, h);
        g.save(); g.translate(w / 4, h / 2); g.rotate(0.55); g.fillRect(-4, -h * 0.7, 8, h * 1.4); g.restore();
        g.save(); g.translate(w * 0.78, h / 2); g.rotate(-0.55); g.fillRect(-4, -h * 0.7, 8, h * 1.4); g.restore();
      }
      const wx = 82, wy = 52, ww = 46, wh = 64;
      g.fillStyle = 'rgba(160,154,140,0.7)'; g.fillRect(wx - 4, wy - 4, ww + 8, wh + 10);            // stone surround
      g.fillStyle = 'rgba(58,62,62,0.92)'; g.fillRect(wx, wy, ww, wh);
      g.fillStyle = 'rgba(92,102,104,0.9)'; g.fillRect(wx + 4, wy + 4, ww / 2 - 6, wh / 2 - 6); g.fillRect(wx + ww / 2 + 2, wy + 4, ww / 2 - 6, wh / 2 - 6);
      g.fillRect(wx + 4, wy + wh / 2 + 2, ww / 2 - 6, wh / 2 - 6); g.fillRect(wx + ww / 2 + 2, wy + wh / 2 + 2, ww / 2 - 6, wh / 2 - 6);
      g.fillStyle = 'rgba(84,98,84,0.85)'; g.fillRect(wx - 20, wy - 2, 14, wh + 4); g.fillRect(wx + ww + 6, wy - 2, 14, wh + 4);  // shutters
    }, true);
  }
  function wallMaterial(map, overlay, tint = 0xffffff) {
    const m = new THREE.MeshStandardMaterial({ map, color: tint, roughness: 0.93 });
    const k = overlay && overlay.image && overlay.image.width === 512 ? '0.5' : '1.0';
    if (overlay) m.onBeforeCompile = sh => {
      sh.uniforms.winMap = { value: overlay };
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D winMap;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec4 wn = texture2D(winMap, vMapUv * ${k}); diffuseColor.rgb = mix(diffuseColor.rgb, wn.rgb, wn.a);`);
    };
    return m;
  }
  function wallBox(w, h, d) {
    // UVs: 4 m across, 3 m up (one window bay per storey)
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const sideX = Math.abs(n.getX(i)) > 0.5;
      uv.setXY(i, (sideX ? p.getZ(i) : p.getX(i)) / 4 + 0.5, (p.getY(i) + h / 2) / 3);
    }
    return g;
  }
  function buildBuildings(scene) {
    const T = window.BTEX;
    const ptex = src => { const t = tex(src, true); t.anisotropy = 8; return t; };
    const B = { stone: [], block: [], plaster: [], timber: [], slate: [], tile: [], thatch: [], ruin: [], rubble: [], bare: [], beam: [] };
    const owner = new Map();
    const push = (bucket, g, bi) => { B[bucket].push(g); owner.set(g, bi); };
    const m4 = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    const place = (g, x, y, z, rot) => { e.set(0, -rot, 0); q.setFromEuler(e); m4.compose(new THREE.Vector3(x, y, z), q, one); g.applyMatrix4(m4); return g; };
    const stlo = M.nodes.find(n => n.id === 'stlo').pos;
    const pick = (opts) => { let r = vr(), acc = 0; for (const [k, p] of opts) { acc += p; if (r < acc) return k; } return opts[0][0]; };
    M.buildings.forEach((b, bi) => {
      const [x, z, rot, w, d, hgt, type] = b;
      const ca = Math.cos(rot), sa = Math.sin(rot);
      let y = Infinity;
      for (const [u, v] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) y = Math.min(y, height(x + u * ca - v * sa, z + u * sa + v * ca));
      const town = Math.hypot(x - stlo[0], z - stlo[1]) < 480;
      BLD.push({ x, z, rot, w, d, y, type, r: Math.max(w, d) / 2, hp: type === 2 ? 5 : 2.5, ranges: [] });
      const P = (bucket, g) => push(bucket, place(g, x, y, z, rot), bi);
      if (type === 0 || type === 1) {
        const barn = type === 1;
        const storeys = barn ? 1 : town ? 2 + (vr() < 0.4 ? 1 : 0) : (vr() < 0.45 ? 2 : 1);
        const wallH = barn ? 4.2 : storeys * 3 + 0.4;
        const wallKind = barn ? pick([['stone', 0.75], ['block', 0.25]]) : town ? pick([['plaster', 0.45], ['block', 0.4], ['timber', 0.15]]) : pick([['stone', 0.62], ['block', 0.2], ['timber', 0.1], ['plaster', 0.08]]);
        const roofKind = town ? pick([['slate', 0.85], ['tile', 0.15]]) : barn ? pick([['thatch', 0.35], ['tile', 0.3], ['slate', 0.35]]) : pick([['slate', 0.55], ['thatch', 0.25], ['tile', 0.2]]);
        const pitch = roofKind === 'thatch' ? 0.85 : barn ? 0.62 : 0.5 + vr() * 0.2;
        const wg = wallBox(w, wallH + 1.5, d); wg.translate(0, (wallH + 1.5) / 2 - 1.5, 0); P(barn ? 'bare' : wallKind, wg);
        const rg = gable(w, d, d * pitch); rg.translate(0, wallH, 0); P(roofKind, rg);
        // chimneys at one or both gable ends
        if (!barn) for (const sx of vr() < 0.5 ? [-1, 1] : [vr() < 0.5 ? -1 : 1]) {
          const ch = wallBox(0.9, 2.4, 1.0); ch.translate(sx * (w / 2 - 0.5), wallH + d * pitch * 0.55, 0); P('block', ch);
        }
        // dormers on town roofs
        if (town && !barn) for (let i = 0, n = Math.floor(w / 5); i < n; i++) {
          const dx = -w / 2 + (i + 0.5) * w / n, dm = wallBox(1.4, 1.5, 1.4); dm.translate(dx, wallH + 0.9, d / 2 - 1.0); P('plaster', dm);
          const dr = gable(1.4, 1.6, 0.8); dr.rotateY(Math.PI / 2); dr.translate(dx, wallH + 1.65, d / 2 - 1.0); P('slate', dr);
        }
        // an L-shaped wing or a lean-to on farms
        if (!town && vr() < 0.35) {
          const lw = d * 0.9, ll = w * (0.4 + vr() * 0.3), side = vr() < 0.5 ? -1 : 1;
          const wing = wallBox(lw, wallH * 0.8 + 1.5, ll); wing.translate(side * (w / 2 - lw / 2), (wallH * 0.8 + 1.5) / 2 - 1.5, d / 2 + ll / 2 - 0.3); P(barn ? 'bare' : wallKind, wing);
          const wr = gable(ll, lw, lw * pitch); wr.rotateY(Math.PI / 2); wr.translate(side * (w / 2 - lw / 2), wallH * 0.8, d / 2 + ll / 2 - 0.3); P(roofKind, wr);
        } else if (!town && vr() < 0.4) {
          const lt = wallBox(w * 0.6, 2.6, 2.6); lt.translate((vr() - 0.5) * w * 0.3, 0.55, -d / 2 - 1.3); P('bare', lt);
          const lr = gable(w * 0.6, 2.6, 0.9); lr.translate((vr() - 0.5) * w * 0.3, 1.9, -d / 2 - 1.3); P('tile', lr);
        }
      } else if (type === 2) {
        const nave = wallBox(w, hgt + 1.5, d); nave.translate(0, (hgt + 1.5) / 2 - 1.5, 0); P('block', nave);
        const r = gable(w, d, d * 0.55); r.translate(0, hgt, 0); P('slate', r);
        const th = hgt * 2.1, tw = wallBox(d * 0.7, th, d * 0.7); tw.translate(-w / 2 - d * 0.2, th / 2 - 1.5, 0); P('block', tw);
        const sp = new THREE.ConeGeometry(d * 0.5, hgt * 1.3, 4); sp.rotateY(Math.PI / 4); sp.translate(-w / 2 - d * 0.2, th - 1.5 + hgt * 0.65, 0);
        if (!town || vr() < 0.4) P('slate', sp.toNonIndexed());
      } else if (type === 3) {
        // ruin: wall stumps with broken tops, a surviving gable or chimney stack, charred beams
        const segs = Math.max(2, Math.round(w / 3));
        for (const side of [-1, 1]) for (let i = 0; i < segs; i++) {
          const sh = hgt * 0.8 * (0.15 + vr() * 0.95); if (sh < 0.6) continue;
          const g = wallBox(w / segs + 0.05, sh + 1.5, 0.6); g.translate(-w / 2 + (i + 0.5) * w / segs, sh / 2 - 0.75, side * d / 2); P('ruin', g);
        }
        for (const side of [-1, 1]) {
          const sh = hgt * 0.8 * (0.3 + vr() * 0.9);
          const g = wallBox(0.6, sh + 1.5, d); g.translate(side * w / 2, sh / 2 - 0.75, 0); P('ruin', g);
          if (vr() < 0.35) { const gg = gable(0.6, d, d * 0.5); gg.rotateY(Math.PI / 2); gg.translate(side * w / 2, sh + 0.7, 0); P('ruin', gg); }
        }
        if (vr() < 0.4) { const st = wallBox(1.0, hgt * 1.3, 1.0); st.translate(w * 0.3, hgt * 0.65 - 1, 0); P('ruin', st); }
        for (let i = 0; i < 3; i++) { const bm = new THREE.BoxGeometry(w * 0.7, 0.25, 0.25).toNonIndexed(); bm.rotateZ((vr() - 0.5) * 0.9); bm.rotateY((vr() - 0.5) * 0.6); bm.translate((vr() - 0.5) * w * 0.4, 1 + vr() * 2, (vr() - 0.5) * d * 0.5); P('beam', bm); }
        const rb = lumpy(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0.35, x);
        rb.scale(w * 0.5, 1.0 + vr() * 1.2, d * 0.5); P('rubble', rb);
      } else {
        const rb = lumpy(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0.4, z);
        rb.scale(w * 0.6, 1.6 + vr() * 1.4, d * 0.65); P('rubble', rb);
      }
    });
    const winO = winOverlay(false), timO = winOverlay(true);
    const MAT = {
      stone: wallMaterial(ptex(T.stone), winO), block: wallMaterial(ptex(T.block), winO, 0xb3ab9c), plaster: wallMaterial(ptex(T.plaster), winO, 0xb9b09c),
      timber: wallMaterial(ptex(T.plaster), timO, 0xc2b8a2), bare: wallMaterial(ptex(T.stone), null),
      slate: new THREE.MeshStandardMaterial({ map: ptex(T.slate), color: 0x6c737a, roughness: 0.72, metalness: 0.05 }),
      tile: new THREE.MeshStandardMaterial({ map: ptex(T.tile), color: 0xa89a8c, roughness: 0.85 }),
      thatch: new THREE.MeshStandardMaterial({ map: ptex(T.thatch), roughness: 1, color: 0x9c8c6c }),
      ruin: wallMaterial(ptex(window.TEX.ruinwall_d), ruinOverlay(), 0x9a948a), rubble: new THREE.MeshStandardMaterial({ map: ptex(window.TEX.rubble_d), color: 0xa49c90, roughness: 1 }), beam: new THREE.MeshStandardMaterial({ color: 0x2b221b, roughness: 0.95 }),
    };
    for (const k of Object.keys(B)) {
      const list = B[k].map(g => g.index ? g.toNonIndexed() : g); if (!list.length) continue;
      const geo = merge(list);
      let off = 0;
      list.forEach((g, i) => { const c = g.attributes.position.count, bi = owner.get(B[k][i]); if (bi !== undefined && bi >= 0) BLD[bi].ranges.push({ geo, start: off, count: c }); off += c; });
      const m = new THREE.Mesh(geo, MAT[k]); m.castShadow = true; m.receiveShadow = true; scene.add(m);
    }
    initDebris(scene, MAT, ptex);
    BLD.forEach(b => { if (b.type === 3 || b.type === 4) spill(b, b.type === 4 ? 26 : 18); });
    // rubble piles for houses brought down during the battle
    rubbleIM = new THREE.InstancedMesh(lumpy(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0.35, 3.3), MAT.rubble, 300);
    rubbleIM.count = 0; rubbleIM.castShadow = rubbleIM.receiveShadow = true; rubbleIM.frustumCulled = false; scene.add(rubbleIM);
    // stone bridges over the Vire
    for (const [x, z, a, lvl] of M.bridges) {
      const g = [];
      const deck = boxUV(M.riverW + 26, 1.4, 8); deck.translate(0, lvl + 4.2, 0); g.push(deck);
      for (const s2 of [-1, 1]) { const p = boxUV(M.riverW + 26, 1.1, 0.5); p.translate(0, lvl + 5.4, s2 * 3.8); g.push(p); }
      for (const s2 of [-1, 1]) { const pier = boxUV(3, 6, 8.4); pier.translate(s2 * 7, lvl + 1, 0); g.push(pier); }
      const m = new THREE.Mesh(merge(g.map(q2 => place(q2, x, 0, z, -a))), MAT.bare);
      m.castShadow = m.receiveShadow = true; scene.add(m);
    }
  }
  // ---- debris: masonry blocks, broken beams and slates strewn around every ruin -------------
  const DEB = { chunks: null, beams: null, nc: 0, nb: 0 };
  function initDebris(scene, MAT, ptex) {
    const cg = new THREE.IcosahedronGeometry(0.5, 0); cg.scale(1.2, 0.55, 0.9);
    const cm = new THREE.MeshStandardMaterial({ map: ptex(window.TEX.ruinwall_d), roughness: 0.95 });
    DEB.chunks = new THREE.InstancedMesh(cg, cm, 22000); DEB.chunks.count = 0;
    DEB.beams = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.2, 0.22), MAT.beam, 4000); DEB.beams.count = 0;
    for (const m of [DEB.chunks, DEB.beams]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
  }
  const dm4 = new THREE.Matrix4(), dq = new THREE.Quaternion(), de = new THREE.Euler(), dv = new THREE.Vector3(), ds = new THREE.Vector3(), dc = new THREE.Color();
  function spill(b, n) {
    const ca = Math.cos(b.rot), sa = Math.sin(b.rot);
    for (let i = 0; i < n && DEB.nc < 22000; i++) {
      // most of it inside the walls, the rest thrown out toward the street
      const out = vr() < 0.35, u = (vr() - 0.5) * b.w * (out ? 1.6 : 0.9), v = (vr() - 0.5) * b.d * (out ? 1.9 : 0.9);
      const x = b.x + u * ca - v * sa, z = b.z + u * sa + v * ca;
      const r = Math.hypot(u / (b.w * 0.5 + 0.1), v / (b.d * 0.5 + 0.1));
      const y = height(x, z) + Math.max(0, 1.4 * (1 - r)) * (b.type === 4 ? 1.3 : 0.8) + 0.1;
      const k = 0.4 + Math.pow(vr(), 2) * 1.5;
      de.set(vr() * 6.3, vr() * 6.3, vr() * 6.3); dq.setFromEuler(de); dv.set(x, y, z); ds.set(k, k * (0.6 + vr() * 0.7), k);
      dm4.compose(dv, dq, ds); DEB.chunks.setMatrixAt(DEB.nc, dm4);
      const t = 0.55 + vr() * 0.5, burnt = vr() < 0.25 ? 0.45 : 1;
      dc.setRGB(t * burnt, t * 0.96 * burnt, t * 0.9 * burnt); DEB.chunks.setColorAt(DEB.nc, dc); DEB.nc++;
    }
    for (let i = 0; i < n / 6 && DEB.nb < 4000; i++) {
      const u = (vr() - 0.5) * b.w, v = (vr() - 0.5) * b.d, x = b.x + u * ca - v * sa, z = b.z + u * sa + v * ca;
      de.set((vr() - 0.5) * 0.8, vr() * 6.3, (vr() - 0.5) * 1.1); dq.setFromEuler(de); dv.set(x, height(x, z) + 0.6 + vr() * 1.2, z); ds.set(2 + vr() * 4, 1, 1);
      dm4.compose(dv, dq, ds); DEB.beams.setMatrixAt(DEB.nb++, dm4);
    }
    DEB.chunks.count = DEB.nc; DEB.beams.count = DEB.nb;
    DEB.chunks.instanceMatrix.needsUpdate = true; if (DEB.chunks.instanceColor) DEB.chunks.instanceColor.needsUpdate = true; DEB.beams.instanceMatrix.needsUpdate = true;
  }
  function ruinOverlay() {
    // gutted houses: empty, blackened window holes with soot above, some blown out into ragged
    // gaps, some bricked; four bays per tile so the pattern does not repeat every window
    return canvasTex(512, 384, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const bays = [[0, 0, 'hole'], [256, 0, 'blown'], [0, 192, 'none'], [256, 192, 'hole']];
      for (const [ox, oy, kind] of bays) {
        if (kind === 'none') continue;
        const grd = g.createLinearGradient(0, oy + 50, 0, oy - 10); grd.addColorStop(0, 'rgba(18,16,14,0.6)'); grd.addColorStop(1, 'rgba(18,16,14,0)');
        g.fillStyle = grd; g.fillRect(ox + 76, oy, 60, 56);
        g.fillStyle = 'rgba(12,11,10,1)';
        if (kind === 'hole') g.fillRect(ox + 82, oy + 52, 46, 64);
        else { g.beginPath(); g.moveTo(ox + 70, oy + 130); for (let i = 0; i <= 10; i++) g.lineTo(ox + 66 + i * 9 + (i % 2) * 6, oy + 40 + (i % 3) * 14); g.lineTo(ox + 160, oy + 135); g.closePath(); g.fill(); }
      }
    }, true);
  }
  // ---- craters: decals lying on the ground, the old ones from the map and new ones from shells ---
  const CR = { im: null, n: 0 };
  function craterTex() {
    return canvasTex(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const c = w / 2;
      const rim = g.createRadialGradient(c, c, 0, c, c, c);
      rim.addColorStop(0, 'rgba(38,32,24,0.95)'); rim.addColorStop(0.35, 'rgba(58,48,36,0.95)'); rim.addColorStop(0.62, 'rgba(104,88,66,0.9)');
      rim.addColorStop(0.8, 'rgba(92,80,60,0.55)'); rim.addColorStop(1, 'rgba(80,70,52,0)');
      g.fillStyle = rim; g.fillRect(0, 0, w, h);
      // break the ring: the blast throws more earth one way than the other
      g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 7; i++) { const a = vr() * 6.28, r = c * (0.75 + vr() * 0.3); g.beginPath(); g.arc(c + Math.cos(a) * r, c + Math.sin(a) * r, c * (0.12 + vr() * 0.18), 0, 7); g.fillStyle = 'rgba(0,0,0,0.6)'; g.fill(); }
      g.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 160; i++) {   // thrown-out clods on the rim
        const a = vr() * 6.28, r = c * (0.5 + vr() * 0.45), s2 = 1 + vr() * 3;
        g.fillStyle = vr() < 0.5 ? 'rgba(60,50,38,0.9)' : 'rgba(128,112,86,0.8)';
        g.fillRect(c + Math.cos(a) * r, c + Math.sin(a) * r, s2, s2);
      }
    }, false);
  }
  const up = new THREE.Vector3(0, 1, 0), cn = new THREE.Vector3(), cq2 = new THREE.Quaternion();
  function crater(x, z, r) {
    if (!CR.im || CR.n >= CR.im.instanceMatrix.count) return;
    const e2 = 2;
    cn.set(height(x - e2, z) - height(x + e2, z), 2 * e2, height(x, z - e2) - height(x, z + e2)).normalize();
    dq.setFromUnitVectors(up, cn); cq2.setFromAxisAngle(up, vr() * 6.28); dq.multiply(cq2);
    dv.set(x, height(x, z) + 0.12, z); ds.set(r * 2.4, 1, r * 2.4 * (0.85 + vr() * 0.3));
    dm4.compose(dv, dq, ds); CR.im.setMatrixAt(CR.n, dm4); CR.im.setColorAt(CR.n, dc.setRGB(1, 1, 1)); CR.n++; CR.im.count = CR.n; CR.im.instanceMatrix.needsUpdate = true; if (CR.im.instanceColor) CR.im.instanceColor.needsUpdate = true;
  }
  function buildCraters(scene) {
    const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ map: craterTex(), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    CR.im = new THREE.InstancedMesh(g, mat, 3200); CR.im.count = 0; CR.im.receiveShadow = true; CR.im.frustumCulled = false; CR.im.renderOrder = 1;
    scene.add(CR.im);
    const C = M.craters || [];
    for (let i = 0; i < C.length; i += 3) {
      crater(C[i], C[i + 1], C[i + 2]);
      // June craters have greened over; fresh ones from the last days are bare earth
      const old = vr() < 0.6; CR.im.setColorAt(CR.n - 1, dc.setRGB(old ? 0.62 : 1, old ? 0.78 : 1, old ? 0.5 : 1));
    }
    if (CR.im.instanceColor) CR.im.instanceColor.needsUpdate = true;
  }
  // ---- trees shot to pieces: bare trunks with broken limbs ----------------------------------
  function buildDeadTrees(scene) {
    const list = []; for (let i = 0; i < TR.length; i += 4) if (TR[i + 3] === 4) list.push(i);
    if (!list.length) return;
    const parts = [paint(new THREE.CylinderGeometry(0.16, 0.34, 7, 6, 1, true).translate(0, 3.5, 0), 0.16, 0.14, 0.12)];
    for (const [a, h, l, tilt] of [[0, 5.2, 2.6, 0.7], [2.1, 4.1, 2.0, 0.9], [4.0, 6.0, 1.6, 0.5]]) {
      const br = new THREE.CylinderGeometry(0.05, 0.12, l, 5, 1, true); br.translate(0, l / 2, 0); br.rotateZ(tilt); br.rotateY(a); br.translate(0, h, 0);
      parts.push(paint(br, 0.15, 0.13, 0.11));
    }
    const im = new THREE.InstancedMesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), list.length);
    list.forEach((i, k) => {
      de.set((vr() - 0.5) * 0.15, vr() * 6.3, (vr() - 0.5) * 0.15); dq.setFromEuler(de);
      const sc = TR[i + 2] * (0.6 + vr() * 0.6); dv.set(TR[i], height(TR[i], TR[i + 1]) - 0.2, TR[i + 1]); ds.set(sc, sc * (0.5 + vr() * 0.7), sc);
      dm4.compose(dv, dq, ds); im.setMatrixAt(k, dm4);
    });
    im.castShadow = true; im.receiveShadow = true; scene.add(im);
  }

  // shellfire: a house hit often enough falls in; its walls become a heap of rubble, which still
  // gives cover but no longer hides a man standing behind it
  function damageBuildings(x, z, r, dmg) {
    const fell = [];
    for (const b of BLD) {
      if (b.hp <= 0 || b.type > 2) continue;
      if (Math.hypot(b.x - x, b.z - z) > r + b.r) continue;
      b.hp -= dmg;
      if (b.hp > 0) continue;
      for (const rg of b.ranges) {
        const p = rg.geo.attributes.position;
        for (let i = rg.start; i < rg.start + rg.count; i++) p.setY(i, b.y - 4);
        p.needsUpdate = true;
      }
      spill(b, 34);
      if (rubbleN < 300) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(b.x, b.y, b.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -b.rot, 0)), new THREE.Vector3(b.w * 0.6, 2.0, b.d * 0.65));
        rubbleIM.setMatrixAt(rubbleN++, m); rubbleIM.count = rubbleN; rubbleIM.instanceMatrix.needsUpdate = true;
      }
      for (let dz = -b.r - 4; dz <= b.r + 4; dz += CELL) for (let dx = -b.r - 4; dx <= b.r + 4; dx += CELL) { const k = cellOf(b.x + dx, b.z + dz); if (k >= 0 && occ[k] === 2) occ[k] = 1; }
      scar(b.x, b.z, b.r * 1.6, 0.6);
      fell.push([b.x, b.z]);
    }
    return fell;
  }
  // ---- telegraph poles along the main roads ---------------------------------------------------
  function buildPoles(scene) {
    const pts = [];
    for (const r of M.roads) if (r.kind === 'main' || r.kind === 'exit') {
      let acc = 0;
      for (let i = 1; i < r.pts.length; i++) {
        const [x0, z0] = r.pts[i - 1], [x1, z1] = r.pts[i];
        acc += Math.hypot(x1 - x0, z1 - z0);
        if (acc > 55) {
          acc = 0; const a = Math.atan2(z1 - z0, x1 - x0);
          pts.push([x1 - Math.sin(a) * 9, z1 + Math.cos(a) * 9, a]);
        }
      }
    }
    const g = merge([paint(new THREE.CylinderGeometry(0.12, 0.16, 8, 5).translate(0, 4, 0), 0.25, 0.2, 0.15),
      paint(new THREE.BoxGeometry(1.6, 0.12, 0.12).translate(0, 7.5, 0), 0.25, 0.2, 0.15)]);
    const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), pts.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    pts.forEach(([x, z, a], i) => {
      e.set((vr() - 0.5) * 0.12, -a, (vr() - 0.5) * 0.12); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, height(x, z), z), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i, m4);
    });
    im.castShadow = true; scene.add(im);
  }

  // ---- sky, light, environment ---------------------------------------------------------------
  function buildSky(scene, renderer) {
    const skyCol = new THREE.Color(0xa9b7c0), fogCol = new THREE.Color(0xb3b5ac);
    scene.background = fogCol.clone();
    scene.fog = new THREE.Fog(fogCol, 2600, 9500);
    const sun = new THREE.DirectionalLight(0xffe2b8, 3.1);
    sun.position.set(-1400, 1500, -900);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
    const sc = sun.shadow.camera; sc.near = 10; sc.far = 6000;
    scene.add(sun); scene.add(sun.target);
    const hemi = new THREE.HemisphereLight(skyCol, 0x4a4a2c, 0.85); scene.add(hemi);
    // environment for reflections and soft ambient: a gradient dome
    const pm = new THREE.PMREMGenerator(renderer);
    const es = new THREE.Scene();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: {},
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; void main(){ float h = normalize(vP).y;
        vec3 top = vec3(0.42,0.55,0.70), hor = vec3(0.86,0.84,0.78), gr = vec3(0.24,0.25,0.18);
        vec3 c = h > 0.0 ? mix(hor, top, pow(h, 0.6)) : mix(hor, gr, pow(-h, 0.4));
        vec3 s = normalize(vec3(-0.6,0.55,-0.4)); c += vec3(1.0,0.85,0.6) * pow(max(dot(normalize(vP), s), 0.0), 64.0) * 4.0;
        gl_FragColor = vec4(c, 1.0); }`,
    }));
    es.add(dome);
    scene.environment = pm.fromScene(es, 0.04).texture;
    scene.environmentIntensity = 0.55;
    return { sun, hemi };
  }

  // ---- detail near the camera: bushy hedge tops and grass, rebuilt as the view moves ---------
  const roadGrid = new Uint8Array(GW * GH);
  for (const r of M.roads) for (let i = 1; i < r.pts.length; i++) {
    const [x0, z0] = r.pts[i - 1], [x1, z1] = r.pts[i], L = Math.hypot(x1 - x0, z1 - z0);
    for (let t = 0; t <= L; t += 2) { const x = x0 + (x1 - x0) * t / L, z = z0 + (z1 - z0) * t / L;
      for (let d = -6; d <= 6; d += 3) for (let e = -6; e <= 6; e += 3) { const k = cellOf(x + d, z + e); if (k >= 0) roadGrid[k] = 1; } }
  }
  const near = { blobs: null, grass: null, bx: 1e9, bz: 1e9, gx: 1e9, gz: 1e9 };
  function hashf(a, b) { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function initNear(scene) {
    const bg = lumpy(new THREE.IcosahedronGeometry(1, 1), 0.28, 1.7);
    const P = bg.attributes.position, Nn = bg.attributes.normal;
    for (let k = 0; k < P.count; k++) { const x = P.getX(k), y = P.getY(k) + 0.3, z = P.getZ(k), l = Math.hypot(x, y, z) || 1; Nn.setXYZ(k, x / l, y / l, z / l); }
    paint(bg, 0.06, 0.095, 0.032, 0.45, vr);
    near.blobs = new THREE.InstancedMesh(bg, foliageMaterial(), 4200);
    near.blobs.castShadow = true; near.blobs.receiveShadow = true; near.blobs.frustumCulled = false; near.blobs.count = 0;
    scene.add(near.blobs);
    // a grass tuft: a few tapered blades leaning outward, darker at the root
    const pos = [], colr = [];
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * 6.283 + vr(), lean = 0.15 + vr() * 0.3, h = 0.3 + vr() * 0.4, w = 0.055;
      const ca = Math.cos(a), sa = Math.sin(a), bx = ca * 0.06, bz = sa * 0.06, tx = ca * lean, tz = sa * lean;
      pos.push(bx - sa * w, 0, bz + ca * w, bx + sa * w, 0, bz - ca * w, tx, h, tz);
      const tip = 0.75 + vr() * 0.4;
      colr.push(0.06, 0.08, 0.025, 0.06, 0.08, 0.025, 0.2 * tip, 0.27 * tip, 0.08 * tip);
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    gg.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    gg.computeVertexNormals();
    const nn = gg.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0); // lit like the ground under it
    near.grass = new THREE.InstancedMesh(gg, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.95 }), 22000);
    near.grass.frustumCulled = false; near.grass.receiveShadow = true; near.grass.count = 0;
    scene.add(near.grass);
  }
  const m4n = new THREE.Matrix4(), qn = new THREE.Quaternion(), en = new THREE.Euler(), sn = new THREE.Vector3(), pn = new THREE.Vector3();
  function updateNear(tx, tz, dist) {
    if (!near.blobs) return;
    near.blobs.visible = dist < 500; near.grass.visible = false;   // grass tufts only paid off at eye level, which the camera no longer reaches
    if (near.blobs.visible && Math.hypot(tx - near.bx, tz - near.bz) > 60) {
      near.bx = tx; near.bz = tz; let n = 0; const R = 220;
      for (let i = 0; i < HG.length && n < 4198; i += 3) {
        const x = HG[i], z = HG[i + 1]; if (Math.abs(x - tx) > R || Math.abs(z - tz) > R || hedgeCut[i / 3]) continue;
        const a = HG[i + 2], ca = Math.cos(a), sa = Math.sin(a);
        for (const t of [-2.3, 1.9]) {
          const r1 = hashf(i, t * 10), r2 = hashf(i + 7, t * 13), r3 = hashf(i + 3, t * 17);
          const off = (r1 - 0.5) * 1.6, px = x + ca * t - sa * off, pz = z + sa * t + ca * off;
          en.set(0, r2 * 6.28, 0); qn.setFromEuler(en);
          sn.set(1.5 + r3 * 0.9, 1.2 + r1 * 0.7, 1.5 + r2 * 0.9); pn.set(px, height(px, pz) + 2.6 + r3 * 1.4, pz);
          m4n.compose(pn, qn, sn); near.blobs.setMatrixAt(n++, m4n);
        }
      }
      near.blobs.count = n; near.blobs.instanceMatrix.needsUpdate = true;
    }
    if (near.grass.visible && Math.hypot(tx - near.gx, tz - near.gz) > 25) {
      near.gx = tx; near.gz = tz; let n = 0; const R = 95, S = 1.3;
      const c0x = Math.floor((tx - R) / S), c1x = Math.floor((tx + R) / S), c0z = Math.floor((tz - R) / S), c1z = Math.floor((tz + R) / S);
      for (let cz = c0z; cz <= c1z && n < 21999; cz++) for (let cx = c0x; cx <= c1x && n < 21999; cx++) {
        const r1 = hashf(cx, cz), r2 = hashf(cz + 99, cx - 7);
        if (r1 > 0.88) continue;
        const x = (cx + r2) * S, z = (cz + hashf(cx * 3, cz * 5)) * S;
        if ((x - tx) ** 2 + (z - tz) ** 2 > R * R) continue;
        const k = cellOf(x, z); if (k < 0 || roadGrid[k] || occ[k] === 2) continue;
        en.set(0, r1 * 40, 0); qn.setFromEuler(en); const sc = 0.7 + r2 * 0.8; sn.set(sc, sc * (0.8 + r1), sc);
        pn.set(x, height(x, z) - 0.03, z); m4n.compose(pn, qn, sn); near.grass.setMatrixAt(n++, m4n);
      }
      near.grass.count = n; near.grass.instanceMatrix.needsUpdate = true;
    }
  }

  let riverMat = null;
  function build(scene, renderer) {
    initNear(scene);
    buildTerrain(scene);
    riverMat = buildRiver(scene);
    buildHedges(scene);
    buildTrees(scene);
    buildBuildings(scene);
    buildPoles(scene);
    buildCraters(scene);
    buildDeadTrees(scene);
    return buildSky(scene, renderer);
  }
  function update(t) {
    if (riverMat) riverMat.userData.time.value = t;
    CLOUD.value = t;
    if (scarDirty) { scarTex.needsUpdate = true; scarDirty = false; }
  }
  function setWet(w) { WET.value = w; }
  return { setWet, crater, M, SX, SY, height, inside, los, coverAt, scar, build, update, updateNear, updateLOD, merge, paint, lumpy, canvasTex, boxUV, cutHedges, damageBuildings };
})();
