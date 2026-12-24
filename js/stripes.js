/* COOL IT! — Hear the Warming: NASA temperature data as stripes and music. */
(function () {
  "use strict";
  const D = window.CLIMATE_DATA;
  const $ = (id) => document.getElementById(id);
  const cv = $("cv");
  const ctx = cv.getContext("2d");
  const N = D.temps.length;
  const co2ByYear = {};
  D.co2.forEach(([y, v]) => { co2ByYear[y] = v; });

  const CAPTIONS = {
    1880: "NASA's global record begins.",
    1912: "A newspaper in New Zealand warns that burning coal could warm the planet.",
    1945: "WWII ends. A huge post-war boom in oil, cars and coal begins.",
    1959: "Charles Keeling's Mauna Loa CO₂ record is running: 316 ppm.",
    1988: "NASA scientist James Hansen tells the US Congress global warming has begun.",
    1992: "Mount Pinatubo's 1991 eruption briefly cools the planet with sun-blocking haze.",
    1997: "The Kyoto Protocol is adopted.",
    2015: "Paris Agreement: keep warming well below 2 °C, aim for 1.5 °C.",
    2016: "A strong El Niño helps set a new heat record.",
    2023: "Record heat across land and sea. Coral reefs begin a global bleaching event.",
    2024: "The hottest year ever measured: about 1.5 °C above the late 1800s.",
    2025: "Still near record heat. The next stripes are still unwritten.",
  };

  let W = 0, H = 0;
  let shown = N; // stripes visible (animated during playback)
  let cursor = -1; // highlighted year index
  let showLine = false, showCo2 = false;
  let playing = false;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function xOf(i) { return (i / N) * W; }

  /* Each stripe is a string. Plucking one sets it swinging, and its neighbours with it. */
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const amp = new Float32Array(N + 1), age = new Float32Array(N + 1);
  let ringing = false, lastT = 0;
  function pluck(i, power) {
    if (calm) return;
    const reach = 3;
    for (let k = -reach; k <= reach + 1; k++) {
      const b = i + k;
      if (b <= 0 || b >= N) continue;
      const a = power * (1 - Math.abs(k - 0.5) / (reach + 1.2));
      if (a > Math.abs(amp[b])) { amp[b] = a * (k > 0 ? 1 : -1); age[b] = 0; }
    }
    if (!ringing) { ringing = true; lastT = performance.now(); requestAnimationFrame(ring); }
  }
  function ring(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    let alive = false;
    for (let b = 1; b < N; b++) { if (!amp[b]) continue; age[b] += dt; amp[b] *= Math.exp(-2.7 * dt); if (Math.abs(amp[b]) < 0.25) amp[b] = 0; else alive = true; }
    ringing = alive;
    if (!playing) draw();
    if (alive) requestAnimationFrame(ring);
  }
  /** How far string b bows out at mid-height right now. */
  const bow = (b) => (amp[b] ? amp[b] * Math.sin(age[b] * (34 + b * 0.16)) * 2 : 0);

  function draw() {
    ctx.fillStyle = "#081230";
    ctx.fillRect(0, 0, W, H);
    const sw = W / N;
    // painted right to left, each stripe as everything left of its right-hand string
    for (let i = Math.min(N, Math.ceil(shown)) - 1; i >= 0; i--) {
      const x = xOf(i + 1) + 0.6, d = bow(i + 1), k = playing ? Math.max(0, Math.min(1, (shown - i) / 9)) : 1, h = H * (1 - Math.pow(1 - k, 3));
      ctx.fillStyle = D.color(D.temps[i][1]);
      if (h < H) { ctx.fillRect(xOf(i), 0, sw + 1, h); continue; }
      ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(x, 0);
      if (d) ctx.quadraticCurveTo(x + d, H / 2, x, H); else ctx.lineTo(x, H);
      ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
    }
    // light spills off the newest stripe while playing
    if (playing && shown < N) {
      const x = xOf(Math.floor(shown)), g = ctx.createLinearGradient(x, 0, x + 130, 0), c = D.color(D.temps[Math.floor(shown)][1]);
      g.addColorStop(0, c); g.addColorStop(1, "rgba(8,18,48,0)");
      ctx.globalAlpha = 0.55; ctx.fillStyle = g; ctx.fillRect(x, 0, 130, H); ctx.globalAlpha = 1;
      ctx.fillStyle = "rgba(255,255,255,0.9)"; ctx.fillRect(x - 1, 0, 3, H);
    }
    const top = H * 0.16, bottom = H * 0.62;
    if (showLine) {
      const ys = (v) => bottom - ((v + 0.6) / 2.0) * (bottom - top);
      ctx.lineWidth = 5;
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#fff4dc";
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 6;
      ctx.beginPath();
      for (let i = 0; i < Math.min(N, Math.ceil(shown)); i++) {
        const x = xOf(i) + sw / 2, y = ys(D.temps[i][1]);
        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
      // 1.5 °C line (vs 1880–1900)
      const y15 = ys(D.baseline + 1.5);
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      ctx.beginPath(); ctx.moveTo(0, y15); ctx.lineTo(W, y15); ctx.stroke();
      ctx.setLineDash([]);
      label("+1.5 °C, the Paris goal", 14, y15 - 12, "#fff4dc");
    }
    if (showCo2) {
      const first = D.co2[0][0];
      const yc = (v) => bottom - ((v - 300) / 140) * (bottom - top);
      ctx.lineWidth = 5;
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#ffc83d";
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 6;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < Math.min(N, Math.ceil(shown)); i++) {
        const y = D.temps[i][0];
        if (y < first || co2ByYear[y] == null) continue;
        const px = xOf(i) + sw / 2, py = yc(co2ByYear[y]);
        if (started) ctx.lineTo(px, py); else { ctx.moveTo(px, py); started = true; }
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
      const li = D.temps.findIndex((r) => r[0] === 1990);
      if (li >= 0 && li < shown) label("CO₂ in the air (Mauna Loa)", Math.min(xOf(li) + 10, W - 226), yc(co2ByYear[1990]) + 40, "#ffc83d");
    }
    if (cursor >= 0) {
      const cx = xOf(cursor) + sw / 2;
      ctx.fillStyle = "#fff4dc"; ctx.strokeStyle = "#1a1038"; ctx.lineWidth = 3;
      for (const [y, d] of [[0, 1], [H, -1]]) { ctx.beginPath(); ctx.moveTo(cx - 13, y - d * 3); ctx.lineTo(cx + 13, y - d * 3); ctx.lineTo(cx, y + d * 17); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    }
  }

  /** A little ink tag, so chart labels stay readable on any stripe. */
  function label(text, x, y, color) {
    ctx.font = "600 15px Fredoka, sans-serif";
    const w = ctx.measureText(text).width;
    ctx.fillStyle = "rgba(26,16,56,0.86)";
    ctx.beginPath(); ctx.roundRect(x - 9, y - 17, w + 18, 25, 9); ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function noteFor(i) {
    const v = D.temps[i][1];
    const step = Math.round(((v + 0.55) / 1.85) * 20);
    return Sfx.pentaFreq(Math.max(0, Math.min(22, step)), 130.81);
  }

  let capTimer = 0;
  function setReadout(i, withCaption) {
    const [year, anom] = D.temps[i];
    const pre = D.vsPreindustrial(anom);
    $("ro-year").textContent = year;
    const t = $("ro-temp");
    t.textContent = (pre >= 0 ? "+" : "−") + Math.abs(pre).toFixed(2) + " °C";
    t.style.color = pre < 0.25 ? "#1f62c0" : pre < 0.7 ? "#c96a1c" : "#d12c1f";
    $("ro-co2").textContent = co2ByYear[year] ? Math.round(co2ByYear[year]) + " ppm CO₂" : "";
    const cap = $("ro-caption");
    if (CAPTIONS[year] && withCaption !== false) {
      cap.textContent = CAPTIONS[year];
      cap.classList.remove("pop"); void cap.offsetWidth; cap.classList.add("pop");
      clearTimeout(capTimer);
      if (playing) capTimer = setTimeout(() => { if (playing) cap.textContent = ""; }, 1900);
    } else if (!playing) cap.textContent = "compared with the 1880–1900 average";
  }

  /* ---------- Playback ---------- */
  const STEP = 0.095; // seconds per year
  let t0 = 0, lastIdx = -1;
  function play() {
    if (playing) return;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    Sfx.unlock();
    $("intro").classList.remove("show");
    $("outro").classList.remove("show");
    $("readout").classList.add("show");
    playing = true;
    shown = 0;
    lastIdx = -1;
    cursor = -1;
    t0 = performance.now();
    requestAnimationFrame(tick);
    FX.visit("stripes");
  }
  function tick(now) {
    if (!playing) return;
    const el = Math.max(0, (now - t0) / 1000); // the first frame's timestamp can predate the click
    let i = Math.floor(el / STEP);
    // linger a little on captioned years so they can be read
    shown = Math.max(shown, Math.min(N, el / STEP)); // never retreat during the pauses below
    while (lastIdx < Math.min(i, N - 1)) {
      lastIdx++;
      const f = noteFor(lastIdx);
      const pre = D.vsPreindustrial(D.temps[lastIdx][1]);
      Sfx.note(f, 0.32, 0.11 + Math.max(0, pre) * 0.05, "triangle");
      pluck(lastIdx, 5 + Math.max(0, pre) * 11);
      if (D.temps[lastIdx][0] % 10 === 0) Sfx.note(f / 2, 0.9, 0.06, "sine");
      setReadout(lastIdx);
      if (CAPTIONS[D.temps[lastIdx][0]]) {
        // pause briefly on story beats
        t0 += 650;
      }
    }
    draw();
    if (lastIdx >= N - 1) {
      playing = false;
      shown = N;
      draw();
      finale();
      return;
    }
    requestAnimationFrame(tick);
  }
  function finale() {
    const last = N - 1;
    // final hot chord
    [0, 4, 7].forEach((s, k) => setTimeout(() => Sfx.note(noteFor(last) * Math.pow(2, s / 12), 1.4, 0.1, "triangle"), k * 60));
    setTimeout(() => {
      $("outro").classList.add("show");
      FX.award("stripes");
    }, 1400);
  }

  /* ---------- Scrubbing ---------- */
  let down = false, lastNote = 0;
  function scrub(e) {
    if (playing) return;
    const i = Math.max(0, Math.min(N - 1, Math.floor((e.clientX / W) * N)));
    if (i !== cursor) {
      cursor = i;
      setReadout(i);
      $("readout").classList.add("show");
      const now = performance.now();
      if (down) pluck(i, Math.max(7, W / N * 1.7));
      if (down && now - lastNote > 45) { Sfx.note(noteFor(i), 0.18, 0.1, "triangle"); lastNote = now; }
      draw();
    }
  }
  cv.addEventListener("pointerdown", (e) => {
    Sfx.unlock();
    if (playing) return;
    down = true;
    $("outro").classList.remove("show");
    cv.setPointerCapture(e.pointerId);
    cursor = -1;
    scrub(e);
  });
  cv.addEventListener("pointermove", (e) => { if (down || e.pointerType === "mouse") scrub(e); });
  window.addEventListener("pointerup", () => { down = false; });

  /* ---------- Controls ---------- */
  function toggle(btn, key) {
    btn.addEventListener("click", () => {
      Sfx.unlock(); Sfx.click();
      if (key === "line") showLine = !showLine; else showCo2 = !showCo2;
      btn.setAttribute("aria-pressed", String(key === "line" ? showLine : showCo2));
      draw();
    });
  }
  toggle($("btn-line"), "line");
  toggle($("btn-co2"), "co2");
  $("btn-play").addEventListener("click", play);
  $("btn-replay").addEventListener("click", play);
  const muteBtn = $("btn-mute");
  const sync = () => { muteBtn.innerHTML = FX.svg(Sfx.muted ? "mute" : "sound"); };
  muteBtn.addEventListener("click", () => { Sfx.unlock(); Sfx.toggleMute(); sync(); });
  sync();
  window.addEventListener("keydown", (e) => {
    if (playing) return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      cursor = Math.max(0, Math.min(N - 1, (cursor < 0 ? N - 1 : cursor) + (e.key === "ArrowRight" ? 1 : -1)));
      setReadout(cursor);
      $("readout").classList.add("show");
      Sfx.note(noteFor(cursor), 0.2, 0.1, "triangle");
      pluck(cursor, 12);
      draw();
    }
  });
  window.addEventListener("resize", resize);
  resize();
})();
