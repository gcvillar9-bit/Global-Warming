/* COOL IT! — the 3D world.
 * Draws the game state as a living toy planet. The simulation stays in 2D screen
 * pixels (see game.js); this file maps the plane z = 0 exactly onto those pixels,
 * so what you see is always what you can tap. One world unit = the planet's radius.
 */
(function () {
  "use strict";
  const T = window.THREE, M = window.Models;
  if (!T || !M) return;
  const PI = Math.PI, TAU = PI * 2;
  const CAM_D = 7; // camera distance from the z = 0 plane

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  /** Frame-rate independent easing toward a target. */
  const ease = (cur, to, rate, dt) => cur + (to - cur) * (1 - Math.exp(-rate * dt));
  const lin = (hex) => new T.Color(hex); // three converts sRGB hex to linear for us
  const glsl = (hex) => { const c = lin(hex); return "vec3(" + [c.r, c.g, c.b].map((v) => v.toFixed(4)).join(",") + ")"; };

  const NOISE = `
    float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
    float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
    float fbm(vec3 p){ return vnoise(p)*.55+vnoise(p*2.03+7.1)*.28+vnoise(p*4.1+3.7)*.17; }`;

  /* Quality ladder: the world steps down on slow devices until it runs smoothly. */
  const TIERS = [
    { dpr: 2, msaa: 4, shadow: 2048, bloom: 5 },
    { dpr: 1.5, msaa: 4, shadow: 1024, bloom: 5 },
    { dpr: 1.2, msaa: 2, shadow: 1024, bloom: 4 },
    { dpr: 1, msaa: 0, shadow: 512, bloom: 3 },
    { dpr: 0.8, msaa: 0, shadow: 0, bloom: 0 },
  ];

  // Light that adds to colour but leaves alpha alone, so glows also work over a web page.
  const ADD = { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor };

  /* Particle colours arrive as CSS strings; parse each once. */
  const colorCache = new Map();
  function color(css) {
    let c = colorCache.get(css);
    if (!c) {
      const m = /^rgba?\(([^)]+)\)/.exec(css);
      c = m ? new T.Color().setRGB(...m[1].split(",").slice(0, 3).map((v) => parseFloat(v) / 255), T.SRGBColorSpace) : new T.Color(css);
      colorCache.set(css, c);
    }
    return c;
  }

  /* ------------------------------------------------------------------ */
  function create(opts) {
    const canvas = opts.canvas;
    const renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: !!opts.transparent, powerPreference: "high-performance", stencil: false });
    // Bright light needs float buffers; the rare GPU without them gets ordinary ones and a flatter picture.
    const HDR = renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float") ? T.HalfFloatType : T.UnsignedByteType;
    renderer.toneMapping = T.NoToneMapping;
    renderer.outputColorSpace = T.LinearSRGBColorSpace; // the final pass writes sRGB itself
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;

    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(30, 1, 1, 60);
    camera.matrixAutoUpdate = true;
    const eye = { x: 0, y: 0 };

    const U = {
      uTime: { value: 0 }, uHeat: { value: 0 }, uCool: { value: 0 }, uIce: { value: 1 }, uReady: { value: 0 },
      uL: { value: new T.Vector3(-0.42, 0.55, 0.72).normalize() },
      uHalf: { value: new T.Vector2(1, 1) }, uCenter: { value: new T.Vector2() }, uPar: { value: new T.Vector2() },
      uSun: { value: new T.Vector2(2, 1.2) }, uFlash: { value: 0 },
    };

    /* ---------- Lights ---------- */
    const key = new T.DirectionalLight(0xfff1dc, 3.0);
    key.position.copy(U.uL.value).multiplyScalar(6);
    key.castShadow = true;
    Object.assign(key.shadow.camera, { left: -1.75, right: 1.75, top: 1.75, bottom: -1.75, near: 2, far: 10 });
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.018;
    key.shadow.radius = 3;
    const rim = new T.DirectionalLight(0x66ccff, 2.4);
    rim.position.set(3.2, 1.6, -2.6);
    const fill = new T.HemisphereLight(0x9ed0ff, 0x3a2450, 0.55);
    scene.add(key, key.target, rim, fill);
    const COL = { keyCool: lin("#fff4e2"), keyHot: lin("#ffb27a"), rimCool: lin("#5fd4ff"), rimHot: lin("#ff4a24"), skyCool: lin("#a8dcff"), skyHot: lin("#ff9a70") };

    scene.environment = studioEnv(renderer);
    scene.environmentIntensity = 0.62;

    /* ---------- Sky ---------- */
    // The soft parts (nebula, aurora, smoke bands) are drawn small and stretched; only stars and sun are full size.
    const softTex = { value: null };
    const sky = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: Object.assign({ tSoft: softTex }, U),
      vertexShader: "uniform vec2 uHalf,uCenter; varying vec2 vP; varying vec2 vS; void main(){ vS=position.xy; vP=position.xy*uHalf+uCenter; gl_Position=vec4(position.xy,.9999,1.); }",
      fragmentShader: `
        varying vec2 vP; varying vec2 vS; uniform float uTime,uHeat; uniform vec2 uPar,uSun; uniform sampler2D tSoft; ${NOISE}
        vec3 stars(vec2 p,float s,float dens){ vec2 g=p*s, id=floor(g), f=fract(g)-.5; float h=h12(id); if(h>dens) return vec3(0.);
          vec2 o=(vec2(h12(id+7.3),h12(id+19.1))-.5)*.7; float d=length(f-o); float r=.018+.034*pow(h12(id+3.),3.); float tw=.65+.35*sin(uTime*(1.+3.*h12(id+5.))+h*90.);
          vec3 c=mix(vec3(.65,.82,1.),vec3(1.,.8,.62),h12(id+11.)); return c*smoothstep(r,r*.2,d)*tw*(.35+2.4*pow(h12(id+2.),2.)); }
        void main(){
          float r=length(vP); vec3 c=texture2D(tSoft,vS*.5+.5).rgb;
          vec3 st=stars(vP+uPar*.10,7.,.30)+stars(vP+uPar*.18+3.,3.2,.10)*1.2; c+=st*(1.-.75*uHeat)*smoothstep(1.02,1.3,r);
          // a distant sun drives the rim light
          float sd=length(vP-uSun); vec3 sc=mix(vec3(1.,.86,.62),vec3(1.,.30,.10),uHeat);
          float ray=.5+.5*sin(atan(vP.y-uSun.y,vP.x-uSun.x)*9.+uTime*.15); c+=sc*(2.2*smoothstep(.135,.105,sd)+.55*exp(-sd*7.)+.24*exp(-sd*2.2)*(.75+.25*ray)+.10*exp(-sd*.75));
          gl_FragColor=vec4(c,1.);
        }`,
    }));
    sky.frustumCulled = false; sky.renderOrder = -100; sky.visible = !opts.transparent;
    scene.add(sky);

    const softM = {
      uniforms: U,
      frag: `uniform float uTime,uHeat,uCool; uniform vec2 uPar,uHalf,uCenter; ${NOISE}
        void main(){ vec2 vS=v*2.-1., vP=vS*uHalf+uCenter;
          float r=length(vP);
          vec3 top=mix(mix(${glsl("#081438")},${glsl("#031c2c")},uCool),${glsl("#200a08")},uHeat);
          vec3 low=mix(mix(${glsl("#1c2f7e")},${glsl("#085560")},uCool),${glsl("#7d2c0a")},uHeat);
          vec3 glow=mix(mix(${glsl("#3f78e0")},${glsl("#22b8a4")},uCool),${glsl("#ff7420")},uHeat);
          float v=vS.y*.5+.5; vec3 c=mix(low,top,smoothstep(0.,.95,v+.12*sin(vS.x*1.6+.6)));
          c+=glow*.42*exp(-max(r-.9,0.)*1.15);
          vec3 q=vec3(vP*.42+uPar*.1,uTime*.008); float n=fbm(q+fbm(q*1.7+4.)*1.6);
          c+=glow*.34*smoothstep(.46,.86,n)*(1.-.5*uHeat); c*=.78+.5*smoothstep(.25,.75,fbm(q*.8+9.));
          // northern lights appear when the planet is healthy
          float x=vP.x*.85, w1=.16*sin(x*1.25+uTime*.13)+.07*sin(x*3.1-uTime*.19)+.03*sin(x*7.3+uTime*.27);
          for(int i=0;i<2;i++){ float fi=float(i); float y=vS.y-(.34+.30*fi)-w1*(1.-.35*fi)-.10*sin(x*2.1+fi*2.6-uTime*.11);
            float fold=vnoise(vec3(x*3.2+fi*8.,uTime*.10,fi)), ray=vnoise(vec3(x*17.+w1*22.,uTime*.4,fi*3.));
            float cur=smoothstep(-.05,.015,y)*exp(-max(y,0.)*(5.2-2.4*ray))*(.30+1.0*ray)*smoothstep(.12,.75,fold);
            c+=mix(vec3(.03,1.,.42),vec3(.42,.16,.95),smoothstep(.02,.42,y))*cur*(1.05-.35*fi)*uCool; }
          // embers and smoky bands when it is not
          float band=fbm(vec3(vP.x*.7-uTime*.03,vP.y*2.1,uTime*.03)); c=mix(c,vec3(.10,.018,.012),uHeat*.55*smoothstep(.45,.8,band));
          gl_FragColor=vec4(c,1.); }`,
    };

    // Atmosphere: a crisp shell hugging the limb plus a soft outer bloom, brighter on the sunlit side.
    const atmo = new T.Mesh(new T.PlaneGeometry(4.4, 4.4), new T.ShaderMaterial({
      transparent: true, depthWrite: false, ...ADD, uniforms: U,
      vertexShader: "varying vec2 v; void main(){ v=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `varying vec2 v; uniform float uHeat,uCool,uTime; ${NOISE} void main(){ float d=length(v)-1.; vec2 n=v/max(length(v),1e-3);
        float lit=.42+.58*smoothstep(-.9,.9,dot(n,normalize(vec2(-.42,.55)))); lit=max(lit,.85*smoothstep(.2,1.,dot(n,normalize(vec2(.85,.45)))));
        vec3 c=mix(mix(${glsl("#5ab8ff")},${glsl("#58ffd8")},uCool*.7),${glsl("#ff5322")},uHeat);
        float w=1.+.25*uHeat*(vnoise(vec3(v*4.,uTime*1.4))-.5);
        float g=.95*exp(-max(d,0.)*15.*w)+.30*exp(-max(d,0.)*3.6); g*=smoothstep(2.2,1.5,length(v));
        gl_FragColor=vec4(c*g*lit*(1.+.5*uHeat),1.); }`,
    }));
    atmo.position.z = -0.25; atmo.renderOrder = -50;
    scene.add(atmo);

    /* ---------- Planet ---------- */
    const body = new T.Group(); // everything that squashes and stretches together
    scene.add(body);
    const roll = new T.Group(), tilt = new T.Group(), spin = new T.Group();
    tilt.rotation.x = 0.24;
    body.add(roll); roll.add(tilt); tilt.add(spin);

    const blank = new T.DataTexture(new Uint8Array([0, 0, 150, 0]), 1, 1); blank.needsUpdate = true;
    const earthTex = { value: blank };
    loadEarth((tex) => { earthTex.value = tex; U.uReady.value = 1; });

    const globeMat = new T.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    globeMat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U, { tEarth: earthTex });
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D tEarth; varying vec2 vE; varying vec3 vO;")
        .replace("#include <begin_vertex>", "vE=uv; vO=normalize(position); vec4 ev=textureLod(tEarth,uv,0.); float lv=smoothstep(.49,.57,ev.r); vec3 transformed=position+vO*lv*(.016+ev.g*.034);");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", `#include <common>
          uniform sampler2D tEarth; uniform float uTime,uHeat,uCool,uIce,uReady; uniform vec3 uL; varying vec2 vE; varying vec3 vO; ${NOISE}
          float gLand,gIce,gVeg,gShore,gFire; vec4 gE;
          float iceLine(vec3 o,float land){ float n=(fbm(o*7.)-.5)*.16; float s=step(0.,o.y); float edge=mix(mix(1.0,.80,uIce),mix(1.03,.80,uIce),s); return smoothstep(edge-.012,edge+.012,abs(o.y)+n+land*.045); }
          float hgt(vec2 uv,vec3 o){ vec4 e=texture2D(tEarth,uv); float l=smoothstep(.49,.565,e.r); return l*.020+l*e.g*.07; }`)
        .replace("#include <map_fragment>", `
          vec3 o=normalize(vO); gE=texture2D(tEarth,vE); float aa=fwidth(gE.r)+.0012; gLand=smoothstep(.5-aa,.5+aa,gE.r);
          float n1=fbm(o*9.), n2=fbm(o*26.);
          // ocean: deep to lagoon, with a drifting foam line along the coast
          float sh=smoothstep(.16,.5,gE.r); vec3 deep=mix(${glsl("#0f55c4")},${glsl("#2a4f86")},uHeat), mid=mix(${glsl("#1f8df0")},${glsl("#4a7fa0")},uHeat), lag=mix(${glsl("#5fe3ea")},${glsl("#9cc7a8")},uHeat);
          vec3 sea=mix(deep,mid,smoothstep(.0,.62,sh+.25*(n1-.5))); sea=mix(sea,lag,smoothstep(.72,1.,sh)*.85);
          gShore=smoothstep(.022,.0,abs(gE.r-(.468+.010*sin(uTime*1.1+n1*22.))))*smoothstep(.35,.6,n2+.12); sea=mix(sea,vec3(1.),gShore*.55);
          // land: vegetation dries out as the planet heats up
          gVeg=clamp(gE.b+(n1-.5)*.28-uHeat*.50+uCool*.12,0.,1.);
          vec3 des=mix(${glsl("#f6c66e")},${glsl("#e58a42")},uHeat), sav=mix(${glsl("#dfd267")},${glsl("#c98f45")},uHeat), gra=mix(${glsl("#7fdb5c")},${glsl("#a9a24a")},uHeat), fo=mix(${glsl("#1fa45b")},${glsl("#6f7a3c")},uHeat);
          vec3 land=mix(des,sav,smoothstep(.12,.34,gVeg)); land=mix(land,gra,smoothstep(.36,.56,gVeg)); land=mix(land,fo,smoothstep(.66,.88,gVeg+(n2-.5)*.32));
          land=mix(land,mix(${glsl("#c79a78")},${glsl("#a8674a")},uHeat),smoothstep(.30,.52,gE.g+(n2-.5)*.12)); land=mix(land,vec3(1.),smoothstep(.60,.74,gE.g+(n2-.5)*.2-uHeat*.35));
          land=mix(${glsl("#ffe6a8")},land,smoothstep(.512,.532,gE.r));
          gIce=iceLine(o,gLand); float crack=smoothstep(.04,.0,abs(vnoise(o*17.)-.5))*(1.-smoothstep(.0,.10,abs(o.y)-mix(1.,.86,uIce)));
          vec3 col=mix(sea,land,gLand); col=mix(col,mix(${glsl("#f7fcff")},${glsl("#bfe6ff")},smoothstep(.45,.75,n2)*.5+crack*.6),gIce);
          diffuseColor.rgb=mix(deep,col,uReady);`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(mix(.30,.82,gLand),.34,gIce);")
        .replace("#include <normal_fragment_maps>", `{
          vec3 e1=normalize(cross(vec3(0.,1.,0.),o)+vec3(1e-5,0.,0.)); vec3 e2=cross(o,e1); vec2 px=vec2(1./1024.,1./512.)*1.2; float cl=max(.12,sqrt(1.-o.y*o.y));
          float hx=(hgt(vE+vec2(px.x,0.),o)-hgt(vE-vec2(px.x,0.),o))/(2.*px.x*6.2832*cl), hy=(hgt(vE+vec2(0.,px.y),o)-hgt(vE-vec2(0.,px.y),o))/(2.*px.y*3.1416);
          float b=.006; vec3 qn=o*30.; float f0=fbm(qn); float rough=mix(0.,1.,gLand)*(.5+.9*smoothstep(.6,.9,gVeg));
          float bx=(fbm(qn+e1*.35)-f0)*.24*rough, by=(fbm(qn+e2*.35)-f0)*.24*rough;
          vec3 w=o*34.+vec3(0.,uTime*.5,uTime*.3); float w0=vnoise(w); float sea1=(1.-gLand)*(1.-gIce)*.075; bx+=(vnoise(w+e1*.5)-w0)*sea1*2.; by+=(vnoise(w+e2*.5)-w0)*sea1*2.;
          float ib=gIce*.13; bx+=(vnoise(o*21.+e1*.4)-vnoise(o*21.))*ib*2.; by+=(vnoise(o*21.+e2*.4)-vnoise(o*21.))*ib*2.;
          vec3 on=normalize(o-e1*(hx*1.05+bx)-e2*(hy*1.05+by)); normal=normalize(vNormalMat*on); }`)
        .replace("#include <emissivemap_fragment>", `
          float nl=dot(normalize(vNormalMat*o),uL); float night=smoothstep(.30,-.10,nl); float li=smoothstep(.10,.75,gE.a);
          totalEmissiveRadiance+=mix(vec3(1.,.62,.22),vec3(.75,1.,.85),uCool*.6)*li*(night*3.4+.10)*(1.-gIce);
          float fs=vnoise(o*15.+vec3(0.,floor(uTime*.12),0.)); gFire=smoothstep(.74,.80,fs+uHeat*.12-.04)*smoothstep(.35,.8,uHeat)*gLand*smoothstep(.2,.45,gVeg)*(1.-gIce);
          totalEmissiveRadiance+=vec3(1.,.24,.03)*gFire*(1.5+.9*sin(uTime*8.+h13(floor(o*9.))*40.));`)
        .replace("#include <opaque_fragment>", `
          float fr=pow(1.-saturate(dot(normalize(vNormalMat*o),normalize(vViewPosition))),2.6);
          vec3 air=mix(mix(${glsl("#4fb4ff")},${glsl("#62ffe0")},uCool*.6),${glsl("#ff5a26")},uHeat);
          outgoingLight=mix(outgoingLight,outgoingLight*.55+air*(.35+.85*saturate(nl+.35)),fr*.85);
          outgoingLight+=vec3(.55,.10,.03)*uHeat*(.10+.12*fbm(o*5.+uTime*.12));
          #include <opaque_fragment>`)
        .replace("void main() {", "uniform mat3 normalMatrix;\nvoid main() {")
        .replace(/vNormalMat/g, "normalMatrix");
    };
    const globe = new T.Mesh(new T.SphereGeometry(1, 220, 130), globeMat);
    globe.castShadow = true; globe.receiveShadow = true;
    spin.add(globe);

    /* Clouds: cotton-wool puffs that cast real shadows on the ground. */
    const cloudSpin = new T.Group(); tilt.add(cloudSpin);
    const cloudMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0x7fa8d8, emissiveIntensity: 0.16 });
    const cloudList = [];
    (function () {
      let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let c = 0; c < 13; c++) {
        const north = c % 2 === 0, lat = north ? 0.9 + rnd() * 0.13 : -0.5 - rnd() * 0.14, lon = (c / 13) * TAU * 2 + rnd() * 0.5, size = 0.044 + rnd() * 0.03;
        const n = 4 + Math.floor(rnd() * 3);
        for (let i = 0; i < n; i++) { const k = (i - (n - 1) / 2) / n; cloudList.push({ lat: lat + (rnd() - 0.5) * 0.05, lon: lon + k * 0.42, h: 1.062 + rnd() * 0.01, s: size * (1 - Math.abs(k) * 0.95) * (0.85 + rnd() * 0.4), c }); }
      }
    })();
    const clouds = new T.InstancedMesh(new T.IcosahedronGeometry(1, 3), cloudMat, cloudList.length);
    clouds.castShadow = true; clouds.receiveShadow = false; clouds.frustumCulled = false;
    cloudSpin.add(clouds);

    /* ---------- Face ---------- */
    const face = new T.Group(); body.add(face);
    const F = { uMood: { value: 1 }, uOpen: { value: 0 }, uBlush: { value: 1 }, uFever: { value: 0 }, uTime: U.uTime, uHeat: U.uHeat };
    const maskGeo = new T.PlaneGeometry(1.56, 1.0, 40, 28);
    (function () { const p = maskGeo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i) - 0.2; p.setXYZ(i, x, y, Math.sqrt(Math.max(0.01, 1.075 * 1.075 - x * x - y * y))); } })();
    const mouth = new T.Mesh(maskGeo, new T.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: F,
      vertexShader: "varying vec2 v; void main(){ v=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `varying vec2 v; uniform float uMood,uOpen,uBlush,uFever,uTime,uHeat;
        void main(){ float w=.215+.055*uOpen; vec2 p=v-vec2(0.,-.315+.03*uOpen); float x=clamp(p.x/w,-1.,1.), k=1.-x*x;
          float line=uMood*.115*(x*x-.55), top=line, bot=line-uOpen*.215*pow(k,.62); float sl=uMood*.23*x/w;
          float d=max(p.y-top,bot-p.y)/sqrt(1.+sl*sl*.6); if(abs(p.x)>w) d=length(vec2(abs(p.x)-w,p.y-uMood*.115*.45));
          float th=.0195; float aa=fwidth(d)+1e-4; float ink=smoothstep(th+aa,th-aa,d); float ins=smoothstep(aa,-aa,d)*step(.02,uOpen);
          vec3 c=${glsl("#1a1038")}; vec3 in1=mix(${glsl("#7a1238")},${glsl("#3d0826")},smoothstep(-.16,.0,p.y));
          float tg=smoothstep(.012,-.012,length((p-vec2(0.,line-uOpen*.225))/vec2(1.25,1.))-.098*uOpen); in1=mix(in1,${glsl("#ff6f8f")},tg);
          in1=mix(in1,${glsl("#fff8ee")},smoothstep(-.044*uOpen-.004,-.044*uOpen+.004,p.y-top)*step(.25,uOpen));
          c=mix(c,in1,ins*smoothstep(-th*.2,-th*.9,d)); float a=ink;
          vec2 q=vec2(abs(v.x)-.525,v.y+.175); float bl=exp(-dot(q*vec2(8.2,11.5),q*vec2(8.2,11.5)))*uBlush*.42; vec3 bc=mix(${glsl("#ff7fa6")},${glsl("#ff2f1c")},uFever);
          vec3 oc=mix(bc,c,a); float oa=a+(1.-a)*bl; gl_FragColor=vec4(oc,oa); }`,
    }));
    mouth.renderOrder = 5;
    face.add(mouth);

    const eyeGeo = new T.SphereGeometry(1, 48, 32);
    const EYE = 0.172, EX = 0.292, EYY = 0.115;
    const eyes = [-1, 1].map((side) => {
      const u = { uSide: { value: side }, uLook: { value: new T.Vector2() }, uTop: { value: 0 }, uBot: { value: 0 }, uSlant: { value: 0 }, uPupil: { value: 1 }, uHeat: U.uHeat, uL: U.uL };
      const m = new T.Mesh(eyeGeo, new T.ShaderMaterial({
        uniforms: u,
        vertexShader: "varying vec3 p; varying vec3 n; varying vec3 w; void main(){ p=position; n=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); w=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }",
        fragmentShader: `varying vec3 p; varying vec3 n; varying vec3 w; uniform float uSide,uTop,uBot,uSlant,uPupil,uHeat; uniform vec2 uLook; uniform vec3 uL;
          void main(){ vec3 N=normalize(n); float dif=.5+.5*dot(N,uL); vec2 q=p.xy; float a=fwidth(q.y)*1.2+.002;
            float top=1.22-uTop*2.3+uSlant*uSide*q.x*-.75-.16*q.x*q.x, bot=-1.25+uBot*1.35+uBot*.62*(1.-q.x*q.x*1.25);
            vec3 c=mix(${glsl("#b9cdf2")},${glsl("#ffffff")},smoothstep(.15,.85,dif)); c=mix(c,c*vec3(1.,.80,.76),uHeat*.6*smoothstep(.4,1.,length(q)));
            c*=1.-.42*smoothstep(.42,0.,top-q.y);
            vec2 e=(q-uLook)/.60; float r=length(e), an=atan(e.y,e.x); float fib=.5+.5*sin(an*22.+sin(an*7.)*2.);
            vec3 ir=mix(${glsl("#0d3f8c")},${glsl("#2fc4f0")},smoothstep(.75,-.85,e.y)); ir*=.86+.22*fib*smoothstep(.35,.9,r); ir=mix(ir,${glsl("#0a1c4a")},smoothstep(.80,.97,r));
            c=mix(c,ir,smoothstep(1.+a*2.,1.-a*2.,r)); c=mix(c,${glsl("#070b22")},smoothstep(uPupil*.56+a*2.,uPupil*.56-a*2.,r));
            c*=.72+.42*dif;
            float s1=smoothstep(.20+a,.20-a,length((q-uLook-vec2(-.20,.26))/vec2(1.,1.12))), s2=smoothstep(.085+a,.085-a,length(q-uLook-vec2(.22,-.20)));
            c+=vec3(1.5)*s1+vec3(.75)*s2; vec3 H=normalize(uL+w); c+=vec3(.9)*pow(max(dot(N,H),0.),90.);
            vec3 lid=mix(${glsl("#4aa6f5")},${glsl("#d98d74")},uHeat*.8)*(.42+.72*dif); lid+=pow(1.-max(dot(N,w),0.),3.)*.12;
            float lt=smoothstep(top-a,top+a,q.y), lb=smoothstep(bot+a,bot-a,q.y); c=mix(c,lid,max(lt,lb));
            float lash=smoothstep(.115,.075,abs(q.y-top-.02))*step(top,1.12); float lashB=smoothstep(.10,.065,abs(q.y-bot))*smoothstep(.45,.7,uBot); c=mix(c,${glsl("#1a1038")},max(lash,lashB)*smoothstep(1.,.93,length(q)));
            gl_FragColor=vec4(c,1.); }`,
      }));
      const z = Math.sqrt(1 - EX * EX - EYY * EYY);
      m.position.set(side * EX, EYY, z - 0.012);
      m.scale.set(EYE, EYE * 1.16, EYE * 0.56);
      m.rotation.set(-EYY * 0.8, side * EX * 0.75, 0);
      m.userData = { u, side };
      face.add(m);
      return m;
    });
    const brows = [-1, 1].map((side) => {
      const curve = new T.CatmullRomCurve3([[-0.115, -0.012, 0], [-0.04, 0.026, 0.012], [0.05, 0.026, 0.012], [0.115, -0.018, 0]].map((p) => new T.Vector3(p[0] * side, p[1], p[2])));
      const g = new T.Mesh(M.merge([
        M.part(new T.TubeGeometry(curve, 18, 0.0235, 10), "#241350", { m: 0.45 }),
        M.part(new T.SphereGeometry(0.0235, 10, 8), "#241350", { p: [-0.115 * side, -0.012, 0], m: 0.45 }),
        M.part(new T.SphereGeometry(0.0235, 10, 8), "#241350", { p: [0.115 * side, -0.018, 0], m: 0.45 }),
      ]), M.mat);
      g.castShadow = true;
      face.add(g);
      return g;
    });
    const sweat = [0, 1].map(() => { const m = new T.Mesh(M.geo("drop"), new T.MeshStandardMaterial({ color: "#8fe2ff", roughness: 0.05, emissive: "#2a90d8", emissiveIntensity: 0.35 })); m.scale.setScalar(0.001); face.add(m); return m; });
    // Shades, for when you're ice cold.
    const shades = new T.Group();
    (function () {
      const H = M.helpers, lens = (x) => M.part(H.slab([[-0.2, 0.12], [0.2, 0.12], [0.19, -0.05], [0.09, -0.15], [-0.09, -0.15], [-0.19, -0.05]], 0.05, 0.025), "#120a2a", { p: [x, 0, 0], m: 0.06, mt: 0.65 });
      const glint = (x) => M.part(H.slab([[-0.11, 0.085], [-0.05, 0.085], [-0.13, -0.045], [-0.165, -0.02]], 0.004, 0.003), "#9fe9ff", { p: [x, 0, 0.055], e: 0.9 });
      const m = M.mesh([lens(-0.255), lens(0.255), glint(-0.255), glint(0.255), M.part(H.box(0.2, 0.05, 0.05, 0.02), "#120a2a", { p: [0, 0.095, 0], m: 0.1, mt: 0.6 }), M.part(H.box(1.05, 0.045, 0.05, 0.02), "#ff5a4d", { p: [0, 0.145, 0.005], m: 0.3 })]);
      shades.add(m);
    })();
    shades.visible = false; face.add(shades);

    /* ---------- Plots around the rim ---------- */
    const rimG = new T.Group(); body.add(rimG);
    const GROUND = { none: "#c9a26b", tree: "#59c86a", fire: "#4a3436", coal: "#7a6a80", oil: "#8a6f5c", car: "#6d6580", build: "#d99a4e", wind: "#7be07a", solar: "#7be07a", ev: "#8fdc86" };
    const YAW = { coal: -0.42, oil: 0.25, car: -0.5, ev: -0.5, build: -0.3, wind: 0.28, solar: -0.28, tree: 0.3, fire: 0 };
    const plots = [];
    function plot(i) {
      if (plots[i]) return plots[i];
      const g = new T.Group(), lean = new T.Group();
      lean.rotation.x = 0.34;
      g.add(lean);
      const moundMat = new T.MeshStandardMaterial({ roughness: 0.85, color: GROUND.none });
      const mound = new T.Mesh(M.geo("mound"), moundMat); mound.receiveShadow = true; mound.castShadow = true;
      lean.add(mound);
      const tuft = new T.Mesh(M.geo("tuft"), M.mat); tuft.position.set(0.12, -0.03, 0.05); lean.add(tuft);
      rimG.add(g);
      return (plots[i] = { g, lean, mound, moundMat, tuft, models: {}, type: undefined, s: 1, vs: 0, turn: 0, hop: 0 });
    }
    function drawPlots(S, item, dt, t) {
      for (let i = 0; i < S.slots.length; i++) {
        const sl = S.slots[i], v = plot(i);
        const a = (i / S.slots.length) * TAU + S.rot - PI / 2;
        v.g.position.set(Math.cos(a) * 1.035, -Math.sin(a) * 1.035, 0);
        v.g.rotation.z = -a - PI / 2;
        v.g.scale.setScalar(item);
        if (v.type !== sl.type) {
          const first = v.type === undefined;
          if (v.type && v.models[v.type]) v.models[v.type].visible = false;
          v.type = sl.type;
          if (sl.type) {
            if (!v.models[sl.type]) { v.models[sl.type] = M.build(sl.type, i % 3 === 1); v.lean.add(v.models[sl.type]); }
            v.models[sl.type].visible = true;
          }
          v.s = first ? 1 : 0.15; v.vs = 7; v.turn = first ? 0 : sl.type === "wind" || sl.type === "solar" || sl.type === "ev" ? TAU : 0;
        }
        // springy pop
        v.vs += ((1 - v.s) * 210 - v.vs * 15) * dt; v.s += v.vs * dt;
        v.turn = ease(v.turn, 0, 6, dt);
        const m = sl.type && v.models[sl.type];
        v.tuft.visible = !sl.type;
        v.moundMat.color.lerp(lin(GROUND[sl.type || "none"]), 1 - Math.exp(-6 * dt));
        if (!m) continue;
        const d = m.userData, tt = t + i * 0.9;
        let sx = clamp(v.s, 0.02, 1.5), sy = clamp(2 * v.s - (v.s * v.s * 0.5 + 0.5), 0.02, 1.7);
        if (sl.type === "tree") { const k = Math.max(0.05, sl.grow); sx *= k; sy *= k; }
        const base = sl.type === "wind" ? 1.12 : 1;
        m.scale.set(sx * base, sy * base, sx * base);
        m.position.y = 0.05;
        m.rotation.set(0, (YAW[sl.type] || 0) + v.turn, 0);
        switch (sl.type) {
          case "tree": m.rotation.z = Math.sin(tt * 1.5) * 0.05; m.rotation.x = Math.sin(tt * 1.1) * 0.03; break;
          case "wind": d.rotor.rotation.z = -tt * 3.4; break;
          case "coal": { const b = 1 + Math.sin(tt * 5) * 0.018; m.scale.y *= b; m.scale.x *= 2 - b; break; }
          case "oil": { const n = Math.sin(tt * 2.4) * 0.26; d.beam.rotation.z = n; d.rod.position.y = 0.6 - n * 0.52; break; }
          case "car": case "ev": d.body.position.y = Math.abs(Math.sin(tt * (sl.type === "car" ? 11 : 4))) * 0.018; d.body.rotation.z = Math.sin(tt * 5.5) * 0.012; d.wheels.forEach((w) => { w.rotation.z = -tt * 6; }); break;
          case "build": { const p = clamp(sl.t / S.buildTime, 0, 1); d.scaffold.scale.y = 0.06 + 0.66 * p; d.hook.position.x = -0.3 + Math.sin(tt * 2.2) * 0.12; d.hook.rotation.z = Math.cos(tt * 2.2) * 0.14; m.position.x = Math.sin(t * 40) * 0.008; break; }
          case "fire": { const b = clamp(sl.burnT / 7, 0, 1); d.flames.forEach((f, k) => { f.scale.setScalar([1.15, 0.78, 0.7, 0.55][k] * (0.85 + 0.35 * b)); }); break; }
        }
      }
    }

    /* ---------- Instanced bits ---------- */
    const dummy = new T.Object3D(), white = new T.Color(1, 1, 1), tmpC = new T.Color();
    function pool(geo, mat, n, order, cast) {
      const m = new T.InstancedMesh(geo, mat, n);
      m.instanceMatrix.setUsage(T.DynamicDrawUsage);
      m.instanceColor = new T.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); m.instanceColor.setUsage(T.DynamicDrawUsage);
      m.frustumCulled = false; m.count = 0; m.renderOrder = order || 0; m.castShadow = !!cast; m.userData.max = n;
      scene.add(m);
      return m;
    }
    function put(m, x, y, z, sx, sy, sz, rx, ry, rz, c) {
      if (m.count >= m.userData.max) return;
      dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.rotation.set(rx, ry, rz); dummy.updateMatrix();
      m.setMatrixAt(m.count, dummy.matrix);
      c.toArray(m.instanceColor.array, m.count * 3);
      m.count++;
    }
    const flush = (m) => { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; m.visible = m.count > 0; };

    const quad = new T.PlaneGeometry(2, 2);
    const additive = (frag) => new T.ShaderMaterial({
      transparent: true, depthWrite: false, ...ADD,
      vertexShader: "varying vec2 v; varying vec3 c; void main(){ v=position.xy; c=instanceColor; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }",
      fragmentShader: "varying vec2 v; varying vec3 c; void main(){ float r=length(v); " + frag + " }",
    });
    const glow = pool(quad, additive("float g=pow(max(0.,1.-r),2.2); gl_FragColor=vec4(c*g,1.);"), 260, 8);
    const rings = pool(quad, additive("float g=smoothstep(.80,.93,r)*smoothstep(1.,.95,r)+.18*smoothstep(.3,.95,r)*step(r,.95); gl_FragColor=vec4(c*g,1.);"), 60, 9);
    const atoms = pool(M.geo("orb"), M.mat, 420, 0);
    const P = {
      star: pool(M.geo("star"), M.mat, 200), leaf: pool(M.geo("leaf"), M.mat, 240), orb: pool(M.geo("orb"), M.mat, 300), cube: pool(M.geo("cube"), M.mat, 140), drop: pool(M.geo("drop"), M.mat, 140),
      puff: pool(M.geo("puff"), M.mat, 420),
    };
    const grump = (function () {
      const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d");
      x.lineCap = "round";
      for (const s of [-1, 1]) {
        x.fillStyle = "#fff"; x.beginPath(); x.ellipse(64 + s * 24, 62, 15, 17, 0, 0, TAU); x.fill();
        x.fillStyle = "#1a1038"; x.beginPath(); x.arc(64 + s * 21, 66, 8, 0, TAU); x.fill();
        x.strokeStyle = "#120a28"; x.lineWidth = 11; x.beginPath(); x.moveTo(64 + s * 42, 36); x.lineTo(64 + s * 12, 50); x.stroke();
      }
      x.strokeStyle = "#fff"; x.lineWidth = 6; x.beginPath(); x.arc(64, 106, 13, PI * 1.18, PI * 1.82); x.stroke();
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
    })();
    const faces = pool(quad, new T.MeshBasicMaterial({ map: grump, transparent: true, depthWrite: false }), 90, 3);
    // "!" signs over construction sites, with a countdown ring
    const signs = pool(quad, new T.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false,
      vertexShader: "varying vec2 v; varying vec3 c; void main(){ v=position.xy; c=instanceColor; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }",
      fragmentShader: `varying vec2 v; varying vec3 c; void main(){ float r=length(v), a=fwidth(r)*1.2; float an=fract(atan(v.x,v.y)/6.28318); vec3 k=${glsl("#241350")};
        float disc=smoothstep(.98+a,.98-a,r); vec3 o=k; o=mix(o,mix(vec3(.9,.86,.95)*.35,${glsl("#ff5a4d")}*1.5,step(an,c.r)),smoothstep(.66-a,.66+a,r)*smoothstep(.90+a,.90-a,r)); o=mix(o,${glsl("#ffc83d")}*1.25,smoothstep(.60+a,.60-a,r));
        float b=smoothstep(a,-a,max(abs(v.x)-mix(.075,.115,smoothstep(-.1,.42,v.y)),max(v.y-.42,-.10-v.y))); b=max(b,smoothstep(.10+a,.10-a,length(v-vec2(0.,-.29)))); o=mix(o,k,b); gl_FragColor=vec4(o,disc); }`,
    }), 24, 20);

    /* ---------- Power-up bubbles ---------- */
    const bubbleMat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTime: U.uTime },
      vertexShader: "varying vec3 n; varying vec3 w; varying vec3 o; uniform float uTime; void main(){ o=position; vec3 p=position*(1.+.03*sin(uTime*3.+position.y*4.)); n=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(p,1.); w=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }",
      fragmentShader: "varying vec3 n; varying vec3 w; varying vec3 o; uniform float uTime; void main(){ float f=1.-max(dot(normalize(n),w),0.); vec3 ir=.55+.45*cos(6.28*(f*1.4+o.y*.35+uTime*.12+vec3(0.,.33,.67))); float s=pow(max(dot(normalize(n),normalize(vec3(-.5,.65,.6))),0.),60.); float s2=pow(max(dot(normalize(n),normalize(vec3(.45,-.6,.6))),0.),30.)*.4; float a=pow(f,2.4)*.95+.05; gl_FragColor=vec4(ir*1.35*pow(f,1.6)+vec3(2.4)*(s+s2),a+s+s2); }",
    });
    const PUP = { sun: ["sun", "#ffb638", 0.62], seed: ["sapling", "#4dffa0", 0.8], vac: ["swirl", "#a98bff", 0.72], rain: ["raincloud", "#62c8ff", 0.72] };
    const bubbles = new Map(), spare = {};
    function drawPups(S, map, dt, t) {
      for (const [p, g] of bubbles) if (!S.pups.includes(p)) { g.visible = false; bubbles.delete(p); (spare[p.kind] = spare[p.kind] || []).push(g); }
      for (const p of S.pups) {
        const def = PUP[p.kind]; if (!def) continue;
        let g = bubbles.get(p);
        if (!g) {
          g = (spare[p.kind] || []).pop();
          if (!g) { g = new T.Group(); const inner = new T.Group(); inner.add(new T.Mesh(M.geo(def[0]), M.mat)); inner.scale.setScalar(def[2]); const b = new T.Mesh(new T.SphereGeometry(1, 32, 24), bubbleMat); b.renderOrder = 7; g.add(inner, b); g.userData.inner = inner; scene.add(g); }
          bubbles.set(p, g);
        }
        g.visible = true;
        g.position.set(map.x(p.x), map.y(p.y), 0.25);
        g.scale.setScalar((p.r / map.R) * 1.12 * (1 + 0.05 * Math.sin(t * 5)));
        g.userData.inner.rotation.set(0, Math.sin(t * 1.4) * 0.6, p.kind === "sun" ? t * 0.8 : Math.sin(t * 2) * 0.1);
        const r = (p.r / map.R) * 2.6; put(glow, g.position.x, g.position.y, 0.1, r, r, 1, 0, 0, 0, tmpC.copy(color(def[1])).multiplyScalar(0.75));
      }
    }

    /* ---------- Blade trail ---------- */
    const TR = 200, trPos = new Float32Array(TR * 18), trUv = new Float32Array(TR * 12);
    const trailGeo = new T.BufferGeometry();
    trailGeo.setAttribute("position", new T.BufferAttribute(trPos, 3).setUsage(T.DynamicDrawUsage)); trailGeo.setAttribute("uv", new T.BufferAttribute(trUv, 2).setUsage(T.DynamicDrawUsage));
    const trail = new T.Mesh(trailGeo, new T.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, ...ADD, side: T.DoubleSide, uniforms: U,
      vertexShader: "varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: "varying vec2 v; uniform float uHeat; void main(){ float e=1.-abs(v.x); float k=v.y; vec3 c=mix(vec3(.10,.85,1.),vec3(.25,1.,.72),k); gl_FragColor=vec4((c*pow(e,1.4)*1.5+vec3(3.2)*smoothstep(.62,.95,e))*k,1.); }",
    }));
    trail.frustumCulled = false; trail.renderOrder = 15; scene.add(trail);
    function drawTrail(pts, map) {
      let n = 0;
      const W0 = 0.052;
      const quadAt = (a, b, ka, kb) => {
        if (n >= TR) return;
        const ax = map.x(a.x), ay = map.y(a.y), bx = map.x(b.x), by = map.y(b.y), l = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / l, ny = (bx - ax) / l, wa = W0 * ka, wb = W0 * kb;
        const v = [[ax + nx * wa, ay + ny * wa, 1, ka], [ax - nx * wa, ay - ny * wa, -1, ka], [bx + nx * wb, by + ny * wb, 1, kb], [bx + nx * wb, by + ny * wb, 1, kb], [ax - nx * wa, ay - ny * wa, -1, ka], [bx - nx * wb, by - ny * wb, -1, kb]];
        v.forEach((q, j) => { trPos.set([q[0], q[1], 0.35], n * 18 + j * 3); trUv.set([q[2], q[3]], n * 12 + j * 2); });
        n++;
      };
      const byId = {};
      pts.forEach((p) => (byId[p.id] = byId[p.id] || []).push(p));
      Object.values(byId).forEach((l) => { for (let i = 1; i < l.length; i++) quadAt(l[i - 1], l[i], Math.pow((i - 1) / l.length, 0.8), Math.pow(i / l.length, 0.8)); });
      trailGeo.setDrawRange(0, n * 6); trail.visible = n > 0;
      trailGeo.attributes.position.needsUpdate = true; trailGeo.attributes.uv.needsUpdate = true;
    }

    /* ---------- Rain ---------- */
    const rainN = 150, rainSeed = new Float32Array(rainN * 3); for (let i = 0; i < rainN * 3; i++) rainSeed[i] = Math.random();
    const rainGeo = new T.PlaneGeometry(1, 1); rainGeo.setAttribute("aS", new T.InstancedBufferAttribute(rainSeed, 3));
    const rainU = { uTime: U.uTime, uHalf: U.uHalf, uCenter: U.uCenter, uA: { value: 0 } };
    const rain = new T.InstancedMesh(rainGeo, new T.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, ...ADD, uniforms: rainU,
      vertexShader: "attribute vec3 aS; uniform float uTime; uniform vec2 uHalf,uCenter; varying vec2 v; varying float k; void main(){ v=uv; k=.4+.6*aS.z; float y=1.2-2.4*fract(aS.y+uTime*(1.1+aS.z)); vec2 c=vec2((aS.x*2.-1.)*1.15,y)*uHalf+uCenter; vec2 q=c+position.x*vec2(.011,0.)*k+position.y*vec2(.035,.24)*k; gl_Position=projectionMatrix*viewMatrix*vec4(q,.5,1.); }",
      fragmentShader: "varying vec2 v; varying float k; uniform float uA; void main(){ gl_FragColor=vec4(vec3(.45,.75,1.)*uA*k*.55*v.y*(1.-abs(v.x*2.-1.)),1.); }",
    }), rainN);
    rain.frustumCulled = false; rain.renderOrder = 12; rain.visible = false; scene.add(rain);

    /* ------------------------------------------------------------------ */
    /* Molecules and particles                                             */
    /* ------------------------------------------------------------------ */
    const MC = { c: lin("#3a3350"), o: lin("#ff4238"), ch: lin("#8a5a2c"), h: lin("#fff3df"), haloC: lin("#ff3a1e").multiplyScalar(0.2), haloM: lin("#ff9a2e").multiplyScalar(0.3) };
    const ax = new T.Vector3(), TETRA = [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]].map((v) => new T.Vector3(...v).normalize()), eul = new T.Euler();
    function drawMols(S, map, mr, t) {
      for (const m of S.mols) {
        const r = (mr / map.R) * m.scale, x = map.x(m.x), y = map.y(m.y), z = Math.sin(t * 0.9 + m.wob) * 0.1 + 0.05;
        const pulse = 1 + 0.05 * Math.sin(t * 4 + m.wob);
        if (m.kind === "co2") {
          const tl = Math.sin(t * 0.7 + m.wob * 2) * 0.55;
          ax.set(Math.cos(m.spin) * Math.cos(tl), Math.sin(m.spin) * Math.cos(tl), Math.sin(tl) * 0.8);
          put(atoms, x, y, z, r * 1.06 * pulse, r * 1.06 * pulse, r * 1.06, 0, 0, 0, MC.c);
          for (const s of [-1, 1]) put(atoms, x + ax.x * r * 1.42 * s, y + ax.y * r * 1.42 * s, z + ax.z * r * 1.42 * s, r * 0.86, r * 0.86, r * 0.86, 0, 0, 0, MC.o);
          put(glow, x, y, z - 0.12, r * 4.2, r * 4.2, 1, 0, 0, 0, MC.haloC);
        } else {
          put(atoms, x, y, z, r * 1.12, r * 1.12, r * 1.12, 0, 0, 0, MC.ch);
          eul.set(t * 0.8 + m.wob, m.spin, 0);
          for (const h of TETRA) { ax.copy(h).applyEuler(eul); put(atoms, x + ax.x * r * 1.25, y + ax.y * r * 1.25, z + ax.z * r * 1.25, r * 0.56, r * 0.56, r * 0.56, 0, 0, 0, MC.h); }
          put(glow, x, y, z - 0.12, r * 5, r * 5, 1, 0, 0, 0, MC.haloM);
        }
        put(faces, x, y, z + r * 1.15, r * 0.98, r * 0.98, 1, 0, 0, Math.sin(t * 3 + m.wob) * 0.12, white);
      }
    }
    function drawParts(S, map) {
      for (const p of S.parts) {
        const a = clamp(p.life / p.max, 0, 1), x = map.x(p.x), y = map.y(p.y), z = (p.z || 0) / map.R + 0.12, c = color(p.color);
        const k = (p.size / map.R) * 1.25, s = k * Math.min(1, a * 2.2), r = p.rot;
        if (p.shape === "ring") { const q = (p.size / map.R) * (1.55 - a * 1.0); put(rings, x, y, 0.3, q, q, 1, 0, 0, 0, tmpC.copy(c).multiplyScalar(a * a * 1.7)); continue; }
        if (p.shape === "smoke" || (p.shape === "circle" && p.grow > 0)) { const grow = Math.sin(Math.min(1, (1 - a) * 1.25 + 0.12) * PI); const q = (p.size / map.R) * (p.shape === "smoke" ? 0.95 : 0.62) * Math.max(0.02, grow) + 0.004; put(P.puff, x, y, z - 0.05, q, q, q, r, 0, r, c); continue; }
        const m = p.shape === "star" ? P.star : p.shape === "leaf" ? P.leaf : p.shape === "square" ? P.cube : p.shape === "drop" ? P.drop : P.orb;
        if (m === P.drop) put(m, x, y, z, s * 0.75, s * 0.75, s * 0.75, 0, 0, Math.atan2(-p.vy, p.vx) + PI / 2, c);
        else if (m === P.orb) put(m, x, y, z, s * 0.8, s * 0.8, s * 0.8, 0, 0, 0, c);
        else if (m === P.star) { put(m, x, y, z, s * 1.05, s * 1.05, s * 1.05, r * 0.4, r, r * 0.5, c); if (a > 0.3) put(glow, x, y, z, s * 3.4, s * 3.4, 1, 0, 0, 0, tmpC.copy(c).multiplyScalar(0.35 * a)); }
        else put(m, x, y, z, s, s, s, r * 0.8, r, r * 0.6, c);
      }
    }

    /* ------------------------------------------------------------------ */
    /* Feelings                                                            */
    /* ------------------------------------------------------------------ */
    const E = { mood: 1, open: 0, joy: 0, top: 0, bot: 0, slant: 0, lx: 0, ly: 0, pupil: 1, shade: 0, squash: 0, vq: 0, brow: 0, wander: 0, wx: 0, wy: 0, lastJoy: 0, lastOuch: 0 };
    function drawFace(S, look, dt, t) {
      const hot = smooth(1.55, 1.9, S.temp), joy = S.joy > 0 ? 1 : 0;
      const mood = joy ? 1 : clamp((1.62 - S.temp) / 0.2, -1, 1);
      if (S.joy > E.lastJoy + 0.05) E.vq += 1.5;
      if (S.ouch > E.lastOuch + 0.05) E.vq -= 1.9;
      E.lastJoy = S.joy; E.lastOuch = S.ouch;
      E.vq += (-E.squash * 190 - E.vq * 9) * dt; E.squash = clamp(E.squash + E.vq * dt, -0.12, 0.12);
      E.mood = ease(E.mood, mood, 9, dt);
      const pant = S.temp > 1.82 && !joy ? 0.42 + 0.2 * Math.sin(t * 9) : 0;
      E.open = ease(E.open, S.ouch > 0 ? 0.6 : joy ? 0.95 : pant || (S.temp < 1.3 ? 0.42 : 0), 13, dt);
      E.joy = ease(E.joy, S.joy > 0.25 ? 1 : 0, 16, dt);
      const blink = S.blink > 0 ? 1 : 0;
      E.top = blink ? ease(E.top, 0.98, 60, dt) : ease(E.top, S.ouch > 0 ? 0.0 : 0.13 + 0.22 * hot, 22, dt);
      E.bot = ease(E.bot, E.joy > 0.5 ? 1 : S.ouch > 0 ? 0 : 0.10 + 0.16 * clamp(mood, 0, 1), 18, dt);
      E.slant = ease(E.slant, mood < 0 ? -mood * 0.55 : 0, 8, dt);
      E.pupil = ease(E.pupil, S.ouch > 0 ? 0.62 : joy ? 1.18 : 1 - 0.22 * hot, 8, dt);
      // glance around on its own when nobody is pointing at anything
      E.wander -= dt; if (E.wander < 0) { E.wander = 1.4 + Math.random() * 2.4; E.wx = (Math.random() - 0.5) * 0.9; E.wy = (Math.random() - 0.5) * 0.6; }
      const lx = look.on ? look.x : E.wx, ly = look.on ? look.y : E.wy;
      E.lx = ease(E.lx, clamp(lx, -1, 1), 11, dt); E.ly = ease(E.ly, clamp(ly, -1, 1), 11, dt);
      eyes.forEach((m) => {
        const u = m.userData.u;
        u.uLook.value.set(E.lx * 0.34 - m.userData.side * 0.05, E.ly * 0.32);
        u.uTop.value = Math.max(E.top, E.joy * 0.34); u.uBot.value = lerp(E.bot, 1.02, E.joy); u.uSlant.value = E.slant; u.uPupil.value = E.pupil;
        if (E.joy > 0.6) u.uTop.value = 0.98;
        const pop = S.ouch > 0 ? 1.1 : 1;
        m.scale.set(EYE * pop, EYE * 1.16 * pop, EYE * 0.56);
      });
      E.brow = ease(E.brow, S.ouch > 0 ? 0.6 : joy ? 0.75 : mood < 0 ? 0.15 : 0.3, 10, dt);
      brows.forEach((b, i) => {
        const s = i ? 1 : -1, y = 0.335 + E.brow * 0.07, x = s * 0.30;
        b.position.set(x, y, Math.sqrt(1.1 - x * x - y * y)); b.rotation.set(-0.35, s * 0.3, s * (-E.slant * 0.72 - 0.06));
      });
      F.uMood.value = E.mood; F.uOpen.value = clamp(E.open, 0, 1); F.uBlush.value = 0.35 + 0.65 * clamp(E.mood, 0, 1) + hot * 0.7; F.uFever.value = hot;
      sweat.forEach((m, i) => {
        const on = smooth(1.5 + i * 0.18, 1.64 + i * 0.18, S.temp), ph = (t * 0.42 + i * 0.5) % 1, s = (i ? -1 : 1), y = 0.52 - ph * 0.62, x = s * (0.6 + 0.09 * Math.sin(ph * 3));
        m.visible = on > 0.02; m.position.set(x, y, Math.sqrt(Math.max(0.02, 1.2 - x * x - y * y))); m.scale.setScalar(0.06 * on * Math.sin(Math.min(1, ph * 1.15) * PI) + 0.0001);
      });
      const want = S.shades > 0 ? 1 : 0; E.shade = ease(E.shade, want, want ? 7 : 9, dt);
      shades.visible = E.shade > 0.01;
      shades.position.set(0, 0.1 + (1 - E.shade) * 1.6, 1.14 + (1 - E.shade) * 0.3); shades.rotation.z = (1 - E.shade) * 0.8; shades.scale.setScalar(1.02);
      face.rotation.set(E.ly * -0.05, E.lx * 0.07, Math.sin(t * 0.9) * 0.025 + (joy ? Math.sin(t * 13) * 0.035 : 0) - E.lx * 0.02);
      const breathe = Math.sin(t * (1.5 + hot * 4.5)) * (0.004 + hot * 0.005);
      body.scale.set(1 + E.squash * 0.6 - breathe * 0.4, 1 - E.squash * 0.8 + breathe, 1);
    }

    /* ------------------------------------------------------------------ */
    /* Post-processing: HDR → bloom → haze, grade and tone mapping         */
    /* ------------------------------------------------------------------ */
    const fsScene = new T.Scene(), fsCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const fsTri = new T.BufferGeometry(); fsTri.setAttribute("position", new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const fsMesh = new T.Mesh(fsTri); fsMesh.frustumCulled = false; fsScene.add(fsMesh);
    const fsV = "varying vec2 v; void main(){ v=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }";
    const pass = (frag, uniforms, blend) => new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms, vertexShader: fsV, fragmentShader: "varying vec2 v; " + frag, ...(blend ? { transparent: true, ...ADD } : {}) });
    const downM = pass("uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(vec2 o){ vec3 c=min(texture2D(t,v+o*px).rgb,vec3(24.)); if(first>.5){ float l=max(c.r,max(c.g,c.b)); float k=max(l-.92,0.); k=k*k/(k+.35); c*=k/max(l,1e-4);} return c; } void main(){ vec3 c=s(vec2(0.))*4.+s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)); if(any(isnan(c))) c=vec3(0.); gl_FragColor=vec4(c/8.,1.); }", { t: { value: null }, px: { value: new T.Vector2() }, first: { value: 0 } });
    const upM = pass("uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c=texture2D(t,v+vec2(-2.,0.)*px).rgb+texture2D(t,v+vec2(2.,0.)*px).rgb+texture2D(t,v+vec2(0.,2.)*px).rgb+texture2D(t,v+vec2(0.,-2.)*px).rgb+2.*(texture2D(t,v+vec2(-1.,1.)*px).rgb+texture2D(t,v+vec2(1.,1.)*px).rgb+texture2D(t,v+vec2(1.,-1.)*px).rgb+texture2D(t,v+vec2(-1.,-1.)*px).rgb); gl_FragColor=vec4(c/12.*k,1.); }", { t: { value: null }, px: { value: new T.Vector2() }, k: { value: 1 } }, true);
    const outM = pass(`uniform sampler2D t,b; uniform float uBloom,uTime,uHeat,uCool,uAlpha,uFlash; uniform vec2 uHalf,uCenter; ${NOISE}
      vec3 neutral(vec3 c){ const float s=.76,d=.15; float x=min(c.r,min(c.g,c.b)); float o=x<.08?x-6.25*x*x:.04; c-=o; float p=max(c.r,max(c.g,c.b)); if(p<s) return c; float q=1.-s; float n=1.-q*q/(p+q-s); c*=n/p; float g=1.-1./(d*(p-n)+1.); return mix(c,vec3(n),g); }
      void main(){ vec2 P=(v*2.-1.)*uHalf+uCenter; float r=length(P); vec2 u=v;
        // heat shimmer rising off the planet
        float hz=uHeat*uHeat*smoothstep(1.02,1.2,r)*smoothstep(2.6,1.2,r); if(hz>.001){ u+=(vec2(vnoise(vec3(P*vec2(5.,3.)-vec2(0.,uTime*1.5),uTime*.8)),vnoise(vec3(P*vec2(5.,3.)-vec2(9.,uTime*1.5),uTime*.8+4.)))-.5)*.012*hz/uHalf.y; }
        vec4 s=texture2D(t,u); vec3 bl=uBloom>0.?texture2D(b,u).rgb*uBloom:vec3(0.); vec3 c=s.rgb+bl;
        c*=1.08; c+=vec3(.6,.95,1.)*uFlash;
        if(uAlpha<.5){ float vg=dot((v-.5)*vec2(1.,1.05),(v-.5)*vec2(1.,1.05)); c*=1.-.62*smoothstep(.10,.62,vg); }
        c=neutral(max(c,0.)); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.10);
        c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c)); c+=(h12(gl_FragCoord.xy+fract(uTime)*61.)-.5)/160.;
        gl_FragColor=vec4(c,uAlpha>.5?clamp(s.a,0.,1.):1.); }`,
      { t: { value: null }, b: { value: null }, uBloom: { value: 0.8 }, uAlpha: { value: opts.transparent ? 1 : 0 }, uTime: U.uTime, uHeat: U.uHeat, uCool: U.uCool, uHalf: U.uHalf, uCenter: U.uCenter, uFlash: U.uFlash });
    const softPass = pass(softM.frag, softM.uniforms);
    if (opts.transparent) { outM.transparent = true; outM.blending = T.CustomBlending; outM.blendSrc = T.OneFactor; outM.blendDst = T.OneMinusSrcAlphaFactor; }
    const blit = (m, target) => { fsMesh.material = m; renderer.setRenderTarget(target); renderer.render(fsScene, fsCam); };
    let rt = null, chain = [], softRT = null, frameNo = 0;

    /* ------------------------------------------------------------------ */
    /* Sizing and quality                                                  */
    /* ------------------------------------------------------------------ */
    let geoInfo = { W: 1, H: 1, CX: 0, CY: 0, R: 100, ITEM: 30, MOL_R: 8 }, tier = 0, auto = true;
    const forced = /[?&]q=([0-4])/.exec(location.search);
    const coarse = matchMedia("(pointer: coarse)").matches;
    let saved = null; try { saved = sessionStorage.getItem("coolit.tier"); } catch (e) {}
    tier = forced ? +forced[1] : saved != null ? clamp(+saved || 0, 0, 4) : coarse ? 1 : 0;
    if (forced) auto = false;
    else {
      // No graphics chip at all? Start at the bottom instead of stuttering down to it.
      const gl = renderer.getContext(), info = gl.getExtension("WEBGL_debug_renderer_info");
      if (/swiftshader|llvmpipe|software|basic render/i.test(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "")) tier = TIERS.length - 1;
    }

    function applySize() {
      const q = TIERS[tier], dpr = Math.min(window.devicePixelRatio || 1, q.dpr);
      const w = Math.max(2, Math.round(geoInfo.W * dpr)), h = Math.max(2, Math.round(geoInfo.H * dpr));
      renderer.setPixelRatio(1); renderer.setSize(w, h, false);
      if (rt) rt.dispose(); chain.forEach((c) => c.dispose());
      rt = new T.WebGLRenderTarget(w, h, { type: HDR, samples: q.msaa, depthBuffer: true });
      if (softRT) softRT.dispose();
      const sk = Math.min(1, 420 / Math.max(geoInfo.W, geoInfo.H));
      softRT = new T.WebGLRenderTarget(Math.max(2, Math.round(geoInfo.W * sk)), Math.max(2, Math.round(geoInfo.H * sk)), { type: HDR, depthBuffer: false });
      softTex.value = softRT.texture;
      frameNo = 0;
      chain = [];
      let cw = w, ch = h;
      for (let i = 0; i < q.bloom; i++) { cw = Math.max(2, cw >> 1); ch = Math.max(2, ch >> 1); chain.push(new T.WebGLRenderTarget(cw, ch, { type: HDR, depthBuffer: false })); }
      key.castShadow = q.shadow > 0;
      if (q.shadow && key.shadow.mapSize.x !== q.shadow) { key.shadow.mapSize.set(q.shadow, q.shadow); if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; } }
    }
    function resize(info) { geoInfo = Object.assign({}, geoInfo, info); applySize(); }

    // Watch real frame times and step quality down when they slip.
    let acc = 0, frames = 0, grace = 1.2, bad = 0, stalls = 0, trial = null;
    function setTier(t, keep) {
      tier = clamp(t, 0, TIERS.length - 1); grace = 0.6; applySize();
      if (keep) { try { sessionStorage.setItem("coolit.tier", tier); } catch (e) {} }
    }
    function watch(raw) {
      if (!auto || document.hidden) return;
      if (raw > 0.4) { if (++stalls < 3) return; } else stalls = 0; // one long frame is a hiccup, three are a slow device
      if (grace > 0) { grace -= raw; acc = 0; frames = 0; return; }
      acc += raw; frames++;
      if (acc < 0.9) return;
      const ms = (acc / frames) * 1000; acc = 0; frames = 0;
      if (trial && ms > trial.ms * 0.92 && trial.ms < 40) {
        // Dropping quality changed nothing, so the browser itself is capping the frame rate
        // (a phone in low power mode, say). Put the picture back and leave it alone.
        setTier(trial.from, true); trial = null; auto = false; return;
      }
      trial = null;
      if (ms > 24 && tier < TIERS.length - 1) { trial = { from: tier, ms }; setTier(tier + (ms > 110 ? 3 : ms > 45 ? 2 : 1), true); }
      else if (ms > 60 && tier === TIERS.length - 1) { if (++bad >= 3 && opts.onHopeless) { auto = false; opts.onHopeless(); } }
      else bad = 0;
    }

    /* ------------------------------------------------------------------ */
    /* Frame                                                               */
    /* ------------------------------------------------------------------ */
    const lookOut = { on: false, x: 0, y: 0 };
    let heat = 0, cool = 0;
    function render(S, view, dt, raw) {
      watch(raw == null ? dt : raw);
      const g = geoInfo, t = S.t, zoom = view.zoom, R = g.R * zoom, cx = g.CX + view.x, cy = g.CY + view.y;
      // positions in game pixels → world units
      const map = { R: g.R, x: (px) => (px - g.CX) / g.R, y: (py) => -(py - g.CY) / g.R };

      heat = ease(heat, smooth(1.38, 1.95, S.temp), 3, dt); cool = ease(cool, 1 - smooth(1.12, 1.36, S.temp), 2, dt);
      U.uTime.value = t; U.uHeat.value = heat; U.uCool.value = cool; U.uIce.value = clamp((2.02 - S.temp) / 0.85, 0, 1);
      M.flameU.uTime.value = t;
      key.color.copy(COL.keyCool).lerp(COL.keyHot, heat); rim.color.copy(COL.rimCool).lerp(COL.rimHot, heat); rim.intensity = 2.4 + heat * 2;
      fill.color.copy(COL.skyCool).lerp(COL.skyHot, heat); M.shared.uRim.value.copy(rim.color);
      cloudMat.color.setRGB(1, 1 - heat * 0.22, 1 - heat * 0.36); cloudMat.emissiveIntensity = 0.16 * (1 - heat);

      // window-into-a-diorama parallax: the frustum is skewed so z = 0 never moves on screen
      const pX = view.px || 0, pY = view.py || 0;
      eye.x = ease(eye.x, pX * 0.75, 4, dt); eye.y = ease(eye.y, pY * 0.5, 4, dt);
      const shX = S.shake > 0 && !view.still ? (Math.random() - 0.5) * S.shake / R : 0, shY = S.shake > 0 && !view.still ? (Math.random() - 0.5) * S.shake / R : 0;
      const l = -cx / R + shX, r = (g.W - cx) / R + shX, top = cy / R + shY, bot = -(g.H - cy) / R + shY;
      const n = camera.near, k = n / CAM_D;
      camera.position.set(eye.x, eye.y, CAM_D);
      camera.projectionMatrix.makePerspective((l - eye.x) * k, (r - eye.x) * k, (top - eye.y) * k, (bot - eye.y) * k, n, camera.far);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      U.uHalf.value.set((r - l) / 2, (top - bot) / 2); U.uCenter.value.set((r + l) / 2, (top + bot) / 2); U.uPar.value.set(eye.x, eye.y);
      U.uSun.value.set(Math.min(r * 0.80, 2.9), Math.min(top * 0.62, 1.55));

      roll.rotation.z = -S.rot; spin.rotation.y = 4.45 + t * 0.045; // opens on Africa and Europe cloudSpin.rotation.y = t * 0.075;
      const cs = 1 - heat * 0.45;
      if (!clouds.userData.set || Math.abs(clouds.userData.cs - cs) > 0.02) {
        cloudList.forEach((c, i) => { const y = Math.sin(c.lat), q = Math.cos(c.lat); dummy.position.set(Math.cos(c.lon) * q, y, Math.sin(c.lon) * q).multiplyScalar(c.h); dummy.rotation.set(0, 0, 0); const s = c.s * (heat > 0.5 && c.c % 3 === 0 ? cs * 0.6 : cs); dummy.scale.set(s, s * 0.8, s); dummy.updateMatrix(); clouds.setMatrixAt(i, dummy.matrix); });
        clouds.instanceMatrix.needsUpdate = true; clouds.userData.set = true; clouds.userData.cs = cs;
      }

      const dyn = [glow, rings, atoms, faces, signs, P.star, P.leaf, P.orb, P.cube, P.drop, P.puff];
      dyn.forEach((m) => { m.count = 0; });
      const item = g.ITEM / g.R;
      drawPlots(S, item, dt, t);
      // firelight, villain windows and construction signs
      for (let i = 0; i < S.slots.length; i++) {
        const sl = S.slots[i]; if (sl.type !== "fire" && sl.type !== "build" && sl.type !== "coal") continue;
        const a = (i / S.slots.length) * TAU + S.rot - PI / 2, ux = Math.cos(a), uy = -Math.sin(a);
        if (sl.type === "fire") { const f = 0.5 + 0.09 * Math.sin(t * 17 + i * 3); put(glow, ux * (1 + item * 0.45), uy * (1 + item * 0.45), -0.2, f, f, 1, 0, 0, 0, tmpC.setRGB(1.1, 0.27, 0.03)); }
        else if (sl.type === "coal") put(glow, ux * (1 + item * 0.3), uy * (1 + item * 0.3), 0.12, 0.17, 0.17, 1, 0, 0, 0, tmpC.setRGB(0.5, 0.22, 0.03));
        else { const d = 1 + item * (1.62 + 0.07 * Math.sin(t * 8)), q = item * 0.36 * (1 + 0.08 * Math.sin(t * 8)); put(signs, ux * d, uy * d, 0.35, q, q, 1, 0, 0, 0, tmpC.setRGB(clamp(sl.t / S.buildTime, 0, 1), 0, 0)); }
      }
      drawMols(S, map, g.MOL_R, t);
      drawParts(S, map);
      drawPups(S, map, dt, t);
      drawTrail(S.trail || [], map);
      dyn.forEach(flush);
      if (view.look) { lookOut.on = true; lookOut.x = view.look.x; lookOut.y = view.look.y; } else lookOut.on = false;
      drawFace(S, lookOut, dt, t);
      const ra = clamp((S.rainT || 0) / 1.5, 0, 1); rain.visible = ra > 0; rainU.uA.value = ra;
      U.uFlash.value = ease(U.uFlash.value, 0, 7, dt); if (S.flash && !view.still) { U.uFlash.value = Math.max(U.uFlash.value, S.flash); S.flash = 0; }

      if (sky.visible && (view.moving || frameNo % 2 === 0)) blit(softPass, softRT);
      frameNo++;
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, camera);
      const q = TIERS[tier];
      renderer.shadowMap.autoUpdate = false; // the full-screen passes below need no shadows
      if (q.bloom) {
        for (let i = 0; i < chain.length; i++) { const src = i ? chain[i - 1] : rt; downM.uniforms.t.value = src.texture; downM.uniforms.px.value.set(1 / src.width, 1 / src.height); downM.uniforms.first.value = i ? 0 : 1; blit(downM, chain[i]); }
        renderer.autoClear = false;
        for (let i = chain.length - 1; i > 0; i--) { upM.uniforms.t.value = chain[i].texture; upM.uniforms.px.value.set(0.5 / chain[i].width, 0.5 / chain[i].height); upM.uniforms.k.value = 0.85; blit(upM, chain[i - 1]); }
        renderer.autoClear = true;
      }
      outM.uniforms.t.value = rt.texture; outM.uniforms.b.value = chain[0] ? chain[0].texture : null; outM.uniforms.uBloom.value = q.bloom ? 0.34 : 0;
      blit(outM, null);
      renderer.shadowMap.autoUpdate = true;
    }

    function dispose() { renderer.dispose(); if (rt) rt.dispose(); if (softRT) softRT.dispose(); chain.forEach((c) => c.dispose()); }
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); if (opts.onHopeless) opts.onHopeless(); });
    /** Jump straight to the mood a state implies instead of easing into it. */
    function settle(S) { heat = smooth(1.38, 1.95, S.temp); cool = 1 - smooth(1.12, 1.36, S.temp); }
    return { resize, render, dispose, settle, get tier() { return tier; }, scene, renderer };
  }

  /** A tiny photo studio, baked into an environment map for glossy highlights. */
  function studioEnv(renderer) {
    const s = new T.Scene();
    s.add(new T.Mesh(new T.SphereGeometry(20, 32, 16), new T.ShaderMaterial({
      side: T.BackSide,
      vertexShader: "varying vec3 v; void main(){ v=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: "varying vec3 v; void main(){ float y=v.y*.5+.5; gl_FragColor=vec4(mix(vec3(.10,.06,.20),mix(vec3(.18,.26,.5),vec3(.5,.72,1.),smoothstep(.45,1.,y)),smoothstep(0.,.5,y)),1.); }",
    })));
    const panel = (w, h, x, y, z, c, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
    panel(7, 5, -7, 8, 7, "#fff3e0", 9);
    panel(3, 9, 10, 2, 1, "#8fdcff", 4);
    panel(10, 2, 0, -9, 5, "#ff9ec4", 1.2);
    const g = new T.PMREMGenerator(renderer);
    const tex = g.fromScene(s, 0.03).texture;
    g.dispose();
    return tex;
  }

  /** Unpack the two grayscale images into one RGBA map: coast, height, plants, lights. */
  function loadEarth(done) {
    const D = window.EARTH_DATA; if (!D) return;
    const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
    Promise.all([load(D.coast), load(D.maps)]).then(([a, b]) => {
      const W = 1024, H = 512, c = document.createElement("canvas"); c.width = W; c.height = H;
      const x = c.getContext("2d", { willReadFrequently: true }), out = new Uint8Array(W * H * 4);
      const take = (ch, img, sx, sy, sw, sh) => { x.drawImage(img, sx, sy, sw, sh, 0, 0, W, H); const d = x.getImageData(0, 0, W, H).data; for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) out[((H - 1 - y) * W + i) * 4 + ch] = d[(y * W + i) * 4]; };
      take(0, a, 0, 0, W, H); take(1, b, 0, 512, 512, 256); take(2, b, 512, 512, 512, 256); take(3, b, 0, 0, W, H);
      const t = new T.DataTexture(out, W, H, T.RGBAFormat, T.UnsignedByteType);
      t.wrapS = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearFilter; t.needsUpdate = true;
      done(t);
    }).catch(() => {});
  }

  window.World3D = { create, studioEnv };
})();
