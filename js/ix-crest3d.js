/*
 * The 3D crest in the overview hero (ES module, imported on demand by js/ix-home.js).
 * One mesh (assets/3d/crest.glb, Higgsfield; painted on the front only, so it sways ±35° instead of turning),
 * enamel-like material so the gold and blue stay saturated (tuned as in demo2/scene.js), a key light and a soft gold rim.
 * Small transparent canvas, DPR capped, renders only while active. One draw call per frame.
 * Textures are decoded with createImageBitmap straight from the GLB bytes, so no blob: URLs are needed under the site's CSP.
 */
import * as THREE from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/loaders/GLTFLoader.js';
import { RoomEnvironment } from '../vendor/three/environments/RoomEnvironment.js';

const SWAY = 0.61;   /* ±35° */
const SPEED = 0.45;  /* radians of phase per second */

/* GLTFLoader plugin: embedded images -> ImageBitmap without URL.createObjectURL. */
function bitmapTextures(parser) {
  return {
    name: 'IX_bitmap_textures',
    loadTexture(textureIndex) {
      const json = parser.json;
      const def = json.textures[textureIndex];
      const src = def && json.images[def.source];
      if (!src || src.bufferView === undefined || typeof createImageBitmap !== 'function') return null;
      return parser.getDependency('bufferView', src.bufferView)
        .then((buf) => createImageBitmap(new Blob([buf], { type: src.mimeType }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
        .then((bmp) => {
          const t = new THREE.Texture(bmp);
          t.flipY = false;
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = THREE.RepeatWrapping;
          t.magFilter = THREE.LinearFilter;
          t.minFilter = THREE.LinearMipmapLinearFilter;
          t.generateMipmaps = true;
          t.needsUpdate = true;
          parser.associations.set(t, { textures: textureIndex });
          return t;
        });
    },
  };
}

export async function mountCrest(host, opts = {}) {
  const maxDpr = opts.maxDpr || 1.5;
  const url = new URL('../assets/3d/crest.glb', import.meta.url).href;

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0, 5.6);

  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(1.5, 2, 4);
  const rim = new THREE.DirectionalLight(0xf2c14e, 2.2); /* subtle gold rim from behind and above */
  rim.position.set(-2.5, 2.5, -3);
  scene.add(key, rim, new THREE.AmbientLight(0xffffff, 0.25));

  const loader = new GLTFLoader();
  loader.register(bitmapTextures);
  const gltf = await loader.loadAsync(url);
  const obj = gltf.scene;
  let textured = false;
  obj.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const m = o.material;
    if (m.map) {
      textured = true;
      m.map.anisotropy = 4;
      m.map.colorSpace = THREE.SRGBColorSpace;
      m.map.needsUpdate = true;
    }
    /* painted enamel badge: keep the club colours saturated instead of milky under the light (demo2/scene.js) */
    m.roughness = 0.42; m.metalness = 0.55; m.envMapIntensity = 0.55;
    m.color = new THREE.Color(0x8a8070);
    m.emissive = new THREE.Color(0xffffff); m.emissiveMap = m.map || null; m.emissiveIntensity = 0.38;
    m.needsUpdate = true;
  });
  if (!textured) { renderer.dispose(); throw new Error('crest textures did not decode'); }

  /* centre and scale to a 2.2-unit badge */
  const box = new THREE.Box3().setFromObject(obj);
  const dim = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const k = 2.2 / Math.max(dim.x, dim.y, dim.z || 1e-3);
  obj.position.sub(center.multiplyScalar(k));
  obj.scale.setScalar(k);
  const pivot = new THREE.Group();
  pivot.add(obj);
  scene.add(pivot);

  host.appendChild(canvas);
  let w = 0; let h = 0;
  function size() {
    const cw = host.clientWidth; const ch = host.clientHeight;
    if (!cw || !ch || (cw === w && ch === h)) return;
    w = cw; h = ch;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = window.ResizeObserver ? new ResizeObserver(() => { size(); if (!active) draw(performance.now()); }) : null;
  if (ro) ro.observe(host);
  size();

  let active = false;
  let raf = 0;
  let phase = 0;
  let last = 0;
  function draw(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    phase += dt * SPEED;
    pivot.rotation.y = Math.sin(phase) * SWAY;
    pivot.rotation.x = Math.sin(phase * 0.7) * 0.05;
    pivot.position.y = Math.sin(phase * 1.3) * 0.05;
    renderer.render(scene, camera);
  }
  function loop(now) {
    raf = 0;
    if (!active) return;
    draw(now);
    raf = requestAnimationFrame(loop);
  }
  draw(performance.now());

  return {
    setActive(on) {
      if (on === active) return;
      active = on;
      last = 0;
      if (on && !raf) raf = requestAnimationFrame(loop);
      if (!on && raf) { cancelAnimationFrame(raf); raf = 0; }
    },
    dispose() {
      this.setActive(false);
      if (ro) ro.disconnect();
      envRT.dispose();
      renderer.dispose();
      canvas.remove();
    },
    get drawCalls() { return renderer.info.render.calls; },
  };
}
