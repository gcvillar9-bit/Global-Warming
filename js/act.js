/* COOL IT! — Cool Moves */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const D = window.CLIMATE_DATA;

  // t = tonnes CO₂e saved per person per year (Wynes & Nicholas 2017, developed countries)
  const BIG = [
    { id: "carfree", i: "bike", n: "Live car-free", d: "Walk, bike, bus, train. The single biggest everyday move for most people in rich countries.", t: 2.4, ex: "ev" },
    { id: "flight", i: "plane", n: "Skip one long-haul return flight", d: "One transatlantic round trip a year you don't take. Trains and video calls are your friends.", t: 1.6 },
    { id: "green", i: "bolt", n: "Switch to renewable electricity", d: "Choose a green tariff, join community solar, or put panels on your roof.", t: 1.5 },
    { id: "ev", i: "car", n: "Swap a petrol car for an electric one", d: "If you need a car, make the next one electric — it gets cleaner every year as grids do.", t: 1.15, ex: "carfree" },
    { id: "plant", i: "broccoli", n: "Eat a plant-based diet", d: "Or start with a few plant-based days a week — beef and lamb are the heaviest foods by far.", t: 0.8 },
    { id: "cold", i: "washer", n: "Wash clothes in cold water", d: "Modern detergents work great cold. Most of a washing machine's energy goes into heating water.", t: 0.25 },
    { id: "recycle", i: "recycle", n: "Recycle properly", d: "Clean, sorted recycling saves the energy of making new materials.", t: 0.21 },
    { id: "hang", i: "shirt", n: "Hang-dry your laundry", d: "The sun and the breeze are free, silent, and zero-carbon.", t: 0.21 },
    { id: "led", i: "bulb", n: "Switch to LED bulbs", d: "At least 75% less energy than incandescents, and they last for years.", t: 0.1 },
  ];
  const RIPPLE = [
    { id: "talk", i: "talk", n: "Talk about it", d: "About two-thirds of Americans rarely or never discuss global warming with friends and family (Yale Climate Opinion). Conversations shift what people think is normal.", tag: "Super-spreader of good" },
    { id: "vote", i: "vote", n: "Vote with climate in mind", d: "Laws and policies move the big numbers: power grids, buildings, transport. Every election is a climate election.", tag: "System change" },
    { id: "rep", i: "letter", n: "Contact your representatives", d: "A short, personal message or call about a climate bill gets noticed far more than you'd think.", tag: "System change" },
    { id: "money", i: "bank", n: "Move your money", d: "Choose a bank or pension that doesn't finance new fossil fuel expansion. Your savings are a vote too.", tag: "Money talks" },
    { id: "waste", i: "apple", n: "Cut food waste", d: "Food loss and waste cause roughly 8–10% of global greenhouse emissions (UNEP). Plan meals, love leftovers.", tag: "Easy win" },
    { id: "heatpump", i: "heatpump", n: "When the boiler dies, get a heat pump", d: "Heat pumps are typically 3–5× more efficient than gas boilers (IEA). Plan ahead so you're ready.", tag: "Big, varies by home" },
    { id: "nature", i: "rainforest", n: "Protect local nature", d: "Join a tree-planting day, defend a local wetland or forest, or support groups that protect them.", tag: "Carbon + biodiversity" },
    { id: "share", i: "megaphone", n: "Share COOL IT! with a friend", d: "Let someone else slice some CO₂ and bust a few myths. Good things spread.", tag: "Ripple effect" },
  ];
  const MAX_T = BIG.filter((m) => m.id !== "ev").reduce((a, m) => a + m.t, 0);

  const STORE = "coolit.moves";
  const picked = new Set(FX.getStore(STORE, []));
  let shownT = 0, tween = 0, checks = 0;

  function build(list, host, ripple) {
    list.forEach((m) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = "move" + (ripple ? " ripple" : "");
      el.dataset.id = m.id;
      el.setAttribute("aria-pressed", "false");
      const ic = document.createElement("div"); ic.className = "mv-ico"; ic.appendChild(FX.art(m.i));
      const body = document.createElement("div"); body.className = "mv-body";
      const b = document.createElement("b"); b.textContent = m.n;
      const d = document.createElement("div"); d.className = "mv-desc"; d.textContent = m.d;
      const t = document.createElement("span"); t.className = "mv-t"; t.textContent = ripple ? m.tag : "−" + m.t + " t a year";
      body.append(b, d, t);
      const ck = document.createElement("div"); ck.className = "check"; ck.textContent = "✓";
      el.append(ic, body, ck);
      el.addEventListener("click", () => toggle(m, el));
      host.appendChild(el);
    });
  }

  function toggle(m, el) {
    Sfx.unlock();
    const on = !picked.has(m.id);
    if (on) {
      picked.add(m.id);
      checks++;
      Sfx.pop(Math.min(picked.size + 3, 18));
      FX.buzz(12);
      const r = el.getBoundingClientRect();
      FX.confetti({ x: r.right - 30, y: r.top + 24, count: 26, power: 0.7, colors: m.t ? ["#3ef2a0", "#7fdcff", "#ffffff"] : ["#ff8fb1", "#ffd23f", "#ffffff"] });
      if (m.ex && picked.has(m.ex)) {
        picked.delete(m.ex);
        FX.toast("art:bike", "Swapped!", m.id === "carfree" ? "Car-free beats an EV. No car needed at all." : "Switched from car-free to an EV.");
      }
    } else {
      picked.delete(m.id);
      Sfx.tick();
    }
    el.classList.remove("pulse"); void el.offsetWidth; el.classList.add("pulse");
    FX.setStore(STORE, Array.from(picked));
    sync();
    if ($("card-out").classList.contains("show")) refreshCard();
  }

  function total() {
    return BIG.reduce((a, m) => a + (picked.has(m.id) ? m.t : 0), 0);
  }

  let lastTier = "";
  function sync() {
    document.querySelectorAll(".move").forEach((el) => {
      const on = picked.has(el.dataset.id);
      el.classList.toggle("on", on);
      el.setAttribute("aria-pressed", String(on));
    });
    const t = total();
    const ripples = RIPPLE.filter((m) => picked.has(m.id)).length;
    $("ripples").textContent = ripples;
    $("bar").style.width = Math.min(100, (t / MAX_T) * 100).toFixed(1) + "%";
    const tier = t === 0 && !ripples ? "Pick your first move"
      : t >= 5 ? "Absolute legend. The planet owes you one."
      : t >= 3 ? "A climate tornado (the nice kind)"
      : t >= 1 ? "A gust of good"
      : t > 0 ? "A cool breeze. Keep going!"
      : "Making waves. Now add a heavy hitter!";
    const tierEl = $("tier");
    if (tier !== lastTier) {
      if (lastTier && checks) { Sfx.sparkle(); }
      tierEl.textContent = tier;
      lastTier = tier;
    }
    animateTo(t);
  }

  function animateTo(target) {
    cancelAnimationFrame(tween);
    const from = shownT, start = performance.now();
    const el = $("tonnes");
    const num = el.parentElement;
    num.classList.remove("bump"); void num.offsetWidth; num.classList.add("bump");
    (function step(now) {
      const k = Math.min(1, (now - start) / 500);
      const e = 1 - Math.pow(1 - k, 3);
      shownT = from + (target - from) * e;
      el.textContent = shownT.toFixed(2);
      if (k < 1) tween = requestAnimationFrame(step);
    })(start);
  }

  /* ---------- Pledge card ---------- */
  // Artwork for the card is loaded up front so drawing it can stay instant.
  const pics = {};
  function pic(src) { if (!pics[src]) { const i = new Image(); i.src = src; pics[src] = i; } return pics[src]; }
  function drawPic(c, src, x, y, w) {
    const i = pic(src);
    if (i.complete && i.naturalWidth) c.drawImage(i, x, y, w, w); else i.addEventListener("load", () => { if ($("card-out").classList.contains("show")) refreshCard(); }, { once: true });
  }
  /** Chunky moulded lettering, like the titles on the site. */
  function toyText(c, text, x, y, size) {
    c.font = "700 " + size + "px Fredoka, sans-serif";
    c.lineJoin = "round";
    c.strokeStyle = c.fillStyle = "#1a1038"; c.lineWidth = size * 0.16;
    c.strokeText(text, x, y + size * 0.13); c.strokeText(text, x, y);
    [["#f08a2a", 0.075], ["#ffb84a", 0.05], ["#ffd98f", 0.025], ["#fff4dc", 0]].forEach(([col, d]) => { c.fillStyle = col; c.fillText(text, x, y + size * d); });
  }
  function drawCard() {
    const cv = $("pcard"), c = cv.getContext("2d"), W = cv.width, H = cv.height, BAND = 610;
    // the real warming stripes, with your happy planet in front of them
    if (D) { const n = D.temps.length, sw = W / n; D.temps.forEach((r, i) => { c.fillStyle = D.color(r[1]); c.fillRect(Math.floor(i * sw), 0, Math.ceil(sw) + 1, BAND); }); }
    const sh = c.createLinearGradient(0, 0, W * 0.75, 0); sh.addColorStop(0, "rgba(8,5,32,0.6)"); sh.addColorStop(1, "rgba(8,5,32,0)"); c.fillStyle = sh; c.fillRect(0, 0, W, BAND);
    c.fillStyle = "#fff4dc"; c.fillRect(0, BAND, W, H - BAND);
    c.fillStyle = "#1a1038"; c.fillRect(0, BAND - 5, W, 10);
    drawPic(c, "img/planet-happy.webp", W - 610, 18, 640);
    c.textAlign = "left";
    const name = $("pname").value.trim();
    c.font = "700 104px Fredoka, sans-serif";
    toyText(c, fit(c, name ? name + "'s" : "My", 560), 60, 178, name.length > 9 ? 84 : 104);
    toyText(c, "Cool", 60, 306, 132);
    toyText(c, "Moves", 60, 436, 132);
    // how much
    const t = total();
    c.fillStyle = "#1a1038"; c.beginPath(); c.roundRect(54, 500, 560, 164, 38); c.fill();
    c.fillStyle = "#4df0a6"; c.font = "700 118px Fredoka, sans-serif"; const num = "−" + t.toFixed(1); c.fillText(num, 82, 622); const nw = c.measureText(num).width;
    c.fillStyle = "#ffffff"; c.font = "600 33px Inter, sans-serif"; c.fillText("tonnes of", 108 + nw, 574); c.fillText("CO₂e a year", 108 + nw, 616);
    // which ones
    const items = BIG.concat(RIPPLE).filter((m) => picked.has(m.id)), max = 8, show = items.slice(0, items.length > max ? max - 1 : max), two = show.length > 4, colW = two ? 480 : 960, top = 706;
    const rowH = show.length > 6 ? 118 : 128;
    show.forEach((m, k) => {
      const col = two ? k % 2 : 0, row = two ? Math.floor(k / 2) : k, x = 48 + col * 500, y = top + row * rowH;
      drawPic(c, "img/art/" + m.i + ".webp", x, y, 112);
      c.fillStyle = "#2b1d55"; c.font = "600 " + (two ? 32 : 42) + "px Fredoka, sans-serif";
      wrap(c, m.n, colW - 132, 2).forEach((l, i, a) => c.fillText(l, x + 124, y + 66 + (i - (a.length - 1) / 2) * (two ? 37 : 46)));
    });
    c.fillStyle = "#7a6b8f"; c.font = "600 32px Fredoka, sans-serif";
    if (items.length > show.length) { const k = show.length, y = top + Math.floor(k / 2) * rowH; c.fillText("and " + (items.length - show.length) + " more", 48 + (k % 2) * 500 + 26, y + 66); }
    if (!items.length) c.fillText("Pick some moves above, then make your card!", 60, top + 70);
    c.fillStyle = "#1a1038"; c.fillRect(0, H - 116, W, 116);
    c.fillStyle = "#fff4dc"; c.font = "600 38px Fredoka, sans-serif"; c.fillText("Every tenth of a degree matters.", 60, H - 46);
    c.textAlign = "right"; c.fillStyle = "#ffc83d"; c.font = "700 46px Fredoka, sans-serif"; c.fillText("COOL IT!", W - 60, H - 43);
    c.textAlign = "left";
  }
  function wrap(c, text, max, lines) {
    const out = [""];
    text.split(" ").forEach((w) => { const l = out[out.length - 1], next = l ? l + " " + w : w; if (c.measureText(next).width > max && l && out.length < lines) out.push(w); else out[out.length - 1] = next; });
    out[out.length - 1] = fit(c, out[out.length - 1], max);
    return out;
  }
  function fit(c, text, max) {
    let s = text;
    while (c.measureText(s).width > max && s.length > 4) s = s.slice(0, -2);
    return s === text ? s : s.trim() + "…";
  }

  function refreshCard() {
    drawCard();
    const url = $("pcard").toDataURL("image/png");
    $("btn-dl").href = url;
    $("pcard-img").src = url;
  }
  $("pname").addEventListener("input", () => { if ($("card-out").classList.contains("show")) refreshCard(); });

  $("btn-make").addEventListener("click", () => {
    Sfx.unlock();
    refreshCard();
    const out = $("card-out");
    out.classList.add("show");
    Sfx.fanfare();
    FX.confetti({ count: 140, power: 1.1 });
    if (picked.size) FX.award("pledge");
    setTimeout(() => out.scrollIntoView({ behavior: "smooth", block: "center" }), 100);
  });
  $("pname").addEventListener("keydown", (e) => { if (e.key === "Enter") $("btn-make").click(); });
  $("btn-share").addEventListener("click", () => {
    const cv = $("pcard");
    const text = "My Cool Moves: −" + total().toFixed(1) + " t CO₂e a year. What are yours? 🌍";
    cv.toBlob((blob) => {
      const file = blob && new File([blob], "my-cool-moves.png", { type: "image/png" });
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], text, title: "COOL IT! Cool Moves" }).catch(() => {});
      } else if (navigator.share) {
        navigator.share({ text, title: "COOL IT! Cool Moves" }).catch(() => FX.toast("art:heart", "Save the card to share it", "Press and hold (or right-click) the card to save the image."));
      } else {
        FX.toast("art:heart", "Save the card to share it", "Press and hold (or right-click) the card to save the image.");
      }
    });
  });

  const muteBtn = $("btn-mute");
  const syncMute = () => { muteBtn.innerHTML = FX.svg(Sfx.muted ? "mute" : "sound"); };
  muteBtn.addEventListener("click", () => { Sfx.unlock(); Sfx.toggleMute(); syncMute(); });
  syncMute();

  BIG.concat(RIPPLE).forEach((m) => pic("img/art/" + m.i + ".webp"));
  pic("img/planet-happy.webp");

  build(BIG, $("list-big"), false);
  build(RIPPLE, $("list-ripple"), true);
  sync();
  FX.visit("act");
})();
