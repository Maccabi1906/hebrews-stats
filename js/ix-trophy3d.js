/*
 * The 3D trophy beside today's standout (ES module, imported on demand by js/ix-moments.js).
 * assets/3d/trophy.glb (Higgsfield, painted all around, so it turns a full slow turntable), polished gold as in tour/scene.js,
 * a key light and a soft gold fill. Small transparent canvas, DPR capped, renders only while active.
 * Textures are decoded with createImageBitmap straight from the GLB bytes (same approach as js/ix-crest3d.js),
 * so no blob: URLs are needed under the site's CSP. The parsed model is cached; each mount gets its own renderer
 * and is disposed when its view is left.
 */
import * as THREE from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/loaders/GLTFLoader.js';
import { RoomEnvironment } from '../vendor/three/environments/RoomEnvironment.js';

const SPEED = 0.42; /* radians per second: a full turn in about 15 seconds */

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

let modelPromise = null;
function loadModel() {
  if (!modelPromise) {
    const loader = new GLTFLoader();
    loader.register(bitmapTextures);
    modelPromise = loader.loadAsync(new URL('../assets/3d/trophy.glb', import.meta.url).href).then((gltf) => {
      const obj = gltf.scene;
      let textured = false;
      obj.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        const m = o.material;
        if (m.map) { textured = true; m.map.colorSpace = THREE.SRGBColorSpace; m.map.anisotropy = 4; m.map.needsUpdate = true; }
        /* polished gold: the ORM map already marks the metal (tour/scene.js) */
        m.roughness = 0.75; m.envMapIntensity = 1.5;
        m.color = new THREE.Color(0xffe7a8);
        m.needsUpdate = true;
      });
      if (!textured) throw new Error('trophy textures did not decode');
      const box = new THREE.Box3().setFromObject(obj);
      const dim = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const k = 2.0 / Math.max(dim.x, dim.y, dim.z || 1e-3); /* 2 units tall */
      obj.position.sub(center.multiplyScalar(k));
      obj.scale.setScalar(k);
      return obj;
    });
    modelPromise.catch(() => { modelPromise = null; });
  }
  return modelPromise;
}

export async function mountTrophy(host, opts = {}) {
  const maxDpr = opts.maxDpr || 1.5;
  const model = await loadModel();

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  camera.position.set(0, 0.25, 5.4);
  camera.lookAt(0, 0, 0);

  const key = new THREE.DirectionalLight(0xfff4dc, 1.2);
  key.position.set(1.8, 2.4, 4);
  const gold = new THREE.PointLight(0xf2c14e, 6, 9, 1.4); /* soft gold fill from the side */
  gold.position.set(-2.2, 1.2, 2.2);
  const rim = new THREE.DirectionalLight(0xf2c14e, 1.6);
  rim.position.set(0, 3, -3);
  scene.add(key, gold, rim, new THREE.AmbientLight(0xffffff, 0.2));

  const pivot = new THREE.Group();
  pivot.add(model.clone());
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
  let active = false;
  let raf = 0;
  let last = 0;
  let angle = 0.6;
  function draw(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    angle += dt * SPEED;
    pivot.rotation.y = angle;
    pivot.position.y = Math.sin(angle * 1.7) * 0.04;
    renderer.render(scene, camera);
  }
  function loop(now) {
    raf = 0;
    if (!active) return;
    draw(now);
    raf = requestAnimationFrame(loop);
  }
  const ro = window.ResizeObserver ? new ResizeObserver(() => { size(); if (!active) draw(performance.now()); }) : null;
  if (ro) ro.observe(host);
  size();
  draw(performance.now());

  return {
    host,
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
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
