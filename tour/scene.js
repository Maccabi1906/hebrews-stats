/*
 * The Hebrews Data Museum: the WebGL world behind the tour.
 * Look: "Sports Intelligence Platform" (css/ix-tokens.css): graphite hall, cyan data lines and light rings,
 * lime for highlights, results as win = lime / draw = neutral / loss = red, a radar grid floor with sweeps.
 * Builds the corridor (subtle mirror floor under a radar grid, light rings, data lines, haze, particles) and the exhibits of the
 * five halls along -Z from window.MUSEUM. The camera follows museum:progress along a damped spline;
 * museum:focus moves it to a player panel; a click on a panel dispatches museum:select.
 * Halls (world z, camera travels toward -z): 0 entrance 14..-30, 1 match day -30..-76, 2 squad -76..-112,
 * 3 trophy room -112..-152, 4 coach's office -152..-192.
 */
import * as THREE from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/loaders/GLTFLoader.js';
import { RoomEnvironment } from '../vendor/three/environments/RoomEnvironment.js';
import { Reflector } from '../vendor/three/objects/Reflector.js';

const doc = document;
const root = doc.documentElement;
const canvas = doc.getElementById('world');

/* ---------- capabilities ---------- */
function webglOk() {
  try {
    const c = doc.createElement('canvas');
    return !!(window.WebGL2RenderingContext && c.getContext('webgl2')) || !!c.getContext('webgl');
  } catch { return false; }
}

if (!canvas || !webglOk()) {
  root.classList.add('no-webgl');
} else {
  try { start(); } catch (err) {
    root.classList.add('no-webgl');
    console.warn('[scene] WebGL world disabled:', err && err.message);
  }
}

