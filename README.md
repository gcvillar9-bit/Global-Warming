# 🌍 COOL IT! — global warming, but make it fun

A playful little web arcade about global warming, built to make you **feel good *and* informed**.
You get combos, confetti and badges, and every number comes from a real source.

| Mode | What it is |
| --- | --- |
| 🌍 **Planet Patrol** (`play.html`) | Fruit-Ninja-style arcade game on a real-time 3D toy planet that sweats, blinks and beams depending on how you're doing. Swipe CO₂ molecules out of the sky, tap coal plants, oil wells and gas cars to flip them into wind, solar and EVs, deny new fossil permits, and put out heat-driven wildfires. Every five years you pick a **real-world solution card** (heat pumps, carbon pricing, mangroves…). Get the planet to **2050 under +1.5 °C**, and see your years added to NASA's real warming stripes. |
| 🧠 **Fact or Myth?** (`quiz.html`) | Swipe quiz with cards that flip over to explain themselves. 28 sourced statements (volcanoes, cows, wind turbines vs. birds, EV batteries…). Streak multipliers and confetti. |
| 🎼 **Hear the Warming** (`stripes.html`) | The real [warming stripes](https://showyourstripes.info/) from NASA data, 1880 → 2025, played as music: one note per year, so hotter years sound higher. Drag across the stripes to play them like a harp, and overlay the temperature and CO₂ lines. |
| 💚 **Cool Moves** (`act.html`) | The real-life power-ups. Check off actions to watch your tonnes of CO₂ saved add up, then generate a shareable **pledge card** (PNG). |

The home page (`index.html`) puts the 3D planet in front of the real stripes. Poke it to turn its polluters clean one by one.
Below are live counters for CO₂ emitted vs. solar panels installed since you opened the page, and your badge collection.

## Play it

**Live:** <https://gcvillar9-bit.github.io/Global-Warming/>

It's plain HTML, CSS and JavaScript with no build step. The only library is a trimmed copy of three.js, included in the repo.

- **Quickest:** open `index.html` in a browser.
- **Local server (recommended):**

  ```bash
  python3 -m http.server 8000
  ```

  Then visit <http://localhost:8000>.
- **Hosting:** GitHub Pages serves this branch, so a push goes live in a minute or two.

Turn your sound on: all sound effects and music are synthesized live with the Web Audio API, so there are no audio files.
It works with mouse, touch and keyboard (`P` pauses the game, `M` mutes, and `←`/`→` answer the quiz and scrub the stripes).

## The science bits

- **Temperature:** [NASA GISTEMP v4](https://data.giss.nasa.gov/gistemp/), global land–ocean annual means, 1880–2025. Values are shown relative to the 1880–1900 average as a stand-in for "pre-industrial".
- **CO₂:** [NOAA GML Mauna Loa](https://gml.noaa.gov/ccgg/trends/) annual means, 1959–2025.
- **Coastlines:** [Natural Earth](https://www.naturalearthdata.com/) 1:50m land (public domain). The globe's mountains, vegetation and city lights are hand-placed approximations.
- All of it is embedded in the `js/` folder, so the site works offline.
- Every fact card, quiz answer and action shows its source (IPCC AR6, IEA, WMO, UNEP, Ember, IRENA, Global Carbon Project, Wynes & Nicholas 2017, and others).
- The game's physics is a cartoon, not a climate model. It does keep a few real ideas:
  - More CO₂ in the sky means more warming.
  - Heat builds up the longer CO₂ lingers, so delay has a lasting cost.
  - Hotter worlds burn more forests, and thawing permafrost releases methane. Both are feedback loops.

## How the 3D works

- `js/world3d.js` draws the game state with WebGL: a globe shaded from real coastlines, a face, lights and shadows, instanced molecules and particles, and a bloom and colour-grading pass. `js/models.js` holds the toy models.
- The simulation in `js/game.js` still runs in plain 2D pixels. The camera maps its plane exactly onto the screen, so what you see is what you can tap.
- It watches its own frame rate and lowers the quality on slower devices. With no usable graphics chip it switches to a flat 2D version. Add `?2d` to the address to force that, or `?q=0` (best) to `?q=4` (lightest) to pin the 3D quality.
- The icons in `img/art/` are renders of the same kind of models. `node tools/render-icons.mjs` rebuilds them (needs Playwright; not needed to play or host).

## Files

```
index.html  play.html  quiz.html  stripes.html  act.html
css/     style.css (shared) + one stylesheet per page
js/      game.js  home.js  quiz.js  stripes.js  act.js
         world3d.js  models.js   3D renderer and toy models
         audio.js                synthesized sound effects + generative music
         fx.js                   confetti, toasts, haptics, badges, icons
         climate-data.js         NASA + NOAA data and the stripes palette
         earth-data.js           coastlines, mountains, plants and city lights for the globe
         vendor/three.min.js     three.js r170, trimmed (MIT)
fonts/   Fredoka and Inter (SIL Open Font License)
img/art/ rendered icons
tools/   icon sources and render script
```

Progress (badges, best scores, your chosen moves) is saved only in your own browser's `localStorage`.
