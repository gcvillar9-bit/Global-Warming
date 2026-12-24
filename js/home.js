/* COOL IT! — home hub */
(function () {
  "use strict";
  const D = window.CLIMATE_DATA;
  const $ = (id) => document.getElementById(id);

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hero = $("hero");

  /* ---------- Real warming stripes behind the planet ---------- */
  const cv = $("stripes-bg");
  const ctx = cv.getContext("2d");
  let shown = 0; // how many stripes have animated in
  function drawStripes() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = hero.clientWidth, h = hero.clientHeight, n = D.temps.length, sw = w / n;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#081230";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      // each stripe drops in from the top, a beat after its neighbour
      const k = Math.max(0, Math.min(1, (shown - i) / 14));
      if (k <= 0) break;
      ctx.fillStyle = D.color(D.temps[i][1]);
      ctx.fillRect(Math.floor(i * sw), 0, Math.ceil(sw) + 1, h * (1 - Math.pow(1 - k, 3)));
    }
  }
  const all = D.temps.length + 14;
  if (reduce) { shown = all; drawStripes(); }
  else {
    const t0 = performance.now();
    (function grow(now) {
      shown = Math.min(all, ((now - t0) / 1700) * all);
      drawStripes();
      if (shown < all) requestAnimationFrame(grow);
    })(t0);
  }

  /* ---------- Live counters ---------- */
  const CO2_PER_SEC = 37.4e9 / 31557600; // fossil CO₂, tonnes per second
  const PANELS_PER_SEC = (450e9 / 400) / 31557600; // ~450 GW a year at ~400 W per panel
  const start = performance.now();
  const co2El = $("ctr-co2"), solarEl = $("ctr-solar");
  let lastPanels = 0;
  (function tick(now) {
    const s = (now - start) / 1000;
    co2El.textContent = Math.floor(s * CO2_PER_SEC).toLocaleString();
    const panels = Math.floor(s * PANELS_PER_SEC);
    if (panels !== lastPanels) {
      solarEl.textContent = panels.toLocaleString();
      lastPanels = panels;
    }
    requestAnimationFrame(tick);
  })(start);

  /* ---------- Fact tiles from the real data ---------- */
  const y2024 = D.temps.find((r) => r[0] === 2024);
  if (y2024) $("fact-2024").textContent = "+" + D.vsPreindustrial(y2024[1]).toFixed(2) + " °C";
  const lastCo2 = D.co2[D.co2.length - 1];
  $("fact-co2").textContent = Math.round(lastCo2[1]) + " ppm";

  /* ---------- The planet: poke it and one polluter goes clean ---------- */
  const R3 = { world: null, S: null, geo: null };
  const DIRTY = ["coal", "oil", "car"], CLEAN = { coal: "wind", oil: "solar", car: "ev" };
  const LAYOUT = ["coal", "tree", "oil", "tree", "car", null, "tree", "coal", "tree", "wind", "tree", "car", "tree", "oil", null, "tree", "coal", "tree", "solar", "tree"];
  const HOT = 1.8, COLD = 1.08;
  function heroState() {
    return {
      phase: "title", t: 0, temp: HOT, rot: 0, joy: 0, ouch: 0, blink: 0, blinkT: 2, shake: 0, rainT: 0, shades: 0, flash: 0, combo: 0, buildTime: 2, trail: [], pups: [], parts: [],
      slots: LAYOUT.map((type) => ({ type, was: type, t: 2, grow: 1, burnT: 0, pop: 0 })),
      mols: Array.from({ length: 16 }, (_, i) => ({ ang: (i / 16) * 6.283 + Math.random() * 0.3, d: 1.62 + Math.random() * 0.62, v: (i % 2 ? 1 : -1) * (0.03 + Math.random() * 0.05), kind: "co2", spin: Math.random() * 6, sv: (Math.random() - 0.5) * 1.2, wob: Math.random() * 6, scale: 1, on: true, x: 0, y: 0 })),
    };
  }
  function layout() {
    const W = hero.clientWidth, H = hero.clientHeight, wide = W > 900;
    const R = wide ? Math.min(H * 0.275, W * 0.185) : Math.min(W * 0.29, H * 0.165);
    R3.geo = { W, H, CX: wide ? W * 0.69 : W / 2, CY: wide ? H * 0.49 : H * 0.31, R, ITEM: R * 0.3, MOL_R: Math.max(8, R * 0.06) };
    if (R3.world) R3.world.resize(R3.geo);
  }
  function spray(x, y, n, shape, colors, speed, size) {
    const k = R3.geo.R;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, v = speed * k * (0.4 + Math.random() * 0.8), life = 0.6 + Math.random() * 0.6;
      R3.S.parts.push({ x, y, z: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: Math.random() * v * 0.7, life, max: 1, size: size * k * (0.6 + Math.random() * 0.7), color: colors[i % colors.length], shape, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 8, grow: 0 });
    }
  }
  const slotXY = (i, up) => { const g = R3.geo, a = (i / LAYOUT.length) * 6.283 + R3.S.rot - Math.PI / 2, d = g.R + g.ITEM * up; return { x: g.CX + Math.cos(a) * d, y: g.CY + Math.sin(a) * d }; };
  let pokes = 0, idle = 0;
  const hint = $("hero-hint");
  function poke(x, y) {
    const S = R3.S, dirty = S.slots.map((s, i) => i).filter((i) => DIRTY.includes(S.slots[i].type));
    pokes++; idle = 0;
    Sfx.unlock();
    FX.buzz(10);
    S.joy = 1.1;
    if (dirty.length) {
      // the closest polluter to your finger goes first
      dirty.sort((a, b) => { const p = slotXY(a, 0.5), q = slotXY(b, 0.5); return Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y); });
      const i = dirty[0], s = S.slots[i], p = slotXY(i, 0.5);
      s.type = CLEAN[s.type]; s.t = 0;
      spray(p.x, p.y, 16, "star", ["#ffc83d", "#4df0a6", "#ffffff"], 1.1, 0.022);
      S.parts.push({ x: p.x, y: p.y, z: 0, vx: 0, vy: 0, vz: 0, life: 0.45, max: 0.45, size: R3.geo.ITEM * 1.6, color: "#4df0a6", shape: "ring", rot: 0, vr: 0, grow: 0 });
      Sfx.convert(Math.min(pokes, 14));
      // and takes a couple of molecules with it
      S.mols.filter((m) => m.on).slice(0, 2).forEach((m) => { m.on = false; spray(m.x, m.y, 6, "leaf", ["#4df0a6", "#37c871", "#a4f5b0"], 0.9, 0.026); });
      hint.textContent = dirty.length > 1 ? (dirty.length - 1) + " polluters to go." : "Ahh. Much better. Now do the real mission.";
      if (dirty.length === 1) { S.shades = 5; S.flash = 0.3; Sfx.fanfare(); FX.confetti({ x: R3.geo.CX, y: R3.geo.CY - scrollY, count: 90 }); }
    } else { S.shades = Math.max(S.shades, 2.5); spray(x, y, 12, "star", ["#ffffff", "#8fe0ff"], 1, 0.02); Sfx.pop(Math.min(pokes, 14)); }
  }
  function stepHero(dt) {
    const S = R3.S, g = R3.geo;
    S.t += dt; S.rot = Math.sin(S.t * 0.11) * 0.42;
    ["joy", "ouch", "shades", "blink"].forEach((k) => { S[k] = Math.max(0, S[k] - dt); });
    S.blinkT -= dt; if (S.blinkT <= 0) { S.blink = 0.14; S.blinkT = 2.4 + Math.random() * 3.4; }
    const dirty = S.slots.filter((s) => DIRTY.includes(s.type)).length, total = LAYOUT.filter((t) => DIRTY.includes(t)).length;
    const to = COLD + (HOT - COLD) * Math.pow(dirty / total, 0.8);
    S.temp += (to - S.temp) * (1 - Math.exp(-2.2 * dt));
    S.slots.forEach((s) => { s.t += dt; });
    // left alone, the old habits creep back
    idle += dt;
    if (idle > 9 && dirty < total) { idle = 6.5; const s = S.slots.find((q) => q.was !== q.type); if (s) { s.type = s.was; s.t = 0; S.ouch = 0.5; const m = S.mols.filter((q) => !q.on).slice(0, 2); m.forEach((q) => { q.on = true; q.scale = 0.1; }); hint.textContent = "Poke the planet to cool it down."; } }
    for (const m of S.mols) { m.ang += m.v * dt; m.spin += m.sv * dt; const show = m.on && (g.W <= 900 || m.x > g.W * 0.47 || !m.x); m.scale += ((show ? 1 : 0.001) - m.scale) * (1 - Math.exp(-(m.on ? 3 : 30) * dt)); m.x = g.CX + Math.cos(m.ang) * m.d * g.R * (g.W > 900 ? 1.05 : 1); m.y = g.CY + Math.sin(m.ang) * m.d * g.R; }
    if (S.parts.length < 160) S.slots.forEach((s, i) => { if (DIRTY.includes(s.type) && Math.random() < dt * 5) { const a = (i / LAYOUT.length) * 6.283 + S.rot - Math.PI / 2, p = slotXY(i, s.type === "car" ? 0.2 : 1.1), side = s.type === "coal" ? 0.24 : s.type === "car" ? -0.5 : -0.1, v = g.R * (s.type === "car" ? 0.12 : 0.3); S.parts.push({ x: p.x - Math.sin(a) * side * g.ITEM, y: p.y + Math.cos(a) * side * g.ITEM, z: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 0, life: 1.5, max: 1.5, size: g.ITEM * 0.12, color: "#6d6078", shape: "smoke", rot: 0, vr: 0.6, grow: 0 }); } });
    S.parts = S.parts.filter((p) => (p.life -= dt) > 0);
    for (const p of S.parts) { const k = Math.exp(-1.4 * dt); p.vx *= k; p.vy *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt; }
  }
  const mouse = { on: false, x: 0, y: 0 };
  function bootHero() {
    if (!window.World3D) return;
    const canvas = $("hero-scene");
    layout();
    try { R3.world = World3D.create({ canvas, transparent: true, onHopeless: stop }); } catch (e) { return; }
    R3.S = heroState();
    R3.world.resize(R3.geo); R3.world.settle(R3.S);
    let prev = performance.now(), seen = true, live = true, first = 0;
    function stop() { live = false; canvas.classList.remove("on"); $("planet-poster").classList.remove("off"); }
    new IntersectionObserver((e) => { seen = e[0].isIntersecting; prev = performance.now(); }).observe(hero);
    (function frame(now) {
      if (!live) return;
      requestAnimationFrame(frame);
      const raw = Math.max(0, (now - prev) / 1000); prev = now;
      if (!seen || document.hidden) return;
      const dt = Math.min(0.05, raw), g = R3.geo;
      stepHero(dt);
      const look = mouse.on ? { x: (mouse.x - g.CX) / (g.R * 1.7), y: -(mouse.y - g.CY) / (g.R * 1.7) } : null;
      R3.world.render(R3.S, { x: 0, y: 0, zoom: 1, px: reduce ? 0 : mouse.on ? (mouse.x / g.W - 0.5) * 1.6 : Math.sin(now / 3000) * 0.4, py: reduce ? 0 : mouse.on ? -(mouse.y / g.H - 0.5) * 1.6 : 0.2, look, still: reduce }, dt, raw);
      if (++first === 3) { canvas.classList.add("on"); $("planet-poster").classList.add("off"); }
    })(prev);
    const at = (e) => { const r = hero.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; };
    hero.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") { at(e); mouse.on = true; canvas.style.cursor = Math.hypot(mouse.x - R3.geo.CX, mouse.y - R3.geo.CY) < R3.geo.R * 1.4 ? "pointer" : "default"; } });
    hero.addEventListener("pointerleave", () => { mouse.on = false; });
    canvas.addEventListener("click", (e) => { at(e); if (Math.hypot(mouse.x - R3.geo.CX, mouse.y - R3.geo.CY) < R3.geo.R * 1.45) poke(mouse.x, mouse.y); });
    window.__hero = R3;
  }
  window.addEventListener("resize", () => { drawStripes(); if (R3.world) layout(); });
  // The 3D engine loads after the page has painted; until then (or without WebGL) a still image stands in.
  function loadHero() {
    const files = ["js/earth-data.js", "js/vendor/three.min.js", "js/models.js", "js/world3d.js"];
    (function next() { const f = files.shift(); if (!f) { bootHero(); return; } const s = document.createElement("script"); s.src = f; s.onload = next; document.body.appendChild(s); })();
  }
  if (document.readyState === "complete") loadHero(); else window.addEventListener("load", loadHero);

  /* ---------- Badge shelf ---------- */
  const got = FX.loadBadges();
  const host = $("badges");
  const ids = Object.keys(FX.BADGES);
  let count = 0;
  ids.forEach((id) => {
    const b = FX.BADGES[id];
    const el = document.createElement("div");
    const has = !!got[id];
    if (has) count++;
    el.className = "bdg " + (has ? "got" : "locked");
    const ic = document.createElement("span"); ic.className = "b-ico"; FX.setIcon(ic, b.icon);
    const nm = document.createElement("b"); nm.textContent = b.name;
    const ds = document.createElement("small"); ds.textContent = b.desc;
    el.append(ic, nm, ds);
    host.appendChild(el);
  });
  $("badge-count").textContent = count + " / " + ids.length;

  /* ---------- Sound toggle ---------- */
  const muteBtn = $("btn-mute");
  const sync = () => { muteBtn.innerHTML = FX.svg(Sfx.muted ? "mute" : "sound"); };
  muteBtn.addEventListener("click", () => { Sfx.unlock(); Sfx.toggleMute(); sync(); if (!Sfx.muted) Sfx.click(); });
  sync();
})();
