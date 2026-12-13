/*
 * The Hebrews Data Museum: the WebGL world behind the tour.
 * Builds the corridor (reflective floor, gold ring lights, royal strips, haze, dust) and the exhibits of the
 * five halls along -Z from window.MUSEUM. The camera follows museum:progress along a damped spline;
 * museum:focus moves it to a player panel; a click on a panel dispatches museum:select.
 * Halls (world z, camera travels toward -z): 0 entrance 14..-30, 1 match day -30..-76, 2 squad -76..-112,
 * 3 trophy room -112..-152, 4 coach's office -152..-192.
 */
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { RoomEnvironment } from './vendor/environments/RoomEnvironment.js';
import { Reflector } from './vendor/objects/Reflector.js';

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
  const DPR_CAP = isMobile ? 1.25 : 1.75;

  /* ---------- palette ---------- */
  const C = {
    navy: new THREE.Color('#05070f'),
    haze: new THREE.Color('#070c22'),
    gold: new THREE.Color('#f7de0a'),
    warm: new THREE.Color('#e8b54a'),
    royal: new THREE.Color('#2152d0'),
    win: new THREE.Color('#f7de0a'),
    draw: new THREE.Color('#b4bccd'),
    loss: new THREE.Color('#ff7a70'),
  };
  const hot = (c, k) => c.clone().multiplyScalar(k);

  /* ---------- renderer ---------- */
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance', alpha: false, stencil: false });
  } catch (err) {
    root.classList.add('no-webgl');
    return;
  }
  renderer.setClearColor(C.navy, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = false;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); running = false; }, false);
  canvas.addEventListener('webglcontextrestored', () => { requestFrames(2); wake(); }, false);

  const scene = new THREE.Scene();
  scene.background = C.navy.clone();
  const FOG_DENSITY = 0.028;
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

  /* Holographic portrait: scanlines, rolling band, gold rim, view-angle fresnel, rare glitch. */
  function holoMaterial(texture, seed) {
    return new THREE.ShaderMaterial({
      uniforms: {
        map: { value: texture }, uTime: timeUniform, uFog: fogUniform,
        uHover: { value: 0 }, uSeed: { value: seed }, uOpacity: { value: 0 },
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
        uniform sampler2D map; uniform float uTime; uniform float uFog; uniform float uHover; uniform float uSeed; uniform float uOpacity;
        varying vec2 vUv; varying float vFacing; varying float vDepth;
        float h(float n){ return fract(sin(n) * 43758.5453); }
        void main(){
          vec2 uv = vUv;
          float g = step(0.97, h(floor(uTime * 7.0) + uSeed * 13.0)) * step(uHover, 0.05);
          uv.x += g * 0.012 * sin(uv.y * 60.0 + uTime * 40.0);
          vec4 t = texture2D(map, uv);
          vec3 tint = vec3(0.62, 0.78, 1.25);
          float scan = 0.86 + 0.14 * sin(uv.y * 520.0 - uTime * 4.0);
          float band = smoothstep(0.08, 0.0, abs(fract(uv.y * 0.6 - uTime * 0.09 + uSeed) - 0.5));
          vec2 e = min(uv, 1.0 - uv);
          float m = min(e.x * 1.4, e.y);
          float rim = smoothstep(0.018, 0.0, m) + 0.35 * smoothstep(0.08, 0.0, m);
          float fres = pow(1.0 - vFacing, 2.0);
          vec3 col = t.rgb * mix(vec3(1.0), tint, 0.22) * scan * (1.0 + 0.25 * uHover);
          col += band * tint * 0.10;
          col += rim * vec3(1.0, 0.78, 0.28) * (1.1 + 1.4 * uHover);
          col += fres * tint * 0.35;
          float a = clamp(t.a * (0.86 + 0.1 * scan) + rim * 0.9 + band * 0.06 + 0.06, 0.0, 1.0);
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

  /* Floor: a low-res mirror under a tinted, tiled glossy layer, so reflections read as polished stone. */
  const tileCanvas = doc.createElement('canvas');
  tileCanvas.width = tileCanvas.height = 256;
  {
    const g = tileCanvas.getContext('2d');
    g.fillStyle = '#0a0f22'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) { // faint stone grain
      g.fillStyle = `rgba(${90 + Math.random() * 60},${100 + Math.random() * 60},${150 + Math.random() * 60},${Math.random() * 0.05})`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 10, 1);
    }
    g.strokeStyle = 'rgba(150,170,230,0.30)'; g.lineWidth = 2;
    g.strokeRect(1, 1, 254, 254);
  }
  const tileTex = new THREE.CanvasTexture(tileCanvas);
  tileTex.colorSpace = THREE.SRGBColorSpace;
  tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping;
  tileTex.repeat.set((HALF_W * 2) / 3, LEN / 3);
  tileTex.anisotropy = 8;

  const floorGeo = new THREE.PlaneGeometry(HALF_W * 2, LEN);
  const reflector = new Reflector(floorGeo, {
    textureWidth: isMobile ? 512 : 1024,
    textureHeight: isMobile ? 512 : 1024,
    color: 0x7684a8,
    clipBias: 0.003,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.set(0, 0, zMid);
  world.add(reflector);

  const floorMat = new THREE.MeshStandardMaterial({
    map: tileTex, color: 0x6a77a0, roughness: 0.28, metalness: 0.6,
    transparent: true, opacity: 0.62, envMapIntensity: 0.0, depthWrite: true,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.004, zMid);
  floor.renderOrder = -3;
  world.add(floor);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x0b1230, roughness: 0.55, metalness: 0.4, envMapIntensity: 0.12 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0x060918, roughness: 0.7, metalness: 0.3, envMapIntensity: 0.08 });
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

  /* Gold ring lights overhead, with a dark metal housing, a haze shaft and a light pool on the floor. */
  const RING_Z = [];
  for (let z = -2; z > Z_BACK + 6; z -= 12) RING_Z.push(z);
  const RING_Y = 7.1, RING_R = 3.0;
  {
    const ringItems = RING_Z.map((z) => ({ y: RING_Y, z, rx: Math.PI / 2 }));
    world.add(instanced(new THREE.TorusGeometry(RING_R, 0.07, 10, 96), new THREE.MeshBasicMaterial({ color: hot(C.warm, 3.2), fog: true }), ringItems));
    world.add(instanced(new THREE.TorusGeometry(RING_R + 0.05, 0.26, 12, 72), new THREE.MeshStandardMaterial({ color: 0x1a1f33, metalness: 1, roughness: 0.28, envMapIntensity: 0.9 }), ringItems.map((r) => ({ ...r, y: RING_Y + 0.12, sz: 0.6 }))));
    const shaftItems = RING_Z.map((z) => ({ y: RING_Y / 2, z }));
    const shaftGeo = new THREE.CylinderGeometry(RING_R, RING_R + 0.9, RING_Y, 40, 1, true);
    world.add(instanced(shaftGeo, glowMaterial(1, 0.075), shaftItems, () => hot(C.warm, 1)));
    const poolGeo = new THREE.PlaneGeometry(1, 1);
    world.add(instanced(poolGeo, glowMaterial(0, 0.22), RING_Z.map((z) => ({ y: 0.02, z, rx: -Math.PI / 2, sx: 8, sy: 8 })), () => hot(C.warm, 1)));
  }

  /* Wall columns with gold light seams, glass panels between them. */
  const COL_Z = [];
  for (let z = 8; z > Z_BACK + 2; z -= 9) COL_Z.push(z);
  {
    const cols = [];
    const seams = [];
    COL_Z.forEach((z) => {
      for (const s of [-1, 1]) {
        cols.push({ x: s * (HALF_W - 0.45), y: HEIGHT / 2, z, sx: 0.9, sy: HEIGHT, sz: 1.1 });
        seams.push({ x: s * (HALF_W - 0.9), y: HEIGHT / 2, z: z + 0.42, sx: 0.04, sy: HEIGHT, sz: 0.04 });
        seams.push({ x: s * (HALF_W - 0.9), y: HEIGHT / 2, z: z - 0.42, sx: 0.04, sy: HEIGHT, sz: 0.04 });
      }
    });
    const box = new THREE.BoxGeometry(1, 1, 1);
    world.add(instanced(box, new THREE.MeshStandardMaterial({ color: 0x0d1226, metalness: 0.85, roughness: 0.35, envMapIntensity: 0.3 }), cols));
    world.add(instanced(box, new THREE.MeshBasicMaterial({ color: hot(C.warm, 2.4), fog: true }), seams));

    const glass = [];
    COL_Z.slice(0, -1).forEach((z) => {
      for (const s of [-1, 1]) glass.push({ x: s * (HALF_W - 0.15), y: 3.0, z: z - 4.5, ry: -s * Math.PI / 2, sx: 4.4, sy: 3.6 });
    });
    const glassMat = new THREE.ShaderMaterial({
      uniforms: { uFog: fogUniform, uTime: timeUniform },
      vertexShader: /* glsl */`
        varying vec2 vUv; varying float vDepth;
        void main(){ vUv = uv; vec4 mv = modelViewMatrix * instanceMatrix * vec4(position,1.0); vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */`
        uniform float uFog; uniform float uTime; varying vec2 vUv; varying float vDepth;
        void main(){
          vec2 e = min(vUv, 1.0 - vUv);
          float m = min(e.x, e.y * 0.8);
          float rim = smoothstep(0.012, 0.0, m) * 1.2 + smoothstep(0.1, 0.0, m) * 0.18;
          float fill = 0.05 + 0.10 * (1.0 - vUv.y) + 0.05 * smoothstep(0.4, 0.0, abs(vUv.x + vUv.y * 0.6 - fract(uTime * 0.03) * 2.0));
          vec3 col = vec3(0.16, 0.34, 1.0) * (fill + rim);
          float fog = exp(-uFog * uFog * vDepth * vDepth);
          gl_FragColor = vec4(col * fog, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    world.add(instanced(new THREE.PlaneGeometry(1, 1), glassMat, glass));
  }

  /* Royal-blue light strips: ceiling edges, floor guide lines; one merged draw. */
  {
    const strips = [
      { x: -5.4, y: HEIGHT - 0.05, w: 0.09, h: 0.05 }, { x: 5.4, y: HEIGHT - 0.05, w: 0.09, h: 0.05 },
      { x: -HALF_W + 0.02, y: HEIGHT - 1.3, w: 0.05, h: 0.08 }, { x: HALF_W - 0.02, y: HEIGHT - 1.3, w: 0.05, h: 0.08 },
      { x: -1.5, y: 0.012, w: 0.05, h: 0.01 }, { x: 1.5, y: 0.012, w: 0.05, h: 0.01 },
    ];
    const g = strips.map((s) => {
      const b = new THREE.BoxGeometry(s.w, s.h, LEN);
      b.translate(s.x, s.y, zMid);
      return b;
    });
    const merged = mergeBoxes(g);
    world.add(new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ color: hot(C.royal, 3.4), fog: true })));
    // a soft blue spill under the ceiling strips and along the floor guides
    const spill = [];
    for (const x of [-5.4, 5.4]) spill.push({ x, y: HEIGHT - 0.25, z: zMid, rx: Math.PI / 2, sx: 1.6, sy: LEN });
    for (const x of [-1.5, 1.5]) spill.push({ x, y: 0.015, z: zMid, rx: -Math.PI / 2, sx: 0.9, sy: LEN });
    world.add(instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(2, 0.55), spill, () => hot(C.royal, 1.4)));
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

  /* The exit: a gold arch with light pouring through it at the end of the corridor. */
  {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.06, 10, 64, Math.PI), new THREE.MeshBasicMaterial({ color: hot(C.warm, 3), fog: false }));
    arch.position.set(0, 4.2, Z_BACK + 0.2);
    const legGeo = new THREE.BoxGeometry(0.12, 4.2, 0.12);
    const legMat = arch.material;
    const legL = new THREE.Mesh(legGeo, legMat); legL.position.set(-2.2, 2.1, Z_BACK + 0.2);
    const legR = new THREE.Mesh(legGeo, legMat); legR.position.set(2.2, 2.1, Z_BACK + 0.2);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 6.4), glowMaterial(3, 0.9));
    door.position.set(0, 3.2, Z_BACK + 0.1);
    door.material.uniforms.uColor.value.copy(hot(C.royal, 1.6)).lerp(new THREE.Color(0.5, 0.7, 1.4), 0.35);
    world.add(arch, legL, legR, door);
  }

  /* ---------- pedestals (one instanced body, glowing tops, gold rims) ---------- */
  const pedestals = [];
  function addPedestal(x, z, r, h) { pedestals.push({ x, z, r, h }); return h; }
  // Decorative pedestals along the walls, as in the art direction.
  for (let z = 2; z > Z_BACK + 10; z -= 12) {
    if (z < -32 && z > -112) continue; // keep the match pillars and the squad arc clear
    if (z < -126 && z > -150) continue; // and the trophy room
    if (z < -158) continue; // and the coach's office
    for (const s of [-1, 1]) addPedestal(s * 6.3, z - 6, 0.95, 0.32);
  }

  let pedestalMeshes = null;
  function buildPedestals() {
    if (pedestalMeshes) pedestalMeshes.forEach((m) => { world.remove(m); m.geometry.dispose(); });
    const body = instanced(new THREE.CylinderGeometry(1, 1.04, 1, 48), new THREE.MeshStandardMaterial({ color: 0x10142a, metalness: 0.95, roughness: 0.22, envMapIntensity: 1.0 }),
      pedestals.map((p) => ({ x: p.x, y: p.h / 2, z: p.z, sx: p.r, sy: p.h, sz: p.r })));
    const rims = [];
    pedestals.forEach((p) => {
      rims.push({ x: p.x, y: p.h, z: p.z, rx: Math.PI / 2, sx: p.r * 0.93, sy: p.r * 0.93, sz: 1 });
      rims.push({ x: p.x, y: 0.02, z: p.z, rx: Math.PI / 2, sx: p.r * 1.16, sy: p.r * 1.16, sz: 1 });
    });
    const rim = instanced(new THREE.TorusGeometry(1, 0.022, 6, 64), new THREE.MeshBasicMaterial({ color: hot(C.warm, 3.2), fog: true }), rims);
    const tops = instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(0, 1.1),
      pedestals.map((p) => ({ x: p.x, y: p.h + 0.012, z: p.z, rx: -Math.PI / 2, sx: p.r * 1.9, sy: p.r * 1.9 })), () => hot(C.warm, 1.2));
    const halo = instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(0, 0.35),
      pedestals.map((p) => ({ x: p.x, y: 0.03, z: p.z, rx: -Math.PI / 2, sx: p.r * 4.2, sy: p.r * 4.2 })), () => hot(C.warm, 1));
    // vertical light streaks on the floor in front of each pedestal (the "wet" reflection of its glow)
    const streaks = instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(2, 0.28),
      pedestals.map((p) => ({ x: p.x, y: 0.025, z: p.z + p.r * 1.6, rx: -Math.PI / 2, sx: p.r * 1.2, sy: p.r * 4.5 })), () => hot(C.warm, 1));
    pedestalMeshes = [body, rim, tops, halo, streaks];
    pedestalMeshes.forEach((m) => world.add(m));
  }
  buildPedestals();

  /* ---------- lights ---------- */
  scene.add(new THREE.HemisphereLight(0x3a4f9a, 0x05070f, 0.32));
  const camLight = new THREE.PointLight(C.warm, 26, 16, 1.6); // walks ahead of the visitor
  scene.add(camLight);
  const crestLight = new THREE.PointLight(C.warm, 30, 14, 1.6);
  crestLight.position.set(0, 4.6, -12.5);
  const trophyLight = new THREE.PointLight(C.warm, 34, 14, 1.6);
  trophyLight.position.set(-0.5, 4.4, -136);
  const blueLight = new THREE.PointLight(C.royal, 30, 22, 1.4);
  blueLight.position.set(0, 3.0, -97);
  scene.add(crestLight, trophyLight, blueLight);

  /* ---------- dust (one draw) ---------- */
  const DUST = isMobile ? 650 : 1400;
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
          gl_PointSize = uPx * (1.2 + seed * 2.4) * (8.0 / max(d, 0.5));
          vA = smoothstep(0.4, 2.0, d) * exp(-0.0016 * d * d) * (0.35 + 0.65 * fract(seed * 7.3));
          vSeed = seed;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`
        varying float vA; varying float vSeed;
        void main(){
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = pow(clamp(1.0 - d, 0.0, 1.0), 2.0) * vA;
          vec3 col = mix(vec3(1.0, 0.78, 0.38), vec3(0.45, 0.62, 1.0), step(0.62, vSeed));
          gl_FragColor = vec4(col * a * 0.9, 1.0);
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

  /* ---------- canvas labels ---------- */
  const FONT_UI = '"Rubik", "Segoe UI", Arial, sans-serif';
  const FONT_NUM = '"IBM Plex Mono", ui-monospace, Menlo, monospace';
  const FONT_DISPLAY = '"Karantina", "Rubik", sans-serif';
  const fontsReady = Promise.race([doc.fonts ? doc.fonts.ready : Promise.resolve(), new Promise((r) => setTimeout(r, 1800))]);

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  /* Portrait card: avatar (or monogram), FIFA name, position, our rating with its label. */
  function portraitCanvas({ img, monogram, name, sub, rating, ratingLabel = 'הדירוג שלנו' }) {
    const W = 512, H = 720;
    const cv = doc.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, 'rgba(33,82,208,0.30)');
    grad.addColorStop(0.62, 'rgba(10,18,48,0.55)');
    grad.addColorStop(1, 'rgba(5,7,15,0.85)');
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.save();
    roundRect(g, 28, 28, W - 56, W - 56, 22); g.clip();
    if (img) {
      g.drawImage(img, 28, 28, W - 56, W - 56);
    } else {
      const rg = g.createRadialGradient(W / 2, W / 2 - 20, 20, W / 2, W / 2, W / 2);
      rg.addColorStop(0, 'rgba(247,222,10,0.28)'); rg.addColorStop(1, 'rgba(10,18,48,0.2)');
      g.fillStyle = rg; g.fillRect(28, 28, W - 56, W - 56);
      g.fillStyle = '#f7de0a';
      g.font = `700 220px ${FONT_DISPLAY}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(monogram || '?', W / 2, W / 2 + 10);
    }
    g.restore();
    // fade the bottom of the portrait into the label area
    const fade = g.createLinearGradient(0, W - 160, 0, W - 28);
    fade.addColorStop(0, 'rgba(5,7,15,0)'); fade.addColorStop(1, 'rgba(5,7,15,0.75)');
    g.fillStyle = fade; g.fillRect(28, W - 160, W - 56, 132);

    g.textBaseline = 'alphabetic';
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.font = `600 44px ${FONT_UI}`;
    g.fillText(name || '', W / 2, W + 34, W - 60);
    g.direction = 'rtl';
    if (sub) {
      g.fillStyle = 'rgba(232,181,74,0.95)';
      g.font = `500 28px ${FONT_UI}`;
      g.fillText(sub, W / 2, W + 76, W - 60);
    }
    if (rating) {
      g.font = `500 26px ${FONT_UI}`;
      g.fillStyle = 'rgba(200,212,255,0.85)';
      g.textAlign = 'right';
      g.fillText(ratingLabel, W - 40, H - 34);
      g.direction = 'ltr';
      g.textAlign = 'left';
      g.fillStyle = '#f7de0a';
      g.font = `600 58px ${FONT_NUM}`;
      g.fillText(rating, 40, H - 28);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  function labelSprite(text, color, sub) {
    const cv = doc.createElement('canvas');
    cv.width = 512; cv.height = 256;
    const g = cv.getContext('2d');
    g.textAlign = 'center';
    g.fillStyle = color;
    g.shadowColor = color; g.shadowBlur = 24;
    g.font = `600 120px ${FONT_NUM}`;
    g.fillText(text, 256, 140);
    if (sub) {
      g.shadowBlur = 0;
      g.direction = 'rtl';
      g.fillStyle = 'rgba(220,228,255,0.9)';
      g.font = `500 38px ${FONT_UI}`;
      g.fillText(sub, 256, 214, 480);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: true }));
    sp.scale.set(2.0, 1.0, 1);
    return sp;
  }

  /* ---------- exhibits ---------- */
  const exhibits = new THREE.Group();
  world.add(exhibits);
  const panels = []; // { mesh, tag, base, normal, seed, hover }
  const spinners = []; // objects rotating slowly
  const floaters = []; // objects bobbing gently

  function addHolo(tex, { w, h, pos, lookAt, tag = null, seed = Math.random() }) {
    const mat = holoMaterial(tex, seed);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.copy(pos);
    if (lookAt) mesh.lookAt(lookAt);
    exhibits.add(mesh);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.quaternion);
    const item = { mesh, tag, base: pos.clone(), normal, seed, hover: 0, w, h };
    panels.push(item);
    floaters.push({ obj: mesh, base: pos.y, amp: 0.06, speed: 0.7 + seed * 0.5, phase: seed * 6.28 });
    return item;
  }

  /* Behind-panel glow, one instanced draw for every hologram. */
  let panelGlow = null;
  function buildPanelGlow() {
    if (panelGlow) { exhibits.remove(panelGlow); panelGlow.geometry.dispose(); }
    panelGlow = instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(0, 0.5), panels.map((p) => {
      const back = p.base.clone().addScaledVector(p.normal, -0.08);
      const e = new THREE.Euler().setFromQuaternion(p.mesh.quaternion);
      return { x: back.x, y: back.y, z: back.z, rx: e.x, ry: e.y, rz: e.z, sx: p.w * 2.2, sy: p.h * 1.7 };
    }), () => hot(C.royal, 1.5));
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
        new THREE.MeshStandardMaterial({ color: 0x0b1230, metalness: 0.7, roughness: 0.25, envMapIntensity: 0.8 }),
        new THREE.MeshStandardMaterial({ color: 0x0b1230, metalness: 0.7, roughness: 0.25, envMapIntensity: 0.8 }),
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
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.45, 5.2, 40, 1, true), glowMaterial(1, 0.22));
    beam.material.uniforms.uColor.value.copy(hot(C.warm, 1.1));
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
  addPedestal(TROPHY.x, TROPHY.z, 1.1, 1.0);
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
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.6, 0.28, 48), new THREE.MeshStandardMaterial({ color: 0x0b1230, metalness: 0.8, roughness: 0.25 }));
    plinth.position.y = -0.1;
    g.add(plinth);
    g.position.y = -0.93;
    g.scale.setScalar(1.25);
    const wrap = new THREE.Group();
    wrap.add(g);
    return wrap;
  }
  {
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.1, 5.0, 40, 1, true), glowMaterial(1, 0.25));
    beam.material.uniforms.uColor.value.copy(hot(C.warm, 1.1));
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

  /* Hall 2 geometry: the squad arc. */
  const ARC_C = new THREE.Vector3(0, 0, -96), ARC_R = 6.0;
  const ARC_ANG = [-67, -49, -31, -13, 13, 31, 49, 67].map((d) => THREE.MathUtils.degToRad(d));
  const PANEL_W = 1.7, PANEL_H = 2.4, PANEL_Y = 0.45 + 0.25 + PANEL_H / 2;

  async function buildExhibits(M) {
    await fontsReady;
    const squad = Array.isArray(M.squad) ? M.squad.slice(0, 8) : [];
    const matches = (M.day && Array.isArray(M.day.matches)) ? M.day.matches.slice(0, 12) : [];

    /* Hall 1: result pillars (height = our goals, color = result), in the order they were played. */
    if (matches.length) {
      const n = matches.length;
      const z0 = -40, z1 = -70;
      const bodies = [], caps = [], rungs = [], cores = [];
      matches.forEach((m, i) => {
        const side = i % 2 === 0 ? -1 : 1;
        const z = n === 1 ? (z0 + z1) / 2 : z0 + (z1 - z0) * (i / (n - 1));
        const x = side * 4.5;
        const our = Math.max(0, Number(m.our) || 0);
        const h = 0.7 + Math.min(our, 8) * 0.75;
        const col = C[m.result] || C.draw;
        addPedestal(x, z, 0.95, 0.18);
        bodies.push({ x, y: 0.18 + h / 2, z, sx: 0.9, sy: h, sz: 0.9, col });
        caps.push({ x, y: 0.18 + h + 0.05, z, sx: 0.98, sy: 0.1, sz: 0.98, col });
        cores.push({ x, y: 0.18 + h / 2, z, sx: 0.5, sy: h, col, ry: 0 });
        for (let gI = 1; gI <= Math.min(our, 8); gI++) rungs.push({ x, y: 0.18 + 0.7 + (gI - 0.5) * 0.75, z, sx: 0.94, sy: 0.035, sz: 0.94, col });
        const sp = labelSprite(`${our}–${Math.max(0, Number(m.opp) || 0)}`, `#${col.getHexString()}`, m.oppName ? `מול ${m.oppName}` : '');
        sp.position.set(x, 0.18 + h + 0.95, z);
        exhibits.add(sp);
        floaters.push({ obj: sp, base: sp.position.y, amp: 0.05, speed: 0.9, phase: i });
      });
      const glassBody = new THREE.MeshStandardMaterial({ color: 0x11183a, metalness: 0.6, roughness: 0.12, envMapIntensity: 1.1, transparent: true, opacity: 0.88 });
      exhibits.add(instanced(new THREE.BoxGeometry(1, 1, 1), glassBody, bodies, (b) => b.col.clone().lerp(new THREE.Color(0.1, 0.12, 0.25), 0.7)));
      exhibits.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true }), caps, (b) => hot(b.col, 2.6)));
      if (rungs.length) exhibits.add(instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: true }), rungs, (b) => hot(b.col, 1.6)));
      // inner light column, seen through the glass on both axes
      const coreItems = [];
      cores.forEach((c) => { coreItems.push({ ...c, ry: 0 }); coreItems.push({ ...c, ry: Math.PI / 2 }); });
      exhibits.add(instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(2, 0.55), coreItems, (b) => hot(b.col, 1.2)));
      // floor pools in the result color
      exhibits.add(instanced(new THREE.PlaneGeometry(1, 1), glowMaterial(0, 0.5),
        bodies.map((b) => ({ x: b.x, y: 0.03, z: b.z, rx: -Math.PI / 2, sx: 4.5, sy: 4.5, col: b.col })), (b) => b.col.clone()));
    }

    /* Hall 2: the squad as holograms in an arc, facing the visitor. */
    const imgs = await Promise.all(squad.map((p) => loadImage(p.avatar)));
    squad.forEach((p, i) => {
      const a = ARC_ANG[i + Math.floor((8 - squad.length) / 2)] ?? ARC_ANG[i % 8];
      const pos = new THREE.Vector3(ARC_C.x + Math.sin(a) * ARC_R, PANEL_Y, ARC_C.z - Math.cos(a) * ARC_R);
      addPedestal(pos.x, pos.z, 0.62, 0.45);
      const tex = portraitCanvas({ img: imgs[i], monogram: p.monogram, name: p.name, sub: p.pos, rating: p.ratingText || (p.rating != null ? String(p.rating) : '') });
      addHolo(tex, { w: PANEL_W, h: PANEL_H, pos, lookAt: new THREE.Vector3(ARC_C.x, PANEL_Y, ARC_C.z + 4), tag: p.tag, seed: i / 8 + 0.05 });
    });

    /* Hall 3: the standout of the day beside the trophy. */
    const st = M.standout;
    if (st) {
      const img = await loadImage(st.avatar);
      const pos = new THREE.Vector3(2.5, PANEL_Y, -136.5);
      addPedestal(pos.x, pos.z, 0.62, 0.45);
      const tex = portraitCanvas({ img, monogram: (st.name || '?').slice(0, 2), name: st.name, sub: 'מצטיין היום', rating: st.ratingText || '' });
      addHolo(tex, { w: PANEL_W, h: PANEL_H, pos, lookAt: new THREE.Vector3(-1.6, PANEL_Y, -128), tag: st.tag || null, seed: 0.77 });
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

  /* ---------- camera path ---------- */
  // 11 keys: each hall boundary and each hall middle (t = (hall + local) / 5).
  const P = (x, y, z) => new THREE.Vector3(x, y, z);
  const POS = [
    P(0, 2.1, 5), P(0, 2.3, -2), P(2.4, 2.3, -24),
    P(-0.6, 2.0, -47), P(0, 2.2, -72),
    P(0, 2.4, -90), P(0, 2.2, -101),
    P(-1.3, 2.2, -129), P(-2.6, 2.2, -150),
    P(0, 2.4, -160), P(0, 2.5, -164.5),
  ];
  const LOOK = [
    P(0, 2.7, -14), P(0, 2.75, -14), P(0, 1.6, -44),
    P(0.5, 1.5, -62), P(0, 2.0, -100),
    P(0, 1.9, -102), P(0, 1.9, -124),
    P(0.9, 1.9, -138.5), P(0, 2.4, -172),
    P(0, 2.6, -172), P(0, 2.6, -176),
  ];
  const posCurve = new THREE.CatmullRomCurve3(POS, false, 'centripetal');
  const lookCurve = new THREE.CatmullRomCurve3(LOOK, false, 'centripetal');

  const state = {
    t: 0, hall: 0, local: 0,
    camPos: new THREE.Vector3(), camLook: new THREE.Vector3(),
    tgtPos: new THREE.Vector3(), tgtLook: new THREE.Vector3(),
    focus: null, focusT: 0,
    px: 0, py: 0, pxT: 0, pyT: 0,
  };
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpDir = new THREE.Vector3();

  /* Portrait screens: the overlay cards sit in the lower half, so frame exhibits in the upper band. */
  const portraitF = () => THREE.MathUtils.clamp((1.05 - camera.aspect) / 0.6, 0, 1);
  function aspectPull(t) {
    const f = portraitF();
    const x = t * 5;
    const bump = Math.exp(-(((x - 2.5) / 0.7) ** 2));
    return f * (1.2 + 3.4 * bump);
  }

  function pathAt(t, outPos, outLook) {
    t = THREE.MathUtils.clamp(t, 0, 1);
    posCurve.getPoint(t, outPos);
    lookCurve.getPoint(t, outLook);
    const pull = aspectPull(t);
    if (pull > 0) {
      tmpDir.subVectors(outPos, outLook).setY(0).normalize();
      outPos.addScaledVector(tmpDir, pull);
      outPos.y += pull * 0.08;
    }
    // Wide screens: the overlay cards sit on the left, so nudge the subject right of centre.
    const wide = THREE.MathUtils.clamp((camera.aspect - 1.1) / 0.4, 0, 1) * THREE.MathUtils.smoothstep(t, 0.12, 0.2); // the entrance keeps the crest centred
    if (wide > 0) {
      tmpDir.subVectors(outLook, outPos).setY(0).normalize();
      outLook.x += tmpDir.z * wide * 0.09 * outPos.distanceTo(outLook);
      outLook.z -= tmpDir.x * wide * 0.09 * outPos.distanceTo(outLook);
    }
    const f = portraitF();
    const squadBump = Math.exp(-(((t * 5 - 2.5) / 0.7) ** 2));
    outLook.y -= f * (0.9 + 0.5 * squadBump);
    outPos.y += f * 0.45;
  }

  function computeTarget() {
    if (state.focus) {
      const p = state.focus;
      const dist = camera.aspect < 0.8 ? 5.6 : 5.2;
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
    const t = reduced ? (state.hall + 0.5) / 5 : state.t;
    pathAt(t, state.tgtPos, state.tgtLook);
  }

  function snapCamera() {
    computeTarget();
    state.camPos.copy(state.tgtPos);
    state.camLook.copy(state.tgtLook);
  }

  /* ---------- events from the director ---------- */
  let lastHall = 0;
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
  }, { passive: true });

  /* ---------- sizing & quality ---------- */
  let quality = 2; // 2: mirror floor, full dust; 1: no mirror; 0: DPR 1, half dust
  function dpr() { return Math.min(window.devicePixelRatio || 1, quality === 0 ? 1 : DPR_CAP); }
  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setPixelRatio(dpr());
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = camera.aspect < 0.75 ? 72 : camera.aspect < 1.1 ? 62 : 52;
    camera.updateProjectionMatrix();
    dust.material.uniforms.uPx.value = renderer.getPixelRatio() * (h / 900) * 2.2;
    requestFrames(3);
    wake();
  }
  function applyQuality() {
    reflector.visible = quality >= 2;
    floorMat.opacity = quality >= 2 ? 0.62 : 1;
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

    const settling = state.camPos.distanceToSquared(state.tgtPos) > 1e-5 || Math.abs(state.px - state.pxT) > 1e-3;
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
    window.__sceneDebug = { renderer, get quality() { return quality; }, setQuality(q) { quality = q; qualityLocked = true; applyQuality(); } };
  }
}
