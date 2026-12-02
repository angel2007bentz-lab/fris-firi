import * as THREE from 'three';

/**
 * Crea y configura la escena 3D cyberpunk, la cámara y el renderizador WebGL.
 * @param {HTMLCanvasElement} canvas - Elemento canvas donde se renderizará el juego.
 * @returns {{ scene: THREE.Scene, camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer, dispose: () => void }}
 */
export function createCyberScene(canvas) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050711);
  scene.fog = new THREE.FogExp2(0x070a18, 0.011);

  const camera = new THREE.PerspectiveCamera(
    68,
    window.innerWidth / window.innerHeight,
    0.1,
    400
  );
  camera.position.set(0, 26, 48);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  setupCyberLights(scene);

  const onResize = () => {
    const width = window.innerWidth;
    const height = Math.max(window.innerHeight, 1);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
  };

  window.addEventListener('resize', onResize);

  const dispose = () => {
    window.removeEventListener('resize', onResize);
    renderer.dispose();
  };

  return { scene, camera, renderer, dispose };
}

/**
 * Añade iluminación nocturna futurista (luna fría + luces de acento cian/magenta).
 * @param {THREE.Scene} scene
 */
function setupCyberLights(scene) {
  const hemiLight = new THREE.HemisphereLight(0x2d4b8e, 0x11071f, 0.75);
  scene.add(hemiLight);

  const moonLight = new THREE.DirectionalLight(0x7cc8ff, 1.35);
  moonLight.position.set(45, 75, 35);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.width = 2048;
  moonLight.shadow.mapSize.height = 2048;
  moonLight.shadow.camera.near = 10;
  moonLight.shadow.camera.far = 220;
  const shadowExtent = 95;
  moonLight.shadow.camera.left = -shadowExtent;
  moonLight.shadow.camera.right = shadowExtent;
  moonLight.shadow.camera.top = shadowExtent;
  moonLight.shadow.camera.bottom = -shadowExtent;
  scene.add(moonLight);

  const cyanAccent = new THREE.PointLight(0x00f0ff, 65, 110, 1.5);
  cyanAccent.position.set(-28, 16, -24);
  scene.add(cyanAccent);

  const magentaAccent = new THREE.PointLight(0xff007f, 65, 110, 1.5);
  magentaAccent.position.set(28, 16, 24);
  scene.add(magentaAccent);
}
