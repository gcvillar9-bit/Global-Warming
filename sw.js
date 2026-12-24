/* COOL IT! — offline support. Everything is cached on install. When you're online the network
 * wins, so updates show up right away; offline (or on a very slow connection) the cache answers. */
const VERSION = "coolit-v5";
const CORE = [
  "./", "act.html", "index.html", "play.html", "quiz.html", "stripes.html", "css/act.css", "css/home.css",
  "css/play.css", "css/quiz.css", "css/stripes.css", "css/style.css", "js/act.js", "js/audio.js",
  "js/climate-data.js", "js/earth-data.js", "js/fx.js", "js/game.js", "js/home.js", "js/models.js", "js/quiz.js",
  "js/stripes.js", "js/world3d.js", "js/vendor/three.min.js", "fonts/fredoka.woff2", "fonts/inter.woff2",
  "manifest.webmanifest", "img/icon-192.png", "img/icon-512.png", "img/planet.webp", "img/planet-happy.webp",
  "img/shot-play.webp", "img/art/apple.webp", "img/art/bank.webp", "img/art/battery.webp", "img/art/bike.webp",
  "img/art/bolt.webp", "img/art/brain.webp", "img/art/broccoli.webp", "img/art/bulb.webp", "img/art/bus.webp",
  "img/art/calendar.webp", "img/art/car.webp", "img/art/coins.webp", "img/art/coral.webp", "img/art/cow.webp",
  "img/art/crab.webp", "img/art/deny.webp", "img/art/factory.webp", "img/art/fire.webp", "img/art/flask.webp",
  "img/art/flip.webp", "img/art/gear.webp", "img/art/globe.webp", "img/art/heart.webp", "img/art/heatpump.webp",
  "img/art/icecube.webp", "img/art/insulation.webp", "img/art/knife.webp", "img/art/letter.webp",
  "img/art/megaphone.webp", "img/art/methane.webp", "img/art/molecule.webp", "img/art/plane.webp",
  "img/art/polarbear.webp", "img/art/question.webp", "img/art/rain.webp", "img/art/rainforest.webp",
  "img/art/record.webp", "img/art/recycle.webp", "img/art/reforest.webp", "img/art/rooftop.webp",
  "img/art/salad.webp", "img/art/seed.webp", "img/art/shield.webp", "img/art/shirt.webp", "img/art/slice.webp",
  "img/art/solar.webp", "img/art/sprout.webp", "img/art/star.webp", "img/art/streak.webp", "img/art/sun.webp",
  "img/art/talk.webp", "img/art/thermo.webp", "img/art/trophy.webp", "img/art/vac.webp", "img/art/volcano.webp",
  "img/art/vote.webp", "img/art/washer.webp", "img/art/wave.webp", "img/art/wind.webp", "img/art/zero.webp",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const cached = () => cache.match(req, { ignoreSearch: true });
    const network = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; });
    const slow = new Promise((ok) => setTimeout(ok, 3000)).then(cached);
    try {
      return (await Promise.race([network, slow])) || (await network);
    } catch (err) {
      return (await cached()) || Response.error();
    }
  })());
});