function start() {
  const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mqFine = window.matchMedia('(hover: hover) and (pointer: fine)');
  const isMobile = window.matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 768;
  let reduced = mqReduce.matches;
  // DPR per quality tier (2 / 1 / 0). Phones are DPR 3: 2 keeps edges and labels crisp, MSAA handles the rest.
  const DPR_TIERS = isMobile ? [1, 1.5, 2] : [1, 1.5, 1.75];

  /* ---------- palette (css/ix-tokens.css) ---------- */
  const C = {
    bg: new THREE.Color('#0a0c0f'),
    haze: new THREE.Color('#0d1014'),
    cyan: new THREE.Color('#22d3ee'),
    cyan2: new THREE.Color('#67e8f9'),
    lime: new THREE.Color('#a3e635'),
    lime2: new THREE.Color('#bef264'),
    ice: new THREE.Color('#dff7ff'), // the white of a light ring
    win: new THREE.Color('#a3e635'),
    draw: new THREE.Color('#94a3b8'),
    loss: new THREE.Color('#f2777a'),
  };
  const CSS = { text: '#e6ebf1', text2: '#a3adba', text3: '#808b99', cyan: '#22d3ee', cyan2: '#67e8f9', lime: '#a3e635', lime2: '#bef264', line: 'rgba(148,163,184,0.28)' };
  const hot = (c, k) => c.clone().multiplyScalar(k);

  /* ---------- renderer ---------- */
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false });
  } catch (err) {
    root.classList.add('no-webgl');
    return;
  }
  renderer.setClearColor(C.bg, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Neutral (Khronos PBR) keeps the token hues: ACES pushed cyan to teal and lime to yellow.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  const MAX_ANISO = Math.min(renderer.capabilities.getMaxAnisotropy(), 16);
  renderer.shadowMap.enabled = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); running = false; }, false);
  canvas.addEventListener('webglcontextrestored', () => { requestFrames(2); wake(); }, false);

  const scene = new THREE.Scene();
  scene.background = C.bg.clone();
  const FOG_DENSITY = 0.03;
  scene.fog = new THREE.FogExp2(C.haze, FOG_DENSITY);

  const camera = new THREE.PerspectiveCamera(55, 1, 0.08, 120);

  /* Environment for rich metals: the neutral room, dimmed per material. */
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  scene.environment = envTex;

  /* ---------- loading (museum:loading) ---------- */
  const emit = (name, detail) => doc.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
  const manager = new THREE.LoadingManager();
  let loadingDone = false;
  manager.onProgress = (_url, loaded, total) => { if (!loadingDone) emit('museum:loading', { p: total ? Math.min(1, loaded / total) : 1 }); requestFrames(3); };
  manager.onLoad = () => { loadingDone = true; emit('museum:loading', { p: 1 }); requestFrames(3); };
  manager.onError = () => {};
  emit('museum:loading', { p: 0 });

  const texLoader = new THREE.TextureLoader(manager);
  const imgLoader = new THREE.ImageLoader(manager);
  const gltfLoader = new GLTFLoader(manager);
  const here = (p) => new URL(p, import.meta.url).href;
  const loadImage = (url) => new Promise((res) => {
    if (!url) { res(null); return; }
    imgLoader.load(url, res, undefined, () => res(null));
  });
  const loadTex = (url) => new Promise((res) => {
    texLoader.load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; res(t); }, undefined, () => res(null));
  });
  const loadGlb = (url) => new Promise((res) => {
    gltfLoader.load(url, (g) => res(g.scene), undefined, () => res(null));
  });

  /* ---------- shared shaders ---------- */
  const fogUniform = { value: FOG_DENSITY };
  const timeUniform = { value: 0 };

  /* Additive glow: radial disc, vertical beam or floor streak; per-instance color, manual exp fog. */
  function glowMaterial(shape, intensity = 1, side = THREE.DoubleSide) {
    return new THREE.ShaderMaterial({
      uniforms: { uFog: fogUniform, uTime: timeUniform, uIntensity: { value: intensity }, uColor: { value: new THREE.Color(1, 1, 1) } },
      defines: { SHAPE: shape },
      vertexShader: /* glsl */`
        varying vec2 vUv; varying vec3 vColor; varying float vDepth; varying float vFacing;
        void main(){
          vUv = uv;
          #ifdef USE_INSTANCING_COLOR
            vColor = instanceColor;
          #else
            vColor = vec3(1.0);
          #endif
          vec4 wp = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
          #endif
          vec4 mv = modelViewMatrix * wp;
          vDepth = -mv.z;
          vec3 n;
          #ifdef USE_INSTANCING
            n = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
          #else
            n = normalize(mat3(modelViewMatrix) * normal);
          #endif
          vFacing = abs(dot(n, normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform float uFog; uniform float uTime; uniform float uIntensity; uniform vec3 uColor;
        varying vec2 vUv; varying vec3 vColor; varying float vDepth; varying float vFacing;
        void main(){
          float a;
          #if SHAPE == 0
            float d = length(vUv - 0.5) * 2.0;
            a = pow(clamp(1.0 - d, 0.0, 1.0), 2.2);
          #elif SHAPE == 1
            float edge = pow(1.0 - vFacing, 2.4);
            a = pow(vUv.y, 2.6) * (0.08 + edge) * 0.6;
          #elif SHAPE == 2
            vec2 q = (vUv - 0.5) * vec2(2.0, 2.0);
            a = pow(clamp(1.0 - abs(q.x), 0.0, 1.0), 3.0) * pow(clamp(1.0 - abs(q.y), 0.0, 1.0), 1.5);
          #else
            float side = pow(clamp(1.0 - abs(vUv.x - 0.5) * 2.0, 0.0, 1.0), 1.5);
            a = side * pow(vUv.y, 0.8) * (0.85 + 0.15 * sin(uTime * 1.7 + vUv.y * 12.0));
          #endif
          float fog = exp(-uFog * uFog * vDepth * vDepth);
          gl_FragColor = vec4(vColor * uColor * a * uIntensity * fog, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side,
    });
  }

  /* Holographic portrait: fine scanlines, a rolling band, a cyan hairline rim (lime when hovered or focused),
     view-angle fresnel, a rare glitch. uAccent tints the rim of a highlighted exhibit (the standout) lime. */
  function holoMaterial(texture, seed) {
    return new THREE.ShaderMaterial({
      uniforms: {
        map: { value: texture }, uTime: timeUniform, uFog: fogUniform,
        uHover: { value: 0 }, uSeed: { value: seed }, uOpacity: { value: 0 }, uAccent: { value: 0 },
      },
      vertexShader: /* glsl */`
        varying vec2 vUv; varying float vFacing; varying float vDepth;
        void main(){
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec3 n = normalize(normalMatrix * normal);
          vFacing = abs(dot(n, normalize(-mv.xyz)));
          vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D map; uniform float uTime; uniform float uFog; uniform float uHover; uniform float uSeed; uniform float uOpacity; uniform float uAccent;
        varying vec2 vUv; varying float vFacing; varying float vDepth;
        float h(float n){ return fract(sin(n) * 43758.5453); }
        void main(){
          vec2 uv = vUv;
          float g = step(0.97, h(floor(uTime * 7.0) + uSeed * 13.0)) * step(uHover, 0.05);
          uv.x += g * 0.012 * sin(uv.y * 60.0 + uTime * 40.0);
          vec4 t = texture2D(map, uv);
          vec3 cyan = vec3(0.133, 0.827, 0.933);
          vec3 lime = vec3(0.639, 0.902, 0.208);
          // scanlines in screen space: one line per 3 device pixels, so they never alias into moire
          float scan = 0.94 + 0.06 * sin(gl_FragCoord.y * 2.0944);
          float band = smoothstep(0.06, 0.0, abs(fract(uv.y * 0.6 - uTime * 0.09 + uSeed) - 0.5));
          vec2 e = min(uv, 1.0 - uv) * vec2(1.4, 1.0);
          float m = min(e.x, e.y);
          float fw = max(fwidth(m), 1e-4);
          float rim = 1.0 - clamp(m / fw - 0.6, 0.0, 1.0);   // a crisp hairline at any distance
          float rimGlow = smoothstep(0.05, 0.0, m) * 0.35;
          float fres = pow(1.0 - vFacing, 2.0);
          vec3 rimCol = mix(cyan, lime, max(uHover, uAccent));
          vec3 col = t.rgb * scan * (1.0 + 0.18 * uHover);
          col += band * cyan * 0.06;
          col += (rim * 1.6 + rimGlow) * rimCol * (1.0 + 0.8 * uHover);
          col += fres * cyan * 0.22;
          float a = clamp(t.a * 0.97 + rim + rimGlow * 0.5 + band * 0.04, 0.0, 1.0);
          float fog = exp(-uFog * uFog * vDepth * vDepth);
          gl_FragColor = vec4(col * fog, a * uOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  /* ---------- the corridor ---------- */
  const Z_FRONT = 14, Z_BACK = -194, LEN = Z_FRONT - Z_BACK, HALF_W = 9, HEIGHT = 8.6;
  const zMid = (Z_FRONT + Z_BACK) / 2;

  const world = new THREE.Group();
  scene.add(world);

  /* Floor: a low-res mirror under a graphite radar grid. The grid is a shader (anti-aliased with fwidth, so it
     stays a clean hairline at any DPR): 1 m minor lines, 4 m major lines, range rings and a slow sweep around each
     exhibit, and a thin scan line that travels down the corridor. Partly transparent, so reflections stay subtle. */
  const floorGeo = new THREE.PlaneGeometry(HALF_W * 2, LEN);
  const reflector = new Reflector(floorGeo, {
    textureWidth: isMobile ? 512 : 1024,
    textureHeight: isMobile ? 512 : 1024,
    color: 0x7b8594,
    clipBias: 0.003,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set(0, 0, zMid);
  world.add(reflector);

  // Radar centres (x, z): crest, squad arc, trophy, coach. Set again once the exhibits are placed.
  const radarUniform = { value: [new THREE.Vector3(0, -14, 6.5), new THREE.Vector3(0, -96, 8.5), new THREE.Vector3(-0.2, -139, 6.0), new THREE.Vector3(0, -172, 5.5)] };
  const floorMat = new THREE.ShaderMaterial({
    uniforms: {
      uFog: fogUniform, uTime: timeUniform, uAlpha: { value: 0.84 },
      uBase: { value: new THREE.Color('#0b0e12') }, uCyan: { value: C.cyan.clone() }, uRadar: radarUniform,
      uZ: { value: new THREE.Vector2(Z_FRONT, LEN) },
    },
    vertexShader: /* glsl */`
      varying vec3 vW; varying float vDepth;
      void main(){
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vec4 mv = viewMatrix * w;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform float uFog; uniform float uTime; uniform float uAlpha; uniform vec3 uBase; uniform vec3 uCyan;
      uniform vec3 uRadar[4]; uniform vec2 uZ;
      varying vec3 vW; varying float vDepth;
      // anti-aliased grid line: 1 = on the line, about px pixels wide; fades out where the cells get sub-pixel
      float grid(vec2 p, float px){
        vec2 fw = max(fwidth(p), vec2(1e-4));
        vec2 d = abs(fract(p - 0.5) - 0.5) / fw;
        float l = 1.0 - clamp(min(d.x, d.y) - (px - 1.0) * 0.5, 0.0, 1.0);
        return l * (1.0 - smoothstep(0.18, 0.5, max(fw.x, fw.y)));
      }
      float ring(float r, float px){
        float fw = max(fwidth(r), 1e-4);
        float d = abs(fract(r - 0.5) - 0.5) / fw;
        return (1.0 - clamp(d - (px - 1.0) * 0.5, 0.0, 1.0)) * (1.0 - smoothstep(0.18, 0.5, fw));
      }
      void main(){
        vec2 p = vW.xz;
        float minor = grid(p, 1.0);
        float major = grid(p / 4.0, 1.4);
        float glow = minor * 0.035 + major * 0.11;
        // the walkway: two guide lines either side of the centre
        float fwx = max(fwidth(p.x), 1e-4);
        float guide = 1.0 - clamp(abs(abs(p.x) - 1.5) / fwx - 0.6, 0.0, 1.0);
        glow += guide * 0.28;
        for (int i = 0; i < 4; i++){
          vec2 q = p - uRadar[i].xy;
          float R = uRadar[i].z;
          float r = length(q);
          float inside = 1.0 - smoothstep(R - 0.05, R, r);
          // range rings every 1.5 m and a bright outer bezel with 10 degree ticks
          float rings = ring(r / 1.5, 1.0) * inside * 0.14;
          float fr = max(fwidth(r), 1e-4);
          float bezel = 1.0 - clamp(abs(r - R) / fr - 0.5, 0.0, 1.0);
          float ang = atan(q.y, q.x);
          float ta = ang / 0.17453;
          float td = abs(fract(ta - 0.5) - 0.5) / max(fwidth(ta), 1e-3);
          float tick = (1.0 - clamp(td - 0.5, 0.0, 1.0)) * step(R - 0.32, r) * inside;
          // the sweep: a wedge that fades behind the rotating arm
          float sw = fract((ang / 6.28318) + 0.5 - uTime * 0.07 - float(i) * 0.23);
          float wedge = pow(sw, 10.0) * inside * smoothstep(0.0, R, r);
          float arm = (1.0 - smoothstep(0.0, 0.012, 1.0 - sw)) * inside;
          glow += rings + bezel * 0.5 + tick * 0.22 + wedge * 0.07 + arm * 0.3;
        }
        // scan line travelling down the hall, with a short trail
        float zs = uZ.x - mod(uTime * 7.0, uZ.y + 40.0);
        float dz = vW.z - zs;
        float scan = (1.0 - smoothstep(0.0, 0.05, abs(dz))) * 0.45 + exp(-max(dz, 0.0) * 1.6) * step(0.0, dz) * 0.06;
        glow += scan * (1.0 - smoothstep(HALF_W_MINUS, HALF_W_LIMIT, abs(p.x)));
        float fog = exp(-uFog * uFog * vDepth * vDepth);
        vec3 col = uBase + uCyan * glow * fog;
        gl_FragColor = vec4(col, uAlpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    defines: { HALF_W_MINUS: (HALF_W - 3).toFixed(1), HALF_W_LIMIT: HALF_W.toFixed(1) },
    transparent: true, depthWrite: true,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.004, zMid);
  floor.renderOrder = -3;
  world.add(floor);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x101318, roughness: 0.6, metalness: 0.35, envMapIntensity: 0.12 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0x0a0c0f, roughness: 0.75, metalness: 0.3, envMapIntensity: 0.06 });
  {
    const wallGeo = new THREE.PlaneGeometry(LEN, HEIGHT);
    const left = new THREE.Mesh(wallGeo, wallMat);
    left.rotation.y = Math.PI / 2; left.position.set(-HALF_W, HEIGHT / 2, zMid);
    const right = new THREE.Mesh(wallGeo, wallMat);
    right.rotation.y = -Math.PI / 2; right.position.set(HALF_W, HEIGHT / 2, zMid);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, LEN), ceilMat);
    ceil.rotation.x = Math.PI / 2; ceil.position.set(0, HEIGHT, zMid);
    const endWall = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, HEIGHT), wallMat);
    endWall.position.set(0, HEIGHT / 2, Z_BACK);
    const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, HEIGHT), wallMat);
    frontWall.rotation.y = Math.PI; frontWall.position.set(0, HEIGHT / 2, Z_FRONT);
    world.add(left, right, ceil, endWall, frontWall);
  }

  const dummy = new THREE.Object3D();
  function instanced(geo, mat, items, colorOf) {
    const mesh = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, i) => {
      dummy.position.set(it.x || 0, it.y || 0, it.z || 0);
      dummy.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
      dummy.scale.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (colorOf) mesh.setColorAt(i, colorOf(it, i));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false; // spread along the whole corridor
    // Instanced meshes sit at the origin, so depth sorting can't place them; transparent ones draw
    // before the holograms and labels (renderOrder), after the floor.
    if (mat.transparent) mesh.renderOrder = -1;
    return mesh;
  }

  /* Light rings overhead: a thin ice-white tube with a cyan halo ring, a graphite housing, a faint cool shaft
     and a soft pool on the floor. Precise, not gaudy. */
  const RING_Z = [];
  for (let z = -2; z > Z_BACK + 6; z -= 12) RING_Z.push(z);
  const RING_Y = 7.1, RING_R = 3.0;
  {
    const ringItems = RING_Z.map((z) => ({ y: RING_Y, z, rx: Math.PI / 2 }));
    world.add(instanced(new THREE.TorusGeometry(RING_R, 0.035, 12, 160), new THREE.MeshBasicMaterial({ color: hot(C.ice, 2.4), fog: true }), ringItems));
    world.add(instanced(new THREE.TorusGeometry(RING_R - 0.16, 0.012, 8, 160), new THREE.MeshBasicMaterial({ color: hot(C.cyan, 2.0), fog: true }), ringItems.map((r) => ({ ...r, y: RING_Y - 0.04 }))));
    world.add(instanced(new THREE.TorusGeometry(RING_R + 0.05, 0.2, 10, 96), new THREE.MeshStandardMaterial({ color: 0x151a21, metalness: 1, roughness: 0.32, envMapIntensity: 0.7 }), ringItems.map((r) => ({ ...r, y: RING_Y + 0.11, sz: 0.55 }))));
    const shaftGeo = new THREE.CylinderGeometry(RING_R, RING_R + 0.9, RING_Y, 64, 1, true);
    world.add(instanced(shaftGeo, glowMaterial(1, 0.045), RING_Z.map((z) => ({ y: RING_Y / 2, z })), () => C.cyan2.clone()));
    world.add(instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(0, 0.12), RING_Z.map((z) => ({ y: 0.02, z, rx: -Math.PI / 2, sx: 7.5, sy: 7.5 })), () => C.ice.clone()));
  }

  /* Wall columns with hairline cyan seams, data panels (glass with a cyan frame and tick rulers) between them. */
  const COL_Z = [];
  for (let z = 8; z > Z_BACK + 2; z -= 9) COL_Z.push(z);
  {
    const cols = [];
    const seams = [];
    COL_Z.forEach((z) => {
      for (const s of [-1, 1]) {
        cols.push({ x: s * (HALF_W - 0.45), y: HEIGHT / 2, z, sx: 0.9, sy: HEIGHT, sz: 1.1 });
        seams.push({ x: s * (HALF_W - 0.905), y: HEIGHT / 2, z: z + 0.42, sx: 0.015, sy: HEIGHT, sz: 0.015 });
        seams.push({ x: s * (HALF_W - 0.905), y: HEIGHT / 2, z: z - 0.42, sx: 0.015, sy: HEIGHT, sz: 0.015 });
      }
    });
    const box = new THREE.BoxGeometry(1, 1, 1);
    world.add(instanced(box, new THREE.MeshStandardMaterial({ color: 0x14181e, metalness: 0.85, roughness: 0.4, envMapIntensity: 0.35 }), cols));
    world.add(instanced(box, new THREE.MeshBasicMaterial({ color: hot(C.cyan, 1.3), fog: true }), seams));

    const glass = [];
    COL_Z.slice(0, -1).forEach((z, i) => {
      for (const s of [-1, 1]) glass.push({ x: s * (HALF_W - 0.15), y: 3.0, z: z - 4.5, ry: -s * Math.PI / 2, sx: 4.4, sy: 3.6, seed: (i * 0.37 + (s > 0 ? 0.5 : 0)) % 1 });
    });
    const glassMat = new THREE.ShaderMaterial({
      uniforms: { uFog: fogUniform, uTime: timeUniform, uCyan: { value: C.cyan.clone() } },
      vertexShader: /* glsl */`
        varying vec2 vUv; varying float vDepth; varying float vSeed;
        void main(){
          vUv = uv;
          vSeed = fract(instanceMatrix[3].z * 0.137 + instanceMatrix[3].x * 0.05);
          vec4 mv = modelViewMatrix * instanceMatrix * vec4(position,1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        uniform float uFog; uniform float uTime; uniform vec3 uCyan; varying vec2 vUv; varying float vDepth; varying float vSeed;
        float hair(float v, float at){ float fw = max(fwidth(v), 1e-4); return 1.0 - clamp(abs(v - at) / fw - 0.5, 0.0, 1.0); }
        void main(){
          vec2 u = vUv;
          // frame: hairline with brighter corner brackets
          float frame = max(max(hair(u.x, 0.004), hair(u.x, 0.996)), max(hair(u.y, 0.006), hair(u.y, 0.994)));
          float corner = (step(u.x, 0.06) + step(0.94, u.x)) * (step(u.y, 0.08) + step(0.92, u.y));
          // ruler ticks along the bottom edge
          float tx = u.x * 40.0;
          float tick = (1.0 - clamp(abs(fract(tx - 0.5) - 0.5) / max(fwidth(tx), 1e-3) - 0.5, 0.0, 1.0)) * step(u.y, 0.05) * step(0.012, u.y);
          // a faint chart line, like a readout on a wall screen
          float yv = 0.45 + 0.12 * sin(u.x * 9.0 + vSeed * 20.0) + 0.06 * sin(u.x * 23.0 + vSeed * 7.0);
          float chart = hair(u.y, yv) * step(0.08, u.x) * step(u.x, 0.92) * 0.5;
          float fill = 0.025 + 0.03 * (1.0 - u.y);
          float sweep = 0.04 * smoothstep(0.06, 0.0, abs(u.x - fract(uTime * 0.05 + vSeed)));
          vec3 col = uCyan * (fill * 0.6 + frame * 0.4 + corner * frame * 0.8 + tick * 0.3 + chart * 0.35 + sweep * 0.7);
          float fog = exp(-uFog * uFog * vDepth * vDepth);
          gl_FragColor = vec4(col * fog, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    world.add(instanced(new THREE.PlaneGeometry(1, 1), glassMat, glass));
  }

  /* Cyan data lines: ceiling edges, wall lines; one merged draw. The floor guides are drawn by the grid shader. */
  {
    const strips = [
      { x: -5.4, y: HEIGHT - 0.03, w: 0.025, h: 0.02 }, { x: 5.4, y: HEIGHT - 0.03, w: 0.025, h: 0.02 },
      { x: -HALF_W + 0.02, y: HEIGHT - 1.3, w: 0.02, h: 0.025 }, { x: HALF_W - 0.02, y: HEIGHT - 1.3, w: 0.02, h: 0.025 },
      { x: -HALF_W + 0.02, y: 0.35, w: 0.02, h: 0.02 }, { x: HALF_W - 0.02, y: 0.35, w: 0.02, h: 0.02 },
    ];
    const g = strips.map((s) => {
      const b = new THREE.BoxGeometry(s.w, s.h, LEN);
      b.translate(s.x, s.y, zMid);
      return b;
    });
    const merged = mergeBoxes(g);
    world.add(new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ color: hot(C.cyan, 1.1), fog: true })));
    // a soft cyan spill under the ceiling lines
    const spill = [];
    for (const x of [-5.4, 5.4]) spill.push({ x, y: HEIGHT - 0.12, z: zMid, rx: Math.PI / 2, sx: 0.9, sy: LEN });
    world.add(instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(2, 0.22), spill, () => C.cyan.clone()));
  }

  /* Merge non-indexed-safe box geometries (all indexed, same attributes) into one draw. */
  function mergeBoxes(list) {
    let vCount = 0, iCount = 0;
    list.forEach((g) => { vCount += g.attributes.position.count; iCount += g.index.count; });
    const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), uv = new Float32Array(vCount * 2);
    const idx = new Uint32Array(iCount);
    let vo = 0, io = 0;
    list.forEach((g) => {
      pos.set(g.attributes.position.array, vo * 3);
      nor.set(g.attributes.normal.array, vo * 3);
      uv.set(g.attributes.uv.array, vo * 2);
      const ix = g.index.array;
      for (let i = 0; i < ix.length; i++) idx[io + i] = ix[i] + vo;
      vo += g.attributes.position.count; io += ix.length;
      g.dispose();
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return out;
  }

  /* The exit: a thin cyan arch with cool light pouring through it at the end of the corridor. */
  {
    const archMat = new THREE.MeshBasicMaterial({ color: hot(C.cyan2, 2.0), fog: false });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.03, 10, 96, Math.PI), archMat);
    arch.position.set(0, 4.2, Z_BACK + 0.2);
    const legGeo = new THREE.BoxGeometry(0.06, 4.2, 0.06);
    const legL = new THREE.Mesh(legGeo, archMat); legL.position.set(-2.2, 2.1, Z_BACK + 0.2);
    const legR = new THREE.Mesh(legGeo, archMat); legR.position.set(2.2, 2.1, Z_BACK + 0.2);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 6.4), glowMaterial(3, 0.55));
    door.position.set(0, 3.2, Z_BACK + 0.1);
    door.material.uniforms.uColor.value.copy(C.cyan).lerp(C.ice, 0.4);
    world.add(arch, legL, legR, door);
  }

  /* ---------- pedestals (one instanced body, glowing tops, hairline rims; cyan, or lime for a highlight) ---------- */
  const pedestals = [];
  function addPedestal(x, z, r, h, accent = 'cyan', group = null) { pedestals.push({ x, z, r, h, accent, group }); return h; }
  // Decorative pedestals along the walls, as in the art direction.
  for (let z = 2; z > Z_BACK + 10; z -= 12) {
    if (z < -32 && z > -112) continue; // keep the match pillars and the squad arc clear
    if (z < -126 && z > -150) continue; // and the trophy room
    if (z < -158) continue; // and the coach's office
    for (const s of [-1, 1]) addPedestal(s * 6.3, z - 6, 0.95, 0.32);
  }
  const accentOf = (p, k = 1) => hot(C[p.accent] || C.cyan, k);

  let pedestalMeshes = null;
  function buildPedestals() {
    if (pedestalMeshes) pedestalMeshes.forEach((m) => { world.remove(m); m.geometry.dispose(); });
    const body = instanced(new THREE.CylinderGeometry(1, 1.03, 1, 64), new THREE.MeshStandardMaterial({ color: 0x161a20, metalness: 0.9, roughness: 0.3, envMapIntensity: 0.9 }),
      pedestals.map((p) => ({ x: p.x, y: p.h / 2, z: p.z, sx: p.r, sy: p.h, sz: p.r })));
    const rims = [];
    pedestals.forEach((p) => {
      rims.push({ x: p.x, y: p.h + 0.002, z: p.z, rx: Math.PI / 2, sx: p.r * 0.94, sy: p.r * 0.94, sz: 1, p, k: 1.8 });
      rims.push({ x: p.x, y: 0.02, z: p.z, rx: Math.PI / 2, sx: p.r * 1.18, sy: p.r * 1.18, sz: 1, p, k: 0.9 });
    });
    const rim = instanced(new THREE.TorusGeometry(1, 0.01, 4, 96), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true }), rims, (r) => accentOf(r.p, r.k));
    const tops = instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(0, 0.55),
      pedestals.map((p) => ({ x: p.x, y: p.h + 0.012, z: p.z, rx: -Math.PI / 2, sx: p.r * 1.9, sy: p.r * 1.9, p })), (it) => accentOf(it.p));
    const halo = instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(0, 0.16),
      pedestals.map((p) => ({ x: p.x, y: 0.03, z: p.z, rx: -Math.PI / 2, sx: p.r * 4.0, sy: p.r * 4.0, p })), (it) => accentOf(it.p));
    // a faint streak on the floor in front of each pedestal (the "wet" reflection of its glow)
    const streaks = instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(2, 0.1),
      pedestals.map((p) => ({ x: p.x, y: 0.025, z: p.z + p.r * 1.6, rx: -Math.PI / 2, sx: p.r * 0.9, sy: p.r * 4.0, p })), (it) => accentOf(it.p));
    pedestalMeshes = [body, rim, tops, halo, streaks];
    pedestalMeshes.forEach((m) => world.add(m));
  }
  buildPedestals();

  /* ---------- lights ---------- */
  scene.add(new THREE.HemisphereLight(0x5b6b80, 0x0a0c0f, 0.3));
  const camLight = new THREE.PointLight(0xcfe9ff, 20, 16, 1.6); // walks ahead of the visitor
  scene.add(camLight);
  const crestLight = new THREE.PointLight(0xfff6e0, 26, 14, 1.6); // near-white, so the crest keeps its own colours
  crestLight.position.set(0, 4.6, -12.5);
  const trophyLight = new THREE.PointLight(0xfff3d6, 30, 14, 1.6);
  trophyLight.position.set(-0.5, 4.4, -136);
  const cyanLight = new THREE.PointLight(C.cyan, 18, 22, 1.4);
  cyanLight.position.set(0, 3.0, -97);
  scene.add(crestLight, trophyLight, cyanLight);

  /* ---------- dust (one draw) ---------- */
  const DUST = isMobile ? 520 : 1100;
  const dust = (() => {
    const geo = new THREE.BufferGeometry();
    const p = new Float32Array(DUST * 3), s = new Float32Array(DUST);
    for (let i = 0; i < DUST; i++) {
      p[i * 3] = (Math.random() * 2 - 1) * (HALF_W - 0.6);
      p[i * 3 + 1] = 0.2 + Math.random() * (HEIGHT - 0.6);
      p[i * 3 + 2] = Z_FRONT - Math.random() * LEN;
      s[i] = Math.random();
    }
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(s, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: timeUniform, uFog: fogUniform, uPx: { value: 1 } },
      vertexShader: /* glsl */`
        attribute float seed; uniform float uTime; uniform float uPx; varying float vA; varying float vSeed;
        void main(){
          vec3 p = position;
          float t = uTime * (0.05 + seed * 0.08);
          p.x += sin(t * 6.2831 + seed * 40.0) * 0.35;
          p.y += sin(t * 4.0 + seed * 17.0) * 0.45;
          p.z += cos(t * 3.0 + seed * 9.0) * 0.35;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float d = -mv.z;
          gl_PointSize = uPx * (0.9 + seed * 1.6) * (8.0 / max(d, 0.5));
          vA = smoothstep(0.4, 2.0, d) * exp(-0.0016 * d * d) * (0.35 + 0.65 * fract(seed * 7.3));
          vSeed = seed;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying float vA; varying float vSeed;
        void main(){
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = pow(clamp(1.0 - d, 0.0, 1.0), 2.0) * vA;
          vec3 col = mix(vec3(0.85, 0.95, 1.0), vec3(0.13, 0.83, 0.93), step(0.55, vSeed));
          gl_FragColor = vec4(col * a * 0.6, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = -1;
    world.add(pts);
    return pts;
  })();

  /* ---------- canvas labels ----------
     Drawn large (a panel is 720x1008, a score callout 1024x640) with the site's fonts, then mipmapped with full
     anisotropy, so text stays sharp on a DPR 3 phone and does not shimmer at a distance. */
  const FONT_UI = '"Heebo", "Rubik", system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
  const FONT_NUM = '"JetBrains Mono", "IBM Plex Mono", ui-monospace, Menlo, monospace';
  const fontsReady = (() => {
    if (!doc.fonts) return Promise.resolve();
    const want = ['500 40px "Heebo"', '700 40px "Heebo"', '600 40px "JetBrains Mono"', '500 40px "Rubik"', '600 40px "IBM Plex Mono"'];
    const loads = Promise.all(want.map((f) => doc.fonts.load(f, 'אב 0-9').catch(() => null))).then(() => doc.fonts.ready);
    return Promise.race([loads, new Promise((r) => setTimeout(r, 2500))]);
  })();

  function canvasTexture(cv) {
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = MAX_ANISO;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function brackets(g, x, y, w, h, len, color, lw) {
    g.strokeStyle = color; g.lineWidth = lw; g.lineCap = 'square';
    g.beginPath();
    g.moveTo(x, y + len); g.lineTo(x, y); g.lineTo(x + len, y);
    g.moveTo(x + w - len, y); g.lineTo(x + w, y); g.lineTo(x + w, y + len);
    g.moveTo(x + w, y + h - len); g.lineTo(x + w, y + h); g.lineTo(x + w - len, y + h);
    g.moveTo(x + len, y + h); g.lineTo(x, y + h); g.lineTo(x, y + h - len);
    g.stroke();
  }

  /* Portrait card: avatar (or monogram) in a bracketed frame, FIFA name, role, our rating with its label and a
     0-10 bar. Graphite glass; the hologram shader adds the cyan rim, scanlines and fresnel. */
  function portraitCanvas({ img, monogram, name, sub, rating, accent = CSS.lime, ratingLabel = 'הדירוג שלנו' }) {
    const W = 720, H = 1008, PAD = 36, A = W - PAD * 2;
    const cv = doc.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(22,27,34,0.94)');
    bg.addColorStop(1, 'rgba(10,12,15,0.97)');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);

    g.save();
    roundRect(g, PAD, PAD, A, A, 14); g.clip();
    if (img) {
      const s = Math.min(img.width, img.height);
      g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, PAD, PAD, A, A);
    } else {
      g.fillStyle = '#101318'; g.fillRect(PAD, PAD, A, A);
      g.strokeStyle = 'rgba(34,211,238,0.10)'; g.lineWidth = 2;
      for (let k = PAD; k <= PAD + A; k += A / 8) { g.beginPath(); g.moveTo(k, PAD); g.lineTo(k, PAD + A); g.moveTo(PAD, k); g.lineTo(PAD + A, k); g.stroke(); }
      g.fillStyle = CSS.cyan2;
      g.font = `700 260px ${FONT_UI}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(monogram || '?', W / 2, PAD + A / 2 + 10);
    }
    const fade = g.createLinearGradient(0, PAD + A - 170, 0, PAD + A);
    fade.addColorStop(0, 'rgba(10,12,15,0)'); fade.addColorStop(1, 'rgba(10,12,15,0.8)');
    g.fillStyle = fade; g.fillRect(PAD, PAD + A - 170, A, 170);
    g.restore();
    brackets(g, PAD + 10, PAD + 10, A - 20, A - 20, 46, 'rgba(103,232,249,0.9)', 4);

    g.textBaseline = 'alphabetic';
    g.textAlign = 'center';
    g.fillStyle = CSS.text;
    g.direction = /[\u0590-\u05FF]/.test(name || '') ? 'rtl' : 'ltr';
    g.font = `700 64px ${FONT_UI}`;
    g.fillText(name || '', W / 2, PAD + A + 76, A);
    if (sub) {
      g.direction = 'rtl';
      g.fillStyle = CSS.cyan2;
      g.font = `500 38px ${FONT_UI}`;
      g.fillText(sub, W / 2, PAD + A + 128, A);
    }
    g.fillStyle = CSS.line; g.fillRect(PAD, PAD + A + 156, A, 2);
    if (rating) {
      g.direction = 'rtl';
      g.textAlign = 'right';
      g.fillStyle = CSS.text2;
      g.font = `500 36px ${FONT_UI}`;
      g.fillText(ratingLabel, W - PAD, H - 92);
      g.fillStyle = CSS.text3;
      g.font = `400 30px ${FONT_UI}`;
      g.fillText('מתוך 10', W - PAD, H - 50);
      g.direction = 'ltr';
      g.textAlign = 'left';
      g.fillStyle = accent;
      g.font = `600 104px ${FONT_NUM}`;
      g.fillText(rating, PAD - 4, H - 44);
      const v = THREE.MathUtils.clamp(parseFloat(rating) / 10, 0, 1);
      if (Number.isFinite(v)) {
        g.fillStyle = 'rgba(148,163,184,0.16)'; g.fillRect(PAD, H - 26, A, 6);
        g.fillStyle = accent; g.fillRect(PAD, H - 26, A * v, 6);
      }
    }
    return canvasTexture(cv);
  }

  /* Score callout, Flightradar style: a graphite chip with a result-coloured edge, the score, the opponent, and a
     leader line down to the pillar. The sprite's anchor is the bottom of the leader. */
  const RESULT_WORD = { win: 'ניצחון', draw: 'תיקו', loss: 'הפסד' };
  function labelSprite({ text, color, sub, result, index }) {
    const W = 1024, H = 640;
    const cv = doc.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const x0 = 112, y0 = 36, w = 800, h = 300;
    roundRect(g, x0, y0, w, h, 18);
    g.fillStyle = 'rgba(13,16,20,0.86)'; g.fill();
    g.strokeStyle = 'rgba(148,163,184,0.34)'; g.lineWidth = 3; g.stroke();
    g.save(); roundRect(g, x0, y0, w, h, 18); g.clip();
    g.fillStyle = color; g.fillRect(x0 + w - 10, y0, 10, h); // the RTL leading edge
    g.restore();
    // leader line and anchor dot
    g.strokeStyle = color; g.globalAlpha = 0.7; g.lineWidth = 3;
    g.beginPath(); g.moveTo(W / 2, y0 + h); g.lineTo(W / 2, H - 22); g.stroke();
    g.globalAlpha = 1; g.fillStyle = color;
    g.beginPath(); g.arc(W / 2, H - 16, 10, 0, Math.PI * 2); g.fill();

    g.textBaseline = 'alphabetic';
    if (result && RESULT_WORD[result]) {
      g.direction = 'rtl'; g.textAlign = 'right';
      g.fillStyle = color; g.font = `600 42px ${FONT_UI}`;
      g.fillText(RESULT_WORD[result], x0 + w - 44, y0 + 66);
    }
    if (index) {
      g.direction = 'ltr'; g.textAlign = 'left';
      g.fillStyle = CSS.text3; g.font = `500 36px ${FONT_NUM}`;
      g.fillText(index, x0 + 36, y0 + 64);
    }
    g.direction = 'ltr'; g.textAlign = 'center';
    g.fillStyle = CSS.text; g.font = `600 132px ${FONT_NUM}`;
    g.fillText(text, W / 2, y0 + 196);
    if (sub) {
      g.direction = 'rtl';
      g.fillStyle = CSS.text2;
      g.font = `500 46px ${FONT_UI}`;
      g.fillText(sub, W / 2, y0 + 266, w - 80);
    }
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTexture(cv), transparent: true, depthWrite: false, fog: true, toneMapped: false }));
    sp.center.set(0.5, 0);
    sp.scale.set(2.8, 2.8 * H / W, 1);
    return sp;
  }

  /* ---------- exhibits ---------- */
  const exhibits = new THREE.Group();
  world.add(exhibits);
  const panels = []; // { mesh, tag, base, normal, seed, hover }
  const spinners = []; // objects rotating slowly
  const floaters = []; // objects bobbing gently

  function addHolo(tex, { w, h, pos, lookAt, tag = null, seed = Math.random(), accent = 'cyan' }) {
    const mat = holoMaterial(tex, seed);
    mat.uniforms.uAccent.value = accent === 'lime' ? 1 : 0;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.copy(pos);
    if (lookAt) mesh.lookAt(lookAt);
    exhibits.add(mesh);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.quaternion);
    const item = { mesh, tag, base: pos.clone(), normal, seed, hover: 0, w, h, accent };
    panels.push(item);
    item.float = { obj: mesh, base: pos.y, amp: 0.05, speed: 0.7 + seed * 0.5, phase: seed * 6.28 };
    floaters.push(item.float);
    return item;
  }

  /* Behind-panel glow, one instanced draw for every hologram. */
  let panelGlow = null;
  function buildPanelGlow() {
    if (panelGlow) { exhibits.remove(panelGlow); panelGlow.geometry.dispose(); }
    panelGlow = instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(0, 0.22), panels.map((p) => {
      const back = p.base.clone().addScaledVector(p.normal, -0.08);
      const e = new THREE.Euler().setFromQuaternion(p.mesh.quaternion);
      return { x: back.x, y: back.y, z: back.z, rx: e.x, ry: e.y, rz: e.z, sx: p.w * 2.0, sy: p.h * 1.5, p };
    }), (it) => accentOf(it.p));
    exhibits.add(panelGlow);
  }

  /* Hall 0: the crest above its pedestal. */
  const CREST = new THREE.Vector3(0, 2.85, -14);
  function crestFallback(tex) {
    const g = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.4, 0.22, 72),
      [
        new THREE.MeshStandardMaterial({ color: 0xd9a63a, metalness: 1, roughness: 0.2, envMapIntensity: 1.4 }),
        new THREE.MeshStandardMaterial({ color: 0x14181e, metalness: 0.7, roughness: 0.25, envMapIntensity: 0.8 }),
        new THREE.MeshStandardMaterial({ color: 0x14181e, metalness: 0.7, roughness: 0.25, envMapIntensity: 0.8 }),
      ],
    );
    disc.rotation.x = Math.PI / 2;
    g.add(disc);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.07, 12, 96), new THREE.MeshStandardMaterial({ color: 0xf0c24a, metalness: 1, roughness: 0.15, envMapIntensity: 1.6 }));
    g.add(bezel);
    if (tex) {
      const faceMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, toneMapped: false, side: THREE.DoubleSide });
      const front = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 2.15), faceMat);
      front.position.z = 0.121;
      const back = front.clone();
      back.position.z = -0.121; back.rotation.y = Math.PI;
      g.add(front, back);
    }
    return g;
  }
  function normalise(obj, size) {
    const box = new THREE.Box3().setFromObject(obj);
    const dim = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const k = size / Math.max(dim.x, dim.y, dim.z || 1e-3);
    obj.position.sub(center.multiplyScalar(k));
    obj.scale.setScalar(k);
    const wrap = new THREE.Group();
    wrap.add(obj);
    obj.traverse((o) => { if (o.isMesh && o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = 1.3; });
    return wrap;
  }
  /* Rodin GLBs (one mesh, baked diffuse/ORM/normal maps): tune each look so it reads under the warm spot. */
  function tuneGlb(obj, kind) {
    obj.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const m = o.material;
      if (m.map) { m.map.anisotropy = isMobile ? 2 : 8; m.map.needsUpdate = true; }
      if (kind === 'crest') {
        // painted enamel badge: keep the club colours saturated instead of milky under the light
        m.roughness = 0.42; m.metalness = 0.55; m.envMapIntensity = 0.55;
        m.color = new THREE.Color(0x8a8070);
        m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = 0.38;
      } else {
        // polished gold: the ORM map already marks the metal; sharpen the reflections a little
        m.roughness = 0.75; m.envMapIntensity = 1.5;
        m.color = new THREE.Color(0xffe7a8);
      }
      m.needsUpdate = true;
    });
    return obj;
  }
  addPedestal(CREST.x, CREST.z, 1.5, 0.9);
  {
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.45, 5.2, 64, 1, true), glowMaterial(1, 0.12));
    beam.material.uniforms.uColor.value.copy(C.cyan2).lerp(C.ice, 0.5);
    beam.rotation.x = Math.PI; // brightest at the pedestal, fading upward
    beam.position.set(CREST.x, 0.9 + 2.6, CREST.z);
    exhibits.add(beam);
  }
  Promise.all([loadGlb(here('./assets/crest.glb')), loadTex(here('../assets/crest.webp'))]).then(([glb, tex]) => {
    const obj = glb ? normalise(tuneGlb(glb, 'crest'), 3.3) : crestFallback(tex);
    obj.position.copy(CREST);
    exhibits.add(obj);
    // the GLB's back is an unpainted shell: sway around the face instead of a full turn
    spinners.push(glb ? { obj, sway: 0.62, speed: 0.32 } : { obj, speed: 0.35 });
    floaters.push({ obj, base: CREST.y, amp: 0.08, speed: 0.6, phase: 0 });
    requestFrames(3);
  });

  /* Hall 3: the trophy. */
  const TROPHY = new THREE.Vector3(-0.2, 1.0, -139);
  addPedestal(TROPHY.x, TROPHY.z, 1.1, 1.0, 'lime');
  function trophyFallback() {
    const pts = [
      [0, 0], [0.62, 0], [0.62, 0.08], [0.5, 0.12], [0.42, 0.22], [0.16, 0.3], [0.11, 0.42], [0.1, 0.7],
      [0.16, 0.8], [0.3, 0.88], [0.5, 1.02], [0.64, 1.25], [0.7, 1.55], [0.72, 1.78], [0.76, 1.84], [0.7, 1.86], [0.64, 1.8],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const gold = new THREE.MeshStandardMaterial({ color: 0xf2c14e, metalness: 1, roughness: 0.18, envMapIntensity: 1.6 });
    const g = new THREE.Group();
    const cup = new THREE.Mesh(new THREE.LatheGeometry(pts, 72), gold);
    cup.material.side = THREE.DoubleSide;
    g.add(cup);
    for (const s of [-1, 1]) {
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.045, 10, 40, Math.PI), gold);
      handle.position.set(s * 0.64, 1.38, 0);
      handle.rotation.z = s > 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(handle);
    }
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.6, 0.28, 48), new THREE.MeshStandardMaterial({ color: 0x14181e, metalness: 0.8, roughness: 0.25 }));
    plinth.position.y = -0.1;
    g.add(plinth);
    g.position.y = -0.93;
    g.scale.setScalar(1.25);
    const wrap = new THREE.Group();
    wrap.add(g);
    return wrap;
  }
  {
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.1, 5.0, 64, 1, true), glowMaterial(1, 0.14));
    beam.material.uniforms.uColor.value.copy(C.lime2).lerp(C.ice, 0.55);
    beam.rotation.x = Math.PI;
    beam.position.set(TROPHY.x, 1.0 + 2.5, TROPHY.z);
    exhibits.add(beam);
  }
  loadGlb(here('./assets/trophy.glb')).then((glb) => {
    const obj = glb ? normalise(tuneGlb(glb, 'trophy'), 2.4) : trophyFallback();
    obj.position.set(TROPHY.x, glb ? 1.0 + 1.2 + 0.02 : 1.0 + 0.95, TROPHY.z);
    exhibits.add(obj);
    spinners.push({ obj, speed: 0.22 });
    requestFrames(3);
  });

  /* Hall 2 geometry: the squad. Wide screens get one arc of 8; portrait screens a curved 4 x 2 wall, so each
     panel is about twice as large on a phone (the arc made them tiny and far). Re-laid out if the orientation flips. */
  const ARC_C = new THREE.Vector3(0, 0, -96), ARC_R = 6.0, GRID_R = 6.2;
  const ARC_ANG = [-67, -49, -31, -13, 13, 31, 49, 67].map((d) => THREE.MathUtils.degToRad(d));
  const PANEL_W = 1.7, PANEL_H = 2.4, PANEL_Y = 0.45 + 0.25 + PANEL_H / 2;
  const GRID_Y = [0.45 + 0.2 + PANEL_H / 2 + PANEL_H + 0.3, 0.45 + 0.2 + PANEL_H / 2]; // top row, bottom row
  const squadPanels = [];
  let squadMode = null;
  const wantSquadMode = () => (camera.aspect < 0.8 ? 'grid' : 'arc');
  const squadBox = { c: new THREE.Vector3(), halfW: 0, halfH: 0, front: 0 };

  function layoutSquad(mode) {
    squadMode = mode;
    for (let i = pedestals.length - 1; i >= 0; i--) if (pedestals[i].group === 'squad') pedestals.splice(i, 1);
    const n = squadPanels.length;
    if (!n) return;
    const top = Math.ceil(n / 2);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, front = -Infinity;
    squadPanels.forEach((item, i) => {
      let pos, y;
      if (mode === 'grid') {
        const row = i < top ? 0 : 1;
        const k = row === 0 ? i : i - top;
        const cnt = row === 0 ? top : n - top;
        const a = THREE.MathUtils.degToRad((k - (cnt - 1) / 2) * 18);
        y = GRID_Y[row];
        pos = new THREE.Vector3(ARC_C.x + Math.sin(a) * GRID_R, y, ARC_C.z - Math.cos(a) * GRID_R);
        if (row === 1) addPedestal(pos.x, pos.z, 0.62, 0.45, 'cyan', 'squad');
      } else {
        const a = ARC_ANG[i + Math.floor((8 - n) / 2)] ?? ARC_ANG[i % 8];
        y = PANEL_Y;
        pos = new THREE.Vector3(ARC_C.x + Math.sin(a) * ARC_R, y, ARC_C.z - Math.cos(a) * ARC_R);
        addPedestal(pos.x, pos.z, 0.62, 0.45, 'cyan', 'squad');
      }
      item.mesh.position.copy(pos);
      item.mesh.lookAt(ARC_C.x, y, ARC_C.z + 4);
      item.base.copy(pos);
      item.normal.set(0, 0, 1).applyQuaternion(item.mesh.quaternion);
      item.float.base = pos.y;
      minX = Math.min(minX, pos.x - PANEL_W / 2); maxX = Math.max(maxX, pos.x + PANEL_W / 2);
      minY = Math.min(minY, pos.y - PANEL_H / 2); maxY = Math.max(maxY, pos.y + PANEL_H / 2);
      front = Math.max(front, pos.z);
    });
    squadBox.c.set((minX + maxX) / 2, (minY + maxY) / 2, front);
    squadBox.halfW = (maxX - minX) / 2; squadBox.halfH = (maxY - minY) / 2; squadBox.front = front;
  }

  /* Framing holds: every hall holds a pose computed from its exhibit's bounding box, the real field of view and
     the free area of the screen that the overlay leaves (museum:frames from director.js, in NDC). So the exhibit fills
     the space between the hall's header and its card or sheet, at any aspect. A slow push-in as the visitor scrolls. */
  const trophyBox = { c: new THREE.Vector3(), halfW: 0, halfH: 0, front: 0 };
  const crestBox = { c: new THREE.Vector3(0, 2.5, -14), halfW: 1.75, halfH: 2.45, front: -12.7 };
  const coachBox = { c: new THREE.Vector3(0, 2.2, -172), halfW: 1.5, halfH: 2.25, front: -170.8 };
  const PILLAR_Z = -56, PILLAR_SP = 1.5;
  const pillarBox = { c: new THREE.Vector3(0, 2, PILLAR_Z), halfW: 0, halfH: 0, front: PILLAR_Z, x0: 0, n: 0 };
  const winBox = { c: new THREE.Vector3(), halfW: 0, halfH: 0, front: 0 };
  let frames = [];
  function frameOf(h) {
    const f = frames[h];
    if (f && f.r - f.l > 0.2 && f.t - f.b > 0.2) return f;
    return camera.aspect < 0.8 ? { l: -0.92, r: 0.92, t: 0.42, b: -0.3 } : { l: -0.35, r: 0.85, t: 0.55, b: -0.8 };
  }
  // the box a hall frames; the match hall on a narrow screen pans along its row of pillars, three at a time
  const HOLD = 0.78; // share of a hall's scroll spent holding its exhibit; the rest is the flight to the next hall
  function hallBox(h, local) {
    if (h === 0) return crestBox;
    if (h === 1 && pillarBox.n) {
      const n = pillarBox.n;
      const narrow = camera.aspect < 0.8 && n > 3;
      if (!narrow) return pillarBox;
      const k = THREE.MathUtils.clamp(local * n - 0.5, 0, n - 1);
      winBox.c.set(pillarBox.x0 - k * PILLAR_SP, pillarBox.c.y, pillarBox.c.z);
      winBox.halfW = PILLAR_SP * 1.5; winBox.halfH = pillarBox.halfH; winBox.front = pillarBox.front;
      return winBox;
    }
    if (h === 2 && squadPanels.length) return squadBox;
    if (h === 3 && trophyBox.halfW > 0) return trophyBox;
    if (h === 4) return coachBox;
    return h === 1 ? pillarBox.halfW ? pillarBox : crestBox : h === 2 ? coachBox : coachBox;
  }
  function framePose(box, f, local, outPos, outLook) {
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const tanH = tanV * camera.aspect;
    const rw = Math.max(0.15, (f.r - f.l) / 2), rh = Math.max(0.15, (f.t - f.b) / 2);
    const cx = (f.l + f.r) / 2, cy = (f.t + f.b) / 2;
    let d = Math.max((box.halfW * 1.06) / (rw * tanH), (box.halfH * 1.06) / (rh * tanV), 2.4);
    d *= 1.04 - 0.07 * local; // push in a little through the hall
    const lx = box.c.x - cx * tanH * d;
    const ly = box.c.y - cy * tanV * d;
    const drift = (local - 0.5) * 0.5; // a slow lateral drift, so the exhibit reads as an object in space
    outPos.set(lx + drift, box.c.y + 0.3, box.front + d);
    outLook.set(lx + drift * 0.4, ly, box.front);
  }
  function holdPose(h, local, outPos, outLook) {
    framePose(hallBox(h, local), frameOf(h), local, outPos, outLook);
  }
  /* A flight between two poses: rise over the exhibit in front, glide down the corridor, settle in front of the next.
     Height first, distance eased in and out, so the camera never passes through an exhibit. */
  const FLY_Y = 6.7;
  const easeIO = (u) => (u < 0.5 ? 4 * u * u * u : 1 - ((-2 * u + 2) ** 3) / 2);
  function flight(aPos, aLook, bPos, bLook, u, outPos, outLook) {
    u = THREE.MathUtils.clamp(u, 0, 1);
    const e = easeIO(u);
    const lift = THREE.MathUtils.smoothstep(u, 0, 0.3) * (1 - THREE.MathUtils.smoothstep(u, 0.7, 1));
    outPos.lerpVectors(aPos, bPos, e);
    outLook.lerpVectors(aLook, bLook, e);
    if (Math.abs(aPos.z - bPos.z) > 3) {
      outPos.y = THREE.MathUtils.lerp(outPos.y, FLY_Y, lift);
      outLook.y = THREE.MathUtils.lerp(outLook.y, 1.6, lift * 0.6);
    }
  }
  async function buildExhibits(M) {
    await fontsReady;
    const squad = Array.isArray(M.squad) ? M.squad.slice(0, 8) : [];
    const matches = (M.day && Array.isArray(M.day.matches)) ? M.day.matches.slice(0, 12) : [];

    /* Hall 1: result pillars (height = our goals, color = result), in the order they were played. */
    if (matches.length) {
      const n = matches.length;
      const z = PILLAR_Z, x0 = ((n - 1) / 2) * PILLAR_SP;
      const bodies = [], caps = [], rungs = [], cores = [];
      const GOAL = 0.36, BASE = 0.5;
      let top = 0;
      matches.forEach((m, i) => {
        const x = x0 - i * PILLAR_SP; // the first match on the right: the hall reads right to left, like the page
        const our = Math.max(0, Number(m.our) || 0);
        const h = BASE + Math.min(our, 9) * GOAL;
        const col = C[m.result] || C.draw;
        addPedestal(x, z, 0.62, 0.18, m.result === 'win' ? 'lime' : 'cyan');
        bodies.push({ x, y: 0.18 + h / 2, z, sx: 0.78, sy: h, sz: 0.78, col });
        caps.push({ x, y: 0.18 + h + 0.05, z, sx: 0.86, sy: 0.1, sz: 0.86, col });
        cores.push({ x, y: 0.18 + h / 2, z, sx: 0.44, sy: h, col, ry: 0 });
        for (let gI = 1; gI <= Math.min(our, 9); gI++) rungs.push({ x, y: 0.18 + BASE + (gI - 0.5) * GOAL, z, sx: 0.82, sy: 0.03, sz: 0.82, col });
        top = Math.max(top, 0.18 + h + 0.16 + 1.42 * 640 / 1024);
        const sp = labelSprite({
          text: `${our}–${Math.max(0, Number(m.opp) || 0)}`, color: `#${col.getHexString()}`,
          sub: m.oppName ? `מול ${m.oppName}` : '', result: m.result, index: String(i + 1).padStart(2, '0'),
        });
        sp.position.set(x, 0.18 + h + 0.16, z);
        sp.scale.multiplyScalar(1.42 / 2.8);
        exhibits.add(sp);
        floaters.push({ obj: sp, base: sp.position.y, amp: 0.03, speed: 0.9, phase: i });
      });
      pillarBox.n = n; pillarBox.x0 = x0;
      pillarBox.halfW = x0 + 0.75; pillarBox.halfH = top / 2 + 0.05;
      pillarBox.c.set(0, top / 2, z); pillarBox.front = z + 0.65;
      const glassBody = new THREE.MeshStandardMaterial({ color: 0x161b22, metalness: 0.7, roughness: 0.16, envMapIntensity: 0.9, transparent: true, opacity: 0.9 });
      exhibits.add(instanced(new THREE.BoxGeometry(1, 1, 1), glassBody, bodies, (b) => new THREE.Color(0x161b22).lerp(b.col, 0.14)));
      exhibits.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true, toneMapped: false }), caps, (b) => hot(b.col, 1.15)));
      if (rungs.length) exhibits.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true, toneMapped: false }), rungs, (b) => hot(b.col, 0.85)));
      // inner light column, seen through the glass on both axes
      const coreItems = [];
      cores.forEach((c) => { coreItems.push({ ...c, ry: 0 }); coreItems.push({ ...c, ry: Math.PI / 2 }); });
      exhibits.add(instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(2, 0.3), coreItems, (b) => b.col.clone()));
      // floor pools in the result color
      exhibits.add(instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(0, 0.22),
        bodies.map((b) => ({ x: b.x, y: 0.03, z: b.z, rx: -Math.PI / 2, sx: 2.4, sy: 2.4, col: b.col })), (b) => b.col.clone()));
    }

    /* Hall 2: the squad as holograms facing the visitor (arc on wide screens, a 4 x 2 wall on portrait). */
    const imgs = await Promise.all(squad.map((p) => loadImage(p.avatar)));
    squad.forEach((p, i) => {
      const tex = portraitCanvas({ img: imgs[i], monogram: p.monogram, name: p.name, sub: p.pos, rating: p.ratingText || (p.rating != null ? String(p.rating) : '') });
      squadPanels.push(addHolo(tex, { w: PANEL_W, h: PANEL_H, pos: new THREE.Vector3(0, PANEL_Y, ARC_C.z), tag: p.tag, seed: i / 8 + 0.05 }));
    });
    layoutSquad(wantSquadMode());

    /* Hall 3: the standout of the day beside the trophy. */
    const st = M.standout;
    if (st) {
      const img = await loadImage(st.avatar);
      const pos = new THREE.Vector3(2.5, PANEL_Y, -136.5);
      addPedestal(pos.x, pos.z, 0.62, 0.45, 'lime');
      const tex = portraitCanvas({ img, monogram: (st.name || '?').slice(0, 2), name: st.name, sub: 'מצטיין היום', rating: st.ratingText || '' });
      addHolo(tex, { w: PANEL_W, h: PANEL_H, pos, lookAt: new THREE.Vector3(-1.6, PANEL_Y, -128), tag: st.tag || null, seed: 0.77, accent: 'lime' });
    }
    {
      const minX = TROPHY.x - 1.25, maxX = st ? 2.5 + PANEL_W / 2 + 0.1 : TROPHY.x + 1.25;
      trophyBox.c.set((minX + maxX) / 2, 1.85, st ? -136.5 : TROPHY.z);
      trophyBox.halfW = (maxX - minX) / 2; trophyBox.halfH = 1.85; trophyBox.front = trophyBox.c.z;
    }

    /* Hall 4: the coach's hologram. */
    const co = M.coach || {};
    {
      const img = await loadImage(co.avatar || here('../assets/coach.webp'));
      const pos = new THREE.Vector3(0, 0.5 + 0.35 + 1.75, -172);
      addPedestal(0, -172, 1.3, 0.5);
      const tex = portraitCanvas({ img, monogram: 'א', name: 'אבי נמני', sub: 'המאמן' });
      addHolo(tex, { w: 2.5, h: 3.5, pos, lookAt: new THREE.Vector3(0, pos.y, -160), seed: 0.33 });
    }

    buildPedestals();
    buildPanelGlow();
    fadeInPanels = true;
    requestFrames(4);
  }
  let fadeInPanels = false;

  /* ---------- camera: a held pose per hall, flights between them ---------- */
  const state = {
    t: 0, hall: 0, local: 0,
    camPos: new THREE.Vector3(), camLook: new THREE.Vector3(),
    tgtPos: new THREE.Vector3(), tgtLook: new THREE.Vector3(),
    focus: null, focusT: 0,
    px: 0, py: 0, pxT: 0, pyT: 0,
  };
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpDir = new THREE.Vector3();

  const portraitF = () => THREE.MathUtils.clamp((1.05 - camera.aspect) / 0.6, 0, 1);
  const fA = new THREE.Vector3(), fB = new THREE.Vector3(), fC = new THREE.Vector3(), fD = new THREE.Vector3();
  // hall + local (0..1 through the hall's scroll) -> camera pose. The last stretch of each hall is the flight onward.
  function poseAt(hall, local, outPos, outLook) {
    local = THREE.MathUtils.clamp(local, 0, 1);
    if (hall < 4 && local > HOLD) {
      holdPose(hall, 1, fA, fB);
      holdPose(hall + 1, 0, fC, fD);
      flight(fA, fB, fC, fD, (local - HOLD) / (1 - HOLD), outPos, outLook);
      return;
    }
    holdPose(hall, hall < 4 ? local / HOLD : local, outPos, outLook);
  }
  function computeTarget() {
    if (state.focus) {
      const p = state.focus;
      const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      if (camera.aspect < 0.8) {
        // portrait: fit the panel into the free area that the header and the sheet leave (museum:frames),
        // so the picked hologram is never under the text
        const f = frameOf(2);
        const tanH = tanV * camera.aspect;
        const rw = Math.max(0.15, (f.r - f.l) / 2), rh = Math.max(0.15, (f.t - f.b) / 2);
        const cx = (f.l + f.r) / 2, cy = (f.t + f.b) / 2;
        const d = Math.max((p.h * 0.56) / (rh * tanV), (p.w * 0.56) / (rw * tanH), 2.2);
        tmpDir.set(p.normal.z, 0, -p.normal.x); // camera-right when looking along -normal
        state.tgtPos.copy(p.base).addScaledVector(p.normal, d).addScaledVector(tmpDir, -cx * tanH * d);
        state.tgtLook.copy(p.base).addScaledVector(tmpDir, -cx * tanH * d);
        state.tgtLook.y = p.base.y - cy * tanV * d;
        state.tgtPos.y = state.tgtLook.y;
        return;
      }
      const dist = 5.2;
      state.tgtPos.copy(p.base).addScaledVector(p.normal, dist);
      state.tgtPos.y = p.base.y + 0.2;
      state.tgtLook.copy(p.base);
      if (camera.aspect > 1.1) {
        // wide screens: the dossier card sits on the left, so frame the panel right of centre
        tmpDir.set(p.normal.z, 0, -p.normal.x); // camera-right when looking along -normal
        state.tgtLook.addScaledVector(tmpDir, -dist * 0.16);
      }
      state.tgtLook.y -= portraitF() * 1.5;
      return;
    }
    if (reduced) holdPose(state.hall, 0.3, state.tgtPos, state.tgtLook);
    else poseAt(state.hall, state.local, state.tgtPos, state.tgtLook);
  }

  function snapCamera() {
    computeTarget();
    state.camPos.copy(state.tgtPos);
    state.camLook.copy(state.tgtLook);
  }

  /* ---------- events from the director ---------- */
  let lastHall = 0;
  let travel = null;
  function onFrames(e) {
    const list = e && e.detail && e.detail.frames;
    if (!Array.isArray(list)) return;
    frames = list.map((f) => (f && [f.l, f.r, f.t, f.b].every(Number.isFinite) ? f : null));
    requestFrames(reduced ? 2 : 60);
    if (reduced) snapCamera();
    wake();
  }
  function onProgress(e) {
    const d = (e && e.detail) || {};
    let hall = Number.isFinite(d.hall) ? Math.max(0, Math.min(4, Math.floor(d.hall))) : null;
    let local = Number.isFinite(d.local) ? THREE.MathUtils.clamp(d.local, 0, 1) : null;
    if (hall == null || local == null) {
      const p = THREE.MathUtils.clamp(Number(d.p) || 0, 0, 1);
      hall = Math.min(4, Math.floor(p * 5)); local = p * 5 - hall;
    }
    const t = (hall + local) / 5;
    if (state.focus && (hall !== 2 || Math.abs(t - state.focusT) > 0.035)) state.focus = null;
    if (d.jump && !reduced && hall !== state.hall) {
      travel = { pos: state.camPos.clone(), look: state.camLook.clone(), t0: performance.now(), dur: 820 };
    }
    state.t = t; state.hall = hall; state.local = local;
    if (reduced && hall !== lastHall) {
      // Reduced motion: no flight. Cross-fade the canvas and cut to the next hall.
      canvas.animate([{ opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }], { duration: 360, easing: 'ease-out' });
      setTimeout(() => { snapCamera(); requestFrames(2); }, 170);
    }
    lastHall = hall;
    requestFrames(reduced ? 2 : 90);
    wake();
  }
  function onFocus(e) {
    const tag = e && e.detail && e.detail.tag;
    const p = panels.find((x) => x.tag && x.tag === tag && Math.abs(x.base.z - ARC_C.z) < 20);
    if (!p) return;
    state.focus = p;
    state.focusT = state.t;
    if (reduced) snapCamera();
    requestFrames(reduced ? 2 : 120);
    wake();
  }
  // The director may dispatch on document or window; handle each event once.
  const seen = new WeakSet();
  const once = (fn) => (e) => { if (seen.has(e)) return; seen.add(e); fn(e); };
  for (const target of [doc, window]) {
    target.addEventListener('museum:progress', once(onProgress));
    target.addEventListener('museum:focus', once(onFocus));
    target.addEventListener('museum:frames', once(onFrames));
  }

  /* ---------- pointer: parallax, hover, select ---------- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let hovered = null;

  function pick(clientX, clientY) {
    if (!panels.length) return null;
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(panels.filter((p) => p.tag).map((p) => p.mesh), false);
    if (!hits.length || hits[0].distance > 26) return null;
    return panels.find((p) => p.mesh === hits[0].object) || null;
  }

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !mqFine.matches) return;
    if (!reduced) {
      state.pxT = (e.clientX / window.innerWidth) * 2 - 1;
      state.pyT = (e.clientY / window.innerHeight) * 2 - 1;
    }
    const overUi = e.target !== canvas; // only the open 3D view picks; cards and chrome sit above it
    const p = overUi ? null : pick(e.clientX, e.clientY);
    if (p !== hovered) {
      hovered = p;
      root.style.cursor = p ? 'pointer' : '';
    }
    requestFrames(reduced ? 2 : 30);
    wake();
  }, { passive: true });

  let down = null;
  window.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; }, { passive: true });
  window.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = performance.now() - down.t < 600;
    down = null;
    if (moved > 8 || !quick) return; // a scroll or a drag, not a tap
    if (e.target !== canvas) return; // a tap on a card, the rail or text is not a tap on a hologram
    const p = pick(e.clientX, e.clientY);
    if (p && p.tag) emit('museum:select', { tag: p.tag });
    else emit('museum:empty-tap', {});
  }, { passive: true });

  /* ---------- sizing & quality ---------- */
  let quality = 2; // 2: mirror floor, full dust, DPR up to 2; 1: no mirror, DPR 1.5; 0: DPR 1, half dust
  function dpr() { return Math.min(window.devicePixelRatio || 1, DPR_TIERS[quality]); }
  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(dpr());
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = camera.aspect < 0.75 ? 72 : camera.aspect < 1.1 ? 62 : 52;
    camera.updateProjectionMatrix();
    dust.material.uniforms.uPx.value = renderer.getPixelRatio() * (h / 900) * 2.2;
    if (squadPanels.length && wantSquadMode() !== squadMode) {
      layoutSquad(wantSquadMode());
      buildPedestals();
      buildPanelGlow();
    }
    requestFrames(3);
    wake();
  }
  function applyQuality() {
    reflector.visible = quality >= 2;
    floorMat.uniforms.uAlpha.value = quality >= 2 ? 0.84 : 1;
    dust.geometry.setDrawRange(0, quality === 0 ? Math.floor(DUST / 2) : DUST);
    resize();
  }
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener('resize', resize);

  const frameTimes = [];
  let qualityCooldown = 0;
  let qualityLocked = false;
  function trackFrame(dt) {
    if (qualityLocked || dt > 250) return; // tab switch or a load stall, not a steady frame
    frameTimes.push(dt);
    if (frameTimes.length < 50) return;
    const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    frameTimes.length = 0;
    if (qualityCooldown > 0) { qualityCooldown--; return; }
    if (avg > 22 && quality > 0) {
      quality--;
      qualityCooldown = 2;
      applyQuality();
    }
  }

  /* ---------- the loop ---------- */
  let running = false;
  let framesLeft = 0;
  let last = 0;
  let clock = 0;
  const ambient = () => !reduced; // ambient life (dust, spin, float) runs only with motion allowed

  function requestFrames(n) { framesLeft = Math.max(framesLeft, n); }
  function wake() {
    if (running || doc.hidden) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }

  function frame(now) {
    if (!running) return;
    if (doc.hidden) { running = false; return; }
    const dt = Math.min(now - last, 100);
    last = now;
    if (loadingDone && performance.now() > 2500) trackFrame(dt);
    const s = dt / 1000;

    if (ambient()) {
      clock += s;
      timeUniform.value = clock;
      for (const sp of spinners) { if (sp.sway) sp.obj.rotation.y = Math.sin(clock * sp.speed) * sp.sway; else sp.obj.rotation.y += sp.speed * s; }
      for (const f of floaters) f.obj.position.y = f.base + Math.sin(clock * f.speed + f.phase) * f.amp;
    }

    computeTarget();
    if (reduced) {
      state.camPos.copy(state.tgtPos);
      state.camLook.copy(state.tgtLook);
    } else if (travel) {
      const u = (now - travel.t0) / travel.dur;
      if (u >= 1) { travel = null; state.camPos.copy(state.tgtPos); state.camLook.copy(state.tgtLook); }
      else flight(travel.pos, travel.look, state.tgtPos, state.tgtLook, u, state.camPos, state.camLook);
    } else {
      const k = 1 - Math.exp(-s * (state.focus ? 3.2 : 4.2));
      state.camPos.lerp(state.tgtPos, k);
      state.camLook.lerp(state.tgtLook, k);
      const kp = 1 - Math.exp(-s * 3);
      state.px += (state.pxT - state.px) * kp;
      state.py += (state.pyT - state.py) * kp;
    }

    camera.position.copy(state.camPos);
    tmpA.copy(state.camLook);
    if (!reduced && mqFine.matches) {
      // gentle parallax: shift the eye a little, keep the subject framed
      tmpB.subVectors(state.camLook, state.camPos).normalize();
      const right = tmpDir.crossVectors(tmpB, camera.up).normalize();
      camera.position.addScaledVector(right, state.px * 0.35);
      camera.position.y += -state.py * 0.18;
    }
    camera.lookAt(tmpA);

    camLight.position.copy(state.camPos).add(tmpB.subVectors(state.camLook, state.camPos).normalize().multiplyScalar(4)).setY(4.2);

    // hover glow and fade-in of the holograms
    for (const p of panels) {
      const target = p === hovered || p === state.focus ? 1 : 0;
      p.hover += (target - p.hover) * Math.min(1, s * 8);
      const u = p.mesh.material.uniforms;
      u.uHover.value = p.hover;
      if (fadeInPanels && u.uOpacity.value < 1) u.uOpacity.value = Math.min(1, u.uOpacity.value + s * (reduced ? 100 : 1.2));
    }

    renderer.render(scene, camera);

    const settling = !!travel || state.camPos.distanceToSquared(state.tgtPos) > 1e-5 || Math.abs(state.px - state.pxT) > 1e-3;
    const fading = panels.some((p) => p.mesh.material.uniforms.uOpacity.value < 1 || Math.abs(p.hover - (p === hovered || p === state.focus ? 1 : 0)) > 0.01);
    if (framesLeft > 0) framesLeft--;
    if (ambient() || settling || fading || framesLeft > 0) requestAnimationFrame(frame);
    else running = false;
  }

  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) { running = false; return; }
    frameTimes.length = 0;
    requestFrames(2);
    wake();
  });
  mqReduce.addEventListener('change', (e) => { reduced = e.matches; snapCamera(); requestFrames(2); wake(); });

  /* ---------- go ---------- */
  if (isMobile) quality = 2; // start rich; adaptive quality steps down on slow phones
  applyQuality();
  snapCamera();
  requestFrames(4);
  wake();

  const begin = () => buildExhibits(window.MUSEUM || {}).catch((err) => console.warn('[scene] exhibits:', err && err.message));
  if (window.MUSEUM) begin();
  else doc.addEventListener('museum:data', begin, { once: true });

  // test hook for the verification script only (no global API)
  if (new URLSearchParams(location.search).has('scenedebug')) {
    window.__sceneDebug = { renderer, camera, state, get frames() { return frames; }, get squadMode() { return squadMode; }, squadBox, get quality() { return quality; }, setQuality(q) { quality = q; qualityLocked = true; applyQuality(); } };
  }
}
