/* COOL IT! — toy models for the 3D world.
 * Every model stands on the origin, grows along +y, and is about 1 unit tall
 * (one unit = one plot on the planet's rim). Static parts are merged into a
 * single vertex-coloured mesh; anything that moves is a named child.
 */
(function () {
  "use strict";
  const T = window.THREE;
  if (!T) return;
  const PI = Math.PI;

  /* ------------------------------------------------------------------ */
  /* Material: one glossy-vinyl look for everything                      */
  /* ------------------------------------------------------------------ */
  // aMat = (emissive strength, roughness, metalness) per vertex, so a whole
  // model with glowing windows and chrome trim is still one draw call.
  const shared = { uRim: { value: new T.Color(0.35, 0.6, 1) } };
  function toyMaterial() {
    const m = new T.MeshStandardMaterial({ vertexColors: true });
    m.onBeforeCompile = (s) => {
      s.uniforms.uRim = shared.uRim;
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec3 aMat; varying vec3 vMat;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMat = aMat;");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vMat; uniform vec3 uRim;")
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vMat.y;")
        .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vMat.z;")
        .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += diffuseColor.rgb * vMat.x;")
        .replace("#include <opaque_fragment>",
          "float rimK = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);\n" +
          "outgoingLight += uRim * rimK * 0.55 * (0.35 + 0.65 * saturate(normal.x * 0.7 + 0.5));\n#include <opaque_fragment>");
    };
    m.customProgramCacheKey = () => "toy";
    return m;
  }
  const mat = toyMaterial();

  /* ------------------------------------------------------------------ */
  /* Geometry helpers                                                    */
  /* ------------------------------------------------------------------ */
  const M4 = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), V1 = new T.Vector3(), V2 = new T.Vector3();

  /** Turn a primitive into a coloured, placed part ready for merging. */
  function part(geo, color, o) {
    o = o || {};
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    ["uv", "uv1", "uv2"].forEach((k) => g.deleteAttribute(k));
    const p = o.p || [0, 0, 0], r = o.r || [0, 0, 0], s = o.s == null ? [1, 1, 1] : Array.isArray(o.s) ? o.s : [o.s, o.s, o.s];
    M4.compose(V1.set(p[0], p[1], p[2]), Q.setFromEuler(E.set(r[0], r[1], r[2])), V2.set(s[0], s[1], s[2]));
    g.applyMatrix4(M4);
    const n = g.attributes.position.count;
    const c = new T.Color(color), c2 = o.to ? new T.Color(o.to) : null;
    const col = new Float32Array(n * 3), am = new Float32Array(n * 3);
    let lo = Infinity, hi = -Infinity;
    if (c2) for (let i = 0; i < n; i++) { const y = g.attributes.position.getY(i); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    const tmp = new T.Color();
    for (let i = 0; i < n; i++) {
      if (c2) tmp.copy(c).lerp(c2, (g.attributes.position.getY(i) - lo) / (hi - lo || 1)); else tmp.copy(c);
      col.set([tmp.r, tmp.g, tmp.b], i * 3);
      am.set([o.e || 0, o.m == null ? 0.5 : o.m, o.mt || 0], i * 3);
    }
    g.setAttribute("color", new T.BufferAttribute(col, 3));
    g.setAttribute("aMat", new T.BufferAttribute(am, 3));
    return g;
  }
  const merge = (parts) => T.mergeGeometries(parts, false);
  const box = (w, h, d, r) => new T.RoundedBoxGeometry(w, h, d, 3, r == null ? Math.min(w, h, d) * 0.22 : r);
  const cyl = (rt, rb, h, seg) => new T.CylinderGeometry(rt, rb, h, seg || 20);
  const ball = (r, d) => new T.SphereGeometry(r, d || 20, Math.round((d || 20) * 0.7));
  const lathe = (pts, seg) => new T.LatheGeometry(pts.map((p) => new T.Vector2(p[0], p[1])), seg || 24);
  /** Lathe through a smooth curve instead of straight segments. */
  const turned = (pts, n, seg) => new T.LatheGeometry(new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(p[0], p[1], 0)), false, "centripetal").getPoints(n || 28).map((p) => new T.Vector2(Math.max(0, p.x), p.y)), seg || 28);
  const cap = (r, l) => new T.CapsuleGeometry(r, l, 6, 12);
  function shape(pts) { const s = new T.Shape(); pts.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]))); s.closePath(); return s; }
  const slab = (pts, depth, bevel) => new T.ExtrudeGeometry(shape(pts), { depth, bevelEnabled: true, bevelSize: bevel || 0.015, bevelThickness: bevel || 0.015, bevelSegments: 2 }).translate(0, 0, -depth / 2);

  function mesh(parts, opts) {
    const m = new T.Mesh(Array.isArray(parts) ? merge(parts) : parts, mat);
    m.castShadow = !(opts && opts.noCast);
    m.receiveShadow = true;
    return m;
  }

  /* ------------------------------------------------------------------ */
  /* Geometry library (built once, shared by every copy of a model)      */
  /* ------------------------------------------------------------------ */
  const lib = {};
  const once = (k, fn) => lib[k] || (lib[k] = fn());

  /** Two glowing windows cut on a slant, so the building scowls at you. */
  const angryEyes = (y, z, gap, k, color) => [-1, 1].map((d) =>
    part(slab([[-0.85, 0.7], [0.75, 0.02], [0.6, -0.55], [-0.62, -0.55]].map((q) => [q[0] * -d, q[1]]), 0.2, 0.06), color, { p: [gap * d, y, z], s: [k, k, 0.1], e: 1.5 }));

  const LIB = {
    coal: () => {
      const tower = [[0.27, 0], [0.235, 0.16], [0.19, 0.38], [0.178, 0.52], [0.2, 0.68], [0.205, 0.7], [0.18, 0.7], [0.155, 0.52]];
      return merge([
        part(box(0.62, 0.42, 0.44, 0.045), "#6a5a74", { p: [0.05, 0.21, 0.04], m: 0.7 }),
        part(box(0.66, 0.06, 0.48, 0.025), "#4a3d55", { p: [0.05, 0.03, 0.04], m: 0.8 }),
        part(slab([[-0.3, 0], [-0.3, 0.17], [-0.1, 0.02], [-0.1, 0.17], [0.1, 0.02], [0.1, 0.17], [0.3, 0.02], [0.3, 0]], 0.36), "#57496a", { p: [0.05, 0.41, 0.04], m: 0.7 }),
        part(cyl(0.062, 0.088, 0.78), "#efe6dc", { p: [0.27, 0.72, -0.05] }),
        part(cyl(0.074, 0.078, 0.11), "#ff5a4d", { p: [0.27, 1.02, -0.05] }),
        part(cyl(0.081, 0.085, 0.11), "#ff5a4d", { p: [0.27, 0.78, -0.05] }),
        part(new T.TorusGeometry(0.064, 0.02, 8, 20), "#4a3d55", { p: [0.27, 1.11, -0.05], r: [PI / 2, 0, 0] }),
        part(lathe(tower), "#d9d0dc", { p: [-0.34, 0, -0.06], to: "#f4eef2", m: 0.75 }),
        part(new T.TorusGeometry(0.19, 0.022, 8, 28), "#ff5a4d", { p: [-0.34, 0.69, -0.06], r: [PI / 2, 0, 0] }),
        part(slab([[-0.27, 0.13], [0.27, 0.13], [0.25, -0.11], [-0.25, -0.11]], 0.02, 0.012), "#241350", { p: [0.05, 0.235, 0.262], m: 0.5 }),
        ...angryEyes(0.25, 0.285, 0.125, 0.115, "#ffb02e").map((g) => g.translate(0.05, 0, 0)),
      ]);
    },
    oilBase: () => merge([
      part(box(1.0, 0.09, 0.4, 0.03), "#3d3350", { p: [0, 0.045, 0], m: 0.8 }),
      part(cap(0.035, 0.62), "#f2a63b", { p: [0.02, 0.37, 0.12], r: [0, 0, 0.3] }),
      part(cap(0.035, 0.62), "#f2a63b", { p: [0.2, 0.37, 0.12], r: [0, 0, -0.3] }),
      part(cap(0.035, 0.62), "#f2a63b", { p: [0.02, 0.37, -0.12], r: [0, 0, 0.3] }),
      part(cap(0.035, 0.62), "#f2a63b", { p: [0.2, 0.37, -0.12], r: [0, 0, -0.3] }),
      part(cyl(0.05, 0.05, 0.32), "#3d3350", { p: [0.11, 0.7, 0], r: [PI / 2, 0, 0] }),
      part(cyl(0.05, 0.07, 0.24), "#57496a", { p: [-0.41, 0.15, 0] }),
      part(cyl(0.105, 0.105, 0.24), "#ff5a4d", { p: [0.42, 0.19, 0.16] }),
      part(new T.TorusGeometry(0.106, 0.014, 8, 24), "#c93a35", { p: [0.42, 0.14, 0.16], r: [PI / 2, 0, 0] }),
      part(new T.TorusGeometry(0.106, 0.014, 8, 24), "#c93a35", { p: [0.42, 0.24, 0.16], r: [PI / 2, 0, 0] }),
    ]),
    oilBeam: () => merge([
      part(box(1.0, 0.1, 0.11, 0.03), "#ffbe4a", { p: [-0.03, 0, 0] }),
      part(slab([[-0.02, 0.17], [-0.15, 0.06], [-0.18, -0.12], [-0.12, -0.26], [0.03, -0.12], [0.06, 0.08]], 0.12, 0.02), "#ff5a4d", { p: [-0.5, 0, 0] }),
      part(cyl(0.15, 0.15, 0.16, 24), "#3d3350", { p: [0.4, -0.05, 0], r: [PI / 2, 0, 0], m: 0.6 }),
    ]),
    oilRod: () => part(cyl(0.014, 0.014, 0.34, 8), "#cfc6d6", { p: [0, -0.17, 0], mt: 0.6, m: 0.35 }),
    car: () => carBody("#ff5a4d", "#d23a35", false),
    ev: () => carBody("#2fd38a", "#16a267", true),
    wheel: () => merge([
      part(cyl(0.115, 0.115, 0.1, 24), "#2a2438", { r: [PI / 2, 0, 0], m: 0.85 }),
      part(cyl(0.055, 0.055, 0.112, 16), "#e9e2ee", { r: [PI / 2, 0, 0], m: 0.3, mt: 0.5 }),
      part(box(0.03, 0.09, 0.118, 0.008), "#8f869c", {}),
    ]),
    charger: () => merge([
      part(box(0.13, 0.4, 0.13, 0.04), "#fff4dc", { p: [0, 0.2, 0] }),
      part(box(0.075, 0.09, 0.02, 0.01), "#5ef0b0", { p: [0, 0.3, 0.065], e: 2.4 }),
      part(new T.TorusGeometry(0.09, 0.014, 8, 16, PI), "#2a2438", { p: [0.09, 0.19, 0], r: [0, 0, PI] }),
    ]),
    crane: () => {
      const p = [
        part(cap(0.032, 1.05), "#ffc83d", { p: [0.32, 0.55, 0] }),
        part(cap(0.027, 0.86), "#ffc83d", { p: [-0.02, 1.08, 0], r: [0, 0, PI / 2] }),
        part(cap(0.014, 0.5), "#e09a1c", { p: [0.13, 1.17, 0], r: [0, 0, 1.17] }),
        part(box(0.18, 0.13, 0.15, 0.03), "#57496a", { p: [0.42, 1.03, 0] }),
        part(box(0.24, 0.07, 0.26, 0.02), "#57496a", { p: [0.32, 0.035, 0], m: 0.8 }),
      ];
      // hazard barrier
      for (let i = 0; i < 5; i++) p.push(part(box(0.112, 0.12, 0.05, 0.012), i % 2 ? "#fff4dc" : "#ff5a4d", { p: [-0.27 + i * 0.11, 0.17, 0.27] }));
      p.push(part(cap(0.018, 0.16), "#57496a", { p: [-0.22, 0.08, 0.27] }), part(cap(0.018, 0.16), "#57496a", { p: [0.12, 0.08, 0.27] }));
      return merge(p);
    },
    hook: () => merge([
      part(cyl(0.009, 0.009, 0.3, 6), "#cfc6d6", { p: [0, -0.15, 0] }),
      part(box(0.24, 0.07, 0.14, 0.02), "#ff7a45", { p: [0, -0.33, 0] }),
    ]),
    scaffold: () => merge([
      part(box(0.5, 1, 0.36, 0.03), "#8f7f9c", { p: [-0.12, 0.5, -0.02], m: 0.85 }),
      part(box(0.54, 0.035, 0.4, 0.01), "#ffc83d", { p: [-0.12, 0.33, -0.02] }),
      part(box(0.54, 0.035, 0.4, 0.01), "#ffc83d", { p: [-0.12, 0.68, -0.02] }),
      part(box(0.54, 0.035, 0.4, 0.01), "#ffc83d", { p: [-0.12, 0.99, -0.02] }),
    ]),
    treeRound: () => merge([
      part(cyl(0.055, 0.085, 0.44, 12), "#a8693c", { p: [0, 0.22, 0], m: 0.85 }),
      part(new T.IcosahedronGeometry(0.31, 4), "#1c8f58", { p: [0, 0.66, 0], to: "#37c871", m: 0.72 }),
      part(new T.IcosahedronGeometry(0.21, 4), "#23a463", { p: [-0.23, 0.53, 0.09], to: "#5fe08c", m: 0.72 }),
      part(new T.IcosahedronGeometry(0.22, 4), "#23a463", { p: [0.22, 0.56, 0.1], to: "#5fe08c", m: 0.72 }),
      part(new T.IcosahedronGeometry(0.19, 4), "#37c871", { p: [0.03, 0.88, 0.05], to: "#a4f5b0", m: 0.72 }),
      part(ball(0.036, 10), "#ff5a4d", { p: [-0.2, 0.52, 0.29], m: 0.3 }),
      part(ball(0.036, 10), "#ff5a4d", { p: [0.17, 0.68, 0.31], m: 0.3 }),
      part(ball(0.036, 10), "#ff5a4d", { p: [0.3, 0.48, 0.28], m: 0.3 }),
    ]),
    treePine: () => merge([
      part(cyl(0.05, 0.075, 0.3, 12), "#96592f", { p: [0, 0.15, 0], m: 0.85 }),
      part(lathe([[0.34, 0], [0.35, 0.04], [0.16, 0.32], [0, 0.42]]), "#11734a", { p: [0, 0.24, 0], to: "#1f9e63", m: 0.75 }),
      part(lathe([[0.27, 0], [0.28, 0.04], [0.12, 0.28], [0, 0.36]]), "#17855a", { p: [0, 0.48, 0], to: "#2cba75", m: 0.75 }),
      part(lathe([[0.19, 0], [0.2, 0.035], [0.08, 0.24], [0, 0.34]]), "#1f9e63", { p: [0, 0.71, 0], to: "#7bea9e", m: 0.75 }),
    ]),
    burnt: () => merge([
      part(cyl(0.05, 0.085, 0.5, 10), "#3a2a2c", { p: [0, 0.25, 0], m: 0.95 }),
      part(cap(0.028, 0.2), "#3a2a2c", { p: [-0.1, 0.5, 0], r: [0, 0, 0.8], m: 0.95 }),
      part(cap(0.024, 0.18), "#3a2a2c", { p: [0.1, 0.44, 0.02], r: [0, 0, -0.9], m: 0.95 }),
    ]),
    flame: () => turned([[0, 0], [0.13, 0.03], [0.205, 0.15], [0.19, 0.29], [0.11, 0.46], [0.04, 0.62], [0, 0.74]], 22, 20),
    windPole: () => merge([
      part(lathe([[0.075, 0], [0.06, 0.06], [0.04, 0.6], [0.032, 1.08], [0, 1.09]]), "#e8f1f5", { to: "#ffffff", m: 0.35 }),
      part(cap(0.058, 0.12), "#ffffff", { p: [0, 1.1, -0.01], r: [PI / 2, 0, 0], m: 0.35 }),
      part(new T.TorusGeometry(0.046, 0.012, 6, 18), "#2fd38a", { p: [0, 0.66, 0], r: [PI / 2, 0, 0] }),
    ]),
    rotor: () => {
      const blade = new T.ExtrudeGeometry((() => { const s = new T.Shape(); s.moveTo(-0.022, 0); s.bezierCurveTo(-0.1, 0.13, -0.045, 0.4, 0, 0.6); s.bezierCurveTo(0.03, 0.4, 0.04, 0.12, 0.022, 0); return s; })(), { depth: 0.014, bevelEnabled: true, bevelSize: 0.009, bevelThickness: 0.009, bevelSegments: 2, curveSegments: 10 });
      const p = [part(ball(0.066, 18), "#2fd38a", { s: [1, 1, 1.25], m: 0.3 })];
      for (let k = 0; k < 3; k++) p.push(part(blade, "#ffffff", { r: [0.12, 0, (k * 2 * PI) / 3], m: 0.32 }));
      return merge(p);
    },
    solar: () => {
      const p = [
        part(cyl(0.035, 0.05, 0.36, 12), "#cfc6d6", { p: [0, 0.18, -0.02], mt: 0.5, m: 0.35 }),
        part(box(1.0, 0.045, 0.62, 0.02), "#f4eef2", { p: [0, 0.46, 0], r: [0.78, 0, 0], m: 0.35 }),
      ];
      const c = Math.cos(0.78), s = Math.sin(0.78);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
        const x = -0.36 + i * 0.24, z = -0.14 + j * 0.28;
        p.push(part(box(0.215, 0.022, 0.255, 0.012), (i + j) % 2 ? "#1f62e0" : "#2a78f5", { p: [x, 0.46 + 0.03 * c - z * s, z * c + 0.03 * s], r: [0.78, 0, 0], m: 0.14, mt: 0.35, e: 0.12 }));
      }
      return merge(p);
    },
    mound: () => lathe([[0.001, 0.075], [0.3, 0.07], [0.46, 0.035], [0.54, -0.03], [0.56, -0.12], [0.001, -0.14]].reverse(), 28),
    tuft: () => merge([-0.5, 0, 0.5].map((a, i) => part(new T.ConeGeometry(0.03, 0.16 + (i === 1 ? 0.05 : 0), 6), "#2ba35f", { p: [a * 0.09, 0.13, 0], r: [0, 0, -a * 0.6], to: "#8bf0a0", m: 0.8 }))),
    sun: () => {
      const p = [part(ball(0.5, 28), "#ffc83d", { e: 1.1, m: 0.4 })];
      for (let k = 0; k < 8; k++) { const a = (k / 8) * 2 * PI; p.push(part(new T.ConeGeometry(0.13, 0.3, 10), "#ff9d2e", { p: [Math.cos(a) * 0.74, Math.sin(a) * 0.74, 0], r: [0, 0, a - PI / 2], e: 1.0 })); }
      return merge(p);
    },
    sapling: () => {
      const leaf = lathe([[0, 0], [0.16, 0.14], [0.2, 0.3], [0.12, 0.5], [0, 0.62]], 16);
      return merge([
        part(cap(0.05, 0.7), "#1f9e63", { p: [0, -0.2, 0] }),
        part(leaf, "#37c871", { p: [0.02, 0.12, 0], r: [0, 0, -0.95], s: [1, 1, 0.35], to: "#a4f5b0", m: 0.35, e: 0.15 }),
        part(leaf, "#2fbf6d", { p: [-0.02, 0.02, 0], r: [0, 0, 0.95], s: [1.1, 1.1, 0.35], to: "#8bf0a0", m: 0.35, e: 0.15 }),
        part(ball(0.34, 20), "#8a5a34", { p: [0, -0.62, 0], s: [1.1, 0.5, 1], m: 0.95 }),
      ]);
    },
    swirl: () => {
      const p = [];
      for (let i = 0; i < 5; i++) p.push(part(new T.TorusGeometry(0.14 + i * 0.12, 0.05, 10, 40, 5.2), i % 2 ? "#b8a0ff" : "#e6dcff", { p: [Math.sin(i * 1.3) * 0.05, -0.5 + i * 0.25, 0], r: [PI / 2 - 0.12, 0, i * 1.7], e: 0.5, m: 0.3 }));
      return merge(p);
    },
    raincloud: () => merge([
      part(ball(0.32, 20), "#dff3ff", { p: [-0.28, 0.1, 0], m: 0.8, e: 0.15 }),
      part(ball(0.42, 20), "#ffffff", { p: [0.08, 0.22, 0], m: 0.8, e: 0.15 }),
      part(ball(0.29, 20), "#dff3ff", { p: [0.44, 0.08, 0], m: 0.8, e: 0.15 }),
      ...[-0.3, 0.06, 0.4].map((x, i) => part(lathe([[0, 0.2], [0.05, 0.08], [0.078, 0], [0.055, -0.065], [0, -0.085]], 14), "#3fb4ff", { p: [x, -0.42 - (i % 2) * 0.12, 0], m: 0.15, e: 0.5 })),
    ]),
    star: () => {
      const pts = []; for (let k = 0; k < 10; k++) { const r = k % 2 ? 0.45 : 1, a = (k / 10) * 2 * PI + PI / 2; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
      return part(new T.ExtrudeGeometry(shape(pts), { depth: 0.18, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 2 }).translate(0, 0, -0.09), "#ffffff", { m: 0.3 });
    },
    leaf: () => part(new T.SphereGeometry(1, 12, 8), "#ffffff", { s: [1.25, 0.55, 0.16], m: 0.5 }),
    orb: () => part(new T.SphereGeometry(1, 18, 12), "#ffffff", { m: 0.25 }),
    puff: () => part(new T.IcosahedronGeometry(1, 3), "#ffffff", { m: 1 }),
    cube: () => part(box(1, 1, 1, 0.16), "#ffffff", { m: 0.45 }),
    drop: () => part(lathe([[0, 1.7], [0.45, 0.65], [0.72, 0], [0.5, -0.55], [0, -0.75]], 14), "#ffffff", { m: 0.1 }),
  };

  function carBody(main, dark, ev) {
    const p = [
      part(box(0.94, 0.24, 0.46, 0.09), main, { p: [0, 0.25, 0], m: 0.22 }),
      part(box(0.52, 0.27, 0.4, 0.1), main, { p: [-0.03, 0.44, 0], m: 0.22 }),
      part(box(0.46, 0.155, 0.415, 0.04), "#bfe9ff", { p: [-0.03, 0.455, 0], m: 0.08, mt: 0.2 }),
      part(box(0.05, 0.2, 0.42, 0.015), main, { p: [-0.03, 0.45, 0], m: 0.25 }),
      part(box(0.97, 0.06, 0.42, 0.025), dark, { p: [0, 0.16, 0], m: 0.5 }),
      part(ball(0.052, 14), "#fff2b8", { p: [0.455, 0.27, 0.14], e: 2.6 }),
      part(ball(0.052, 14), "#fff2b8", { p: [0.455, 0.27, -0.14], e: 2.6 }),
    ];
    if (ev) p.push(part(slab([[0.03, 0.09], [-0.055, -0.012], [-0.004, -0.012], [-0.03, -0.09], [0.055, 0.016], [0.006, 0.016]], 0.02, 0.006), "#ffe14d", { p: [0.02, 0.25, 0.236], e: 1.4, s: 1.25 }));
    else p.push(part(cyl(0.03, 0.03, 0.12, 12), "#8f869c", { p: [-0.5, 0.16, 0.1], r: [0, 0, PI / 2], mt: 0.6, m: 0.35 }));
    return merge(p);
  }
  const geo = (k) => once(k, LIB[k]);

  /* ------------------------------------------------------------------ */
  /* Flames: a shader so they lick and flicker                           */
  /* ------------------------------------------------------------------ */
  const flameU = { uTime: { value: 0 } };
  const flameMat = new T.ShaderMaterial({
    uniforms: flameU,
    vertexShader: `uniform float uTime; varying float vY; varying vec3 vN; varying vec3 vV;
      void main(){ vec3 p = position; float ph = modelMatrix[3].x*9. + modelMatrix[3].y*7. + float(gl_InstanceID)*2.;
        vY = clamp(p.y/.72, 0., 1.); float w = vY*vY;
        p.x += (sin(uTime*7. + p.y*8. + ph)*.09 + sin(uTime*13. + p.y*15. + ph)*.04)*w; p.z += cos(uTime*8. + p.y*9. + ph)*.07*w; p.y *= 1. + .16*sin(uTime*11. + ph);
        vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(p,1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying float vY; varying vec3 vN; varying vec3 vV;
      void main(){ float f = clamp(dot(vN,vV),0.,1.); float core = smoothstep(.62,1.,f)*(1.-vY);
        vec3 c = mix(vec3(.85,.02,.0), vec3(1.,.15,.0), smoothstep(.1,.65,f)); c = mix(c, vec3(1.,.52,.04), core);
        gl_FragColor = vec4(c*(1.1+core*.5),1.); }`,
  });

  /* ------------------------------------------------------------------ */
  /* Public builders                                                     */
  /* ------------------------------------------------------------------ */
  function build(type, variant) {
    const g = new T.Group();
    const add = (k, name, parent) => { const m = mesh(geo(k)); if (name) g.userData[name] = m; (parent || g).add(m); return m; };
    switch (type) {
      case "coal": add("coal"); g.userData.chimney = [0.27, 1.16]; break;
      case "oil": {
        add("oilBase");
        const pivot = new T.Group(); pivot.position.set(0.11, 0.72, 0); g.add(pivot); add("oilBeam", null, pivot); g.userData.beam = pivot;
        const rod = add("oilRod", "rod"); rod.position.set(-0.41, 0.6, 0);
        break;
      }
      case "car": case "ev": {
        add(type, "body");
        g.userData.wheels = [];
        [[-0.27, 0.235], [0.28, 0.235], [-0.27, -0.235], [0.28, -0.235]].forEach(([x, z]) => { const w = add("wheel"); w.position.set(x, 0.12, z); g.userData.wheels.push(w); });
        if (type === "ev") { const c = add("charger"); c.position.set(-0.56, 0, -0.12); }
        break;
      }
      case "build": {
        add("crane");
        const h = add("hook", "hook"); h.position.set(-0.3, 1.07, 0);
        add("scaffold", "scaffold");
        break;
      }
      case "tree": add(variant ? "treePine" : "treeRound"); break;
      case "fire": {
        add("burnt");
        g.userData.flames = [];
        [[0, 0.28, 0.05, 1.15], [-0.17, 0.12, 0.14, 0.78], [0.18, 0.1, 0.12, 0.7], [0.03, 0.0, 0.24, 0.55]].forEach(([x, y, z, s]) => { const f = new T.Mesh(geo("flame"), flameMat); f.position.set(x, y, z); f.scale.setScalar(s); g.add(f); g.userData.flames.push(f); });
        break;
      }
      case "wind": { add("windPole"); const r = add("rotor", "rotor"); r.position.set(0, 1.1, 0.13); g.scale.setScalar(1.12); break; }
      case "solar": add("solar"); break;
      default: add(type);
    }
    return g;
  }

  window.Models = { build, geo, part, merge, mesh, mat, toyMaterial, shared, flameMat, flameU, helpers: { box, cyl, ball, lathe, turned, cap, slab, shape } };
})();
