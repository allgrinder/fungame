// PROTOTYPE - NOT FOR PRODUCTION
// Question: Macht es Spaß, Truppen in Echtzeit über ein echtes Wegenetz zu verteilen, wenn die Gefechte realistisch-autonom ablaufen?
// Date: 2026-11-25
// The 2D layer over the 3D view: node emblems with garrison symbols, routes, unit markers,
// the minimap, the message log; plus the HTML command bar.
'use strict';
const HUD = (() => {
  const C = { us: '#5b8fd6', de: '#d0533f', neutral: '#b9b39d', ink: '#f2ecd8', dim: '#a59f8a', panel: 'rgba(22,21,17,0.78)' };
  const FONT_T = '"Oswald","Bahnschrift","Arial Narrow","Roboto Condensed",sans-serif';
  const FONT_M = '"Courier Prime","Courier New",monospace';
  let ctx, W, H, mini = null;
  const v = new THREE.Vector3();
  function project(cam, x, y, z) {
    v.set(x, y, z).project(cam);
    return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H, on: v.z < 1 && v.z > -1 };
  }
  // ---- emblems: drawn, never glyphs -------------------------------------------------------
  function star(c, x, y, r, fill) {
    c.beginPath(); for (let i = 0; i < 10; i++) { const rr = i % 2 ? r * 0.4 : r, a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    c.closePath(); c.fillStyle = fill; c.fill();
  }
  function cross(c, x, y, r) {
    c.fillStyle = '#f2efe4'; c.fillRect(x - r, y - r * 0.32, r * 2, r * 0.64); c.fillRect(x - r * 0.32, y - r, r * 0.64, r * 2);
    c.fillStyle = '#121212'; c.fillRect(x - r * 0.8, y - r * 0.16, r * 1.6, r * 0.32); c.fillRect(x - r * 0.16, y - r * 0.8, r * 0.32, r * 1.6);
  }
  function emblem(c, x, y, r, owner) {
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 6;
    c.fillStyle = owner === 'us' ? '#3e4a2c' : owner === 'de' ? '#4a4c4a' : '#5c5a50';
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.shadowBlur = 0;
    c.lineWidth = 2; c.strokeStyle = owner === 'us' ? C.us : owner === 'de' ? C.de : C.neutral; c.stroke();
    if (owner === 'us') { c.strokeStyle = '#f2efe4'; c.lineWidth = 1.4; c.beginPath(); c.arc(x, y, r * 0.72, 0, 7); c.stroke(); star(c, x, y, r * 0.62, '#f2efe4'); }
    else if (owner === 'de') cross(c, x, y, r * 0.58);
    else { c.fillStyle = '#d8d2bc'; c.fillRect(x - r * 0.45, y - 1.5, r * 0.9, 3); }
    c.restore();
  }
  // NATO-style unit symbols: infantry box with a cross, MG with a centre bar, armour with an oval
  function sym(c, x, y, type, side, w = 16) {
    const h = w * 0.66;
    c.fillStyle = side === 'us' ? 'rgba(91,143,214,0.85)' : 'rgba(208,83,63,0.85)';
    c.strokeStyle = '#0f0f0f'; c.lineWidth = 1.2;
    if (side === 'de') { c.beginPath(); c.moveTo(x, y - h * 0.85); c.lineTo(x + w * 0.62, y); c.lineTo(x, y + h * 0.85); c.lineTo(x - w * 0.62, y); c.closePath(); c.fill(); c.stroke(); }
    else { c.fillRect(x - w / 2, y - h / 2, w, h); c.strokeRect(x - w / 2, y - h / 2, w, h); }
    c.strokeStyle = '#0f0f0f'; c.lineWidth = 1.1; c.beginPath();
    const a = w * 0.32, b = h * 0.3;
    if (type === 'rifle' || type === 'mg') { c.moveTo(x - a, y - b); c.lineTo(x + a, y + b); c.moveTo(x - a, y + b); c.lineTo(x + a, y - b); }
    if (type === 'mg') { c.moveTo(x, y - b - 2); c.lineTo(x, y + b + 2); }
    c.stroke();
    if (type === 'tank' || type === 'td' || type === 'rhino') { c.beginPath(); c.ellipse(x, y, w * 0.3, h * 0.24, 0, 0, 7); c.stroke(); }
    if (type === 'at' || type === 'td') { c.beginPath(); c.moveTo(x - a, y + b); c.lineTo(x, y - b - 1); c.lineTo(x + a, y + b); c.stroke(); }
    if (type === 'mortar') { c.beginPath(); c.moveTo(x, y + b); c.lineTo(x, y - b - 1); c.moveTo(x - 3, y - b + 2); c.lineTo(x, y - b - 1); c.lineTo(x + 3, y - b + 2); c.stroke(); c.beginPath(); c.arc(x, y + b, 1.8, 0, 7); c.stroke(); }
    if (type === 'rhino') { c.beginPath(); for (let i = -2; i <= 2; i++) { c.moveTo(x + w * 0.42, y + i * 2); c.lineTo(x + w * 0.56, y + i * 2); } c.stroke(); }
  }
  function text(c, s, x, y, size, color, align = 'center', font = FONT_T, weight = '600') {
    c.font = `${weight} ${size}px ${font}`; c.textAlign = align; c.textBaseline = 'middle';
    c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,0.65)'; c.strokeText(s, x, y);
    c.fillStyle = color; c.fillText(s, x, y);
  }
  function panel(c, x, y, w, h) {
    c.fillStyle = C.panel; c.fillRect(x, y, w, h);
    c.strokeStyle = 'rgba(200,190,150,0.25)'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  function initMini() {
    const img = new Image(); img.src = window.TEX.color; mini = img;
  }
  // ---- the frame ------------------------------------------------------------------------
  function draw(c, w, h, cam, S, ui, camState) {
    ctx = c; W = w; H = h;
    const M = World.M;
    // routes from the selected node
    if (ui.sel) {
      const n = Sim.nodeById(ui.sel);
      for (const nb of Sim.neighbours(ui.sel)) {
        const hovered = ui.hover === nb;
        const e = M.edges.find(e => (e.a === ui.sel && e.b === nb) || (e.b === ui.sel && e.a === nb));
        c.beginPath();
        e.path.forEach(([x, z], i) => { const p = project(cam, x, World.height(x, z) + 2, z); i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); });
        c.setLineDash(hovered ? [] : [8, 7]); c.lineWidth = hovered ? 4 : 2;
        c.strokeStyle = hovered ? 'rgba(255,240,190,0.95)' : 'rgba(240,230,190,0.55)'; c.stroke(); c.setLineDash([]);
      }
      // longer routes through held nodes
      if (ui.hover && !Sim.neighbours(ui.sel).includes(ui.hover)) {
        const hops = Sim.route(ui.sel, ui.hover, 'us');
        if (hops) for (let i = 0; i + 1 < hops.length; i++) {
          const e = M.edges.find(e => (e.a === hops[i] && e.b === hops[i + 1]) || (e.b === hops[i] && e.a === hops[i + 1]));
          c.beginPath(); e.path.forEach(([x, z], k) => { const p = project(cam, x, World.height(x, z) + 2, z); k ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); });
          c.lineWidth = 4; c.strokeStyle = 'rgba(255,240,190,0.9)'; c.stroke();
        }
      }
      void n;
    }
    // squads: markers when far, suppression bars when near
    const far = camState.dist > 650;
    for (const sq of S.squads) {
      const p = project(cam, sq.x, World.height(sq.x, sq.z) + (Sim.veh(sq) ? 9 : 6) * Units.scale, sq.z);
      if (!p.on || p.x < -20 || p.y < -20 || p.x > W + 20 || p.y > H + 20) continue;
      if (far || sq.state === 'moving') sym(c, p.x, p.y - 6, sq.type, sq.side, far ? 14 : 12);
      if (!far || sq.supp > 0.3) {
        const bw = 26, men = Sim.menAlive(sq), tot = sq.men.length;
        const hp = Sim.veh(sq) ? sq.hp / 2 : men / tot;
        c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(p.x - bw / 2, p.y + 4, bw, 6);
        c.fillStyle = sq.side === 'us' ? C.us : C.de; c.fillRect(p.x - bw / 2 + 1, p.y + 5, (bw - 2) * hp, 2);
        if (sq.supp > 0.05) { c.fillStyle = sq.supp > 0.55 ? '#ffcf3a' : '#c9b47a'; c.fillRect(p.x - bw / 2 + 1, p.y + 8, (bw - 2) * sq.supp, 1.6); }
        if (sq.supp > 0.55 && !far) text(c, sq.supp > 0.9 ? 'BRICHT' : 'NIEDERGEHALTEN', p.x, p.y - 8, 10, '#ffcf3a', 'center', FONT_T, '700');
      }
    }
    // node emblems
    ui.nodeScreen = {};
    for (const n of S.nodes) {
      const p = project(cam, n.x, World.height(n.x, n.z) + 30, n.z);
      ui.nodeScreen[n.id] = p;
      if (!p.on) continue;
      const r = n.kind === 'hq' ? 17 : 14;
      // capture ring
      c.lineWidth = 4;
      c.strokeStyle = 'rgba(0,0,0,0.45)'; c.beginPath(); c.arc(p.x, p.y, r + 5, 0, 7); c.stroke();
      if (n.cap !== 0) { c.strokeStyle = n.cap > 0 ? C.us : C.de; c.beginPath(); c.arc(p.x, p.y, r + 5, -Math.PI / 2, -Math.PI / 2 + Math.abs(n.cap) * Math.PI * 2); c.stroke(); }
      if (ui.sel === n.id || ui.hover === n.id) { c.strokeStyle = ui.sel === n.id ? '#ffe9a8' : 'rgba(255,240,200,0.7)'; c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y, r + 10, 0, 7); c.stroke(); }
      emblem(c, p.x, p.y, r, n.owner);
      text(c, n.name.toUpperCase(), p.x, p.y + r + 14, 13, C.ink, 'center', FONT_T, '600');
      let ly = p.y + r + 29;
      const bn = Sim.BONUS[n.id];
      if (bn && (ui.sel === n.id || ui.hover === n.id || camState.dist < 900)) { text(c, bn.text, p.x, ly, 10, '#d9c98f', 'center', FONT_T, '400'); ly += 12; }
      if (n.contested) { text(c, 'UMKÄMPFT', p.x, ly, 11, '#ffcf3a', 'center', FONT_T, '700'); ly += 13; }
      else if (n.owner !== 'neutral' && !n.connected) { text(c, 'EINGEKESSELT', p.x, ly, 11, '#ff7a5c', 'center', FONT_T, '700'); ly += 13; }
      // garrison composition
      const g = {}; for (const sq of S.squads) if (sq.node === n.id && sq.state !== 'moving') { const k = sq.side + sq.type; g[k] = (g[k] || 0) + 1; }
      const keys = Object.keys(g).sort(); let gx = p.x - keys.length * 17;
      for (const k of keys) { sym(c, gx + 8, ly + 5, k.slice(2), k.slice(0, 2), 13); text(c, String(g[k]), gx + 22, ly + 5, 11, C.ink, 'left', FONT_T, '700'); gx += 34; }
    }
    // ability cursor
    if (ui.mode && ui.ground) {
      const r = ui.mode === 'arty' ? tune.arty_radius : ui.mode === 'air' ? 30 : 50;
      c.beginPath();
      for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, x = ui.ground.x + Math.cos(a) * r, z = ui.ground.z + Math.sin(a) * r; const p = project(cam, x, World.height(x, z) + 1, z); i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); }
      c.strokeStyle = ui.mode === 'arty' ? 'rgba(255,120,80,0.9)' : ui.mode === 'air' ? 'rgba(140,190,255,0.95)' : 'rgba(230,230,230,0.9)'; c.lineWidth = 2; c.setLineDash([6, 4]); c.stroke(); c.setLineDash([]);
    }
    drawMini(c, S, camState);
    drawLog(c, S);
  }
  function drawMini(c, S, cs) {
    const s = Math.min(210, W * 0.2), x0 = W - s - 14, y0 = H - s - 14, M = World.M;
    panel(c, x0 - 4, y0 - 22, s + 8, s + 26);
    text(c, 'LAGEKARTE', x0 + 4, y0 - 11, 11, C.dim, 'left', FONT_T, '600');
    if (mini && mini.complete) { c.globalAlpha = 0.9; c.drawImage(mini, x0, y0, s, s); c.globalAlpha = 1; }
    const P = (x, z) => [x0 + (x / World.SX + 0.5) * s, y0 + (z / World.SY + 0.5) * s];
    c.lineWidth = 1.5; c.strokeStyle = 'rgba(240,230,200,0.5)';
    for (const e of M.edges) { c.beginPath(); e.path.forEach(([x, z], i) => { const [px, py] = P(x, z); i ? c.lineTo(px, py) : c.moveTo(px, py); }); c.stroke(); }
    for (const sq of S.squads) { const [px, py] = P(sq.x, sq.z); c.fillStyle = sq.side === 'us' ? C.us : C.de; c.fillRect(px - 1.5, py - 1.5, 3, 3); }
    for (const a of S.alerts) { const age = S.t - a.t; if (age > 10) continue; const [px, py] = P(a.x, a.z); c.beginPath(); c.arc(px, py, 6 + (age * 14) % 18, 0, 7); c.strokeStyle = `rgba(255,120,90,${1 - ((age * 14) % 18) / 18})`; c.lineWidth = 2; c.stroke(); }
    for (const pl of S.planes) { const [px, py] = P(pl.x, pl.z); c.fillStyle = '#f2ecd8'; c.fillRect(px - 3, py - 1, 6, 2); }
    for (const n of S.nodes) { const [px, py] = P(n.x, n.z); c.beginPath(); c.arc(px, py, 4.5, 0, 7); c.fillStyle = n.owner === 'us' ? C.us : n.owner === 'de' ? C.de : C.neutral; c.fill(); c.strokeStyle = '#111'; c.lineWidth = 1; c.stroke(); }
    // the view
    const [cx, cy] = P(cs.tx, cs.tz); c.save(); c.translate(cx, cy); c.rotate(-cs.yaw + Math.PI / 2);
    const vw = cs.dist * 1.1 / World.SX * s, vh = cs.dist * 0.8 / World.SY * s;
    c.strokeStyle = '#f2ecd8'; c.lineWidth = 1.2; c.strokeRect(-vw / 2, -vh / 2, vw, vh); c.restore();
    c.strokeStyle = 'rgba(200,190,150,0.4)'; c.strokeRect(x0, y0, s, s);
    HUD.miniRect = { x0, y0, s };
  }
  function drawLog(c, S) {
    const L = S.log.slice(-5);
    let y = H - 24;
    for (let i = L.length - 1; i >= 0; i--) {
      const m = L[i], age = S.t - m.t, a = Math.max(0, Math.min(1, 1.4 - age / 18));
      if (a <= 0) continue;
      c.globalAlpha = a;
      text(c, m.text, 18, y, 15, m.side === 'us' ? '#cfe0ff' : '#ffc2b4', 'left', FONT_M, '700');
      y -= 22;
    }
    c.globalAlpha = 1;
  }
  return { draw, initMini, emblem, sym, text, panel, C, FONT_T, FONT_M, star, cross, miniRect: null };
})();
