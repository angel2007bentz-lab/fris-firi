import * as THREE from 'three';

const ARENA_SIZE = 180;
const ARENA_RADIUS = 86;

/**
 * Construye la arena urbana cyberpunk con edificios, coberturas y colisionadores AABB.
 * @param {THREE.Scene} scene
 * @returns {{
 *   arenaRadius: number,
 *   colliders: THREE.Box3[],
 *   spawnPoints: THREE.Vector3[],
 *   stormRing: THREE.Mesh,
 *   update: (elapsedTime: number) => void
 * }}
 */
export function buildCyberWorld(scene) {
  const colliders = [];
  const animatedPads = [];

  createGround(scene);
  createBuildings(scene, colliders);
  createTacticalCovers(scene, colliders);
  createLootPads(scene, animatedPads);
  const stormRing = createStormPerimeter(scene);

  const spawnPoints = [
    new THREE.Vector3(0, 0, 18),
    new THREE.Vector3(-24, 0, -18),
    new THREE.Vector3(24, 0, -18),
    new THREE.Vector3(-42, 0, 26),
    new THREE.Vector3(42, 0, 26),
    new THREE.Vector3(0, 0, -48)
  ];

  const update = (elapsedTime) => {
    for (let i = 0; i < animatedPads.length; i += 1) {
      const pad = animatedPads[i];
      pad.rotation.y = elapsedTime * 1.1 + i;
      pad.position.y = 0.25 + Math.sin(elapsedTime * 2.4 + i) * 0.08;
    }
    stormRing.material.opacity = 0.24 + Math.sin(elapsedTime * 2.0) * 0.05;
  };

  return {
    arenaRadius: ARENA_RADIUS,
    colliders,
    spawnPoints,
    stormRing,
    update
  };
}

/**
 * Crea el suelo asfáltico oscuro con retícula neón futurista.
 * @param {THREE.Scene} scene
 */
function createGround(scene) {
  const floorGeo = new THREE.PlaneGeometry(ARENA_SIZE, ARENA_SIZE);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x090d1c,
    roughness: 0.72,
    metalness: 0.35
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const mainGrid = new THREE.GridHelper(ARENA_SIZE, 36, 0x00f0ff, 0x162447);
  mainGrid.position.y = 0.02;
  scene.add(mainGrid);

  // Plataforma central elevada de la Plaza Cero
  const plazaGeo = new THREE.CylinderGeometry(12, 13.5, 0.4, 8);
  const plazaMat = new THREE.MeshStandardMaterial({
    color: 0x101830,
    roughness: 0.5,
    metalness: 0.6
  });
  const plaza = new THREE.Mesh(plazaGeo, plazaMat);
  plaza.position.set(0, 0.2, 0);
  plaza.receiveShadow = true;
  scene.add(plaza);

  const ringGeo = new THREE.RingGeometry(11.6, 12.1, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    side: THREE.DoubleSide
  });
  const plazaRing = new THREE.Mesh(ringGeo, ringMat);
  plazaRing.rotation.x = -Math.PI / 2;
  plazaRing.position.y = 0.42;
  scene.add(plazaRing);
}

/**
 * Genera bloques de edificios cyberpunk con bordes emisivos y registra sus Box3.
 * @param {THREE.Scene} scene
 * @param {THREE.Box3[]} colliders
 */
function createBuildings(scene, colliders) {
  const layout = [
    { x: -28, z: -28, w: 12, h: 24, d: 12, color: 0x00f0ff },
    { x: 28, z: -28, w: 14, h: 30, d: 12, color: 0xff007f },
    { x: -30, z: 28, w: 12, h: 20, d: 14, color: 0xff007f },
    { x: 30, z: 28, w: 12, h: 26, d: 12, color: 0x00f0ff },
    { x: 0, z: -56, w: 22, h: 34, d: 12, color: 0xfcee0a },
    { x: -56, z: 0, w: 12, h: 28, d: 20, color: 0x00f0ff },
    { x: 56, z: 0, w: 12, h: 28, d: 20, color: 0xff007f },
    { x: 0, z: 58, w: 20, h: 22, d: 10, color: 0x00f0ff }
  ];

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x0f1529,
    roughness: 0.45,
    metalness: 0.65
  });

  for (const spec of layout) {
    const geo = new THREE.BoxGeometry(spec.w, spec.h, spec.d);
    const mesh = new THREE.Mesh(geo, baseMat);
    mesh.position.set(spec.x, spec.h / 2, spec.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    // Contorno neón tipo wireframe de aristas
    const edges = new THREE.EdgesGeometry(geo);
    const lineMat = new THREE.LineBasicMaterial({ color: spec.color });
    const neonOutline = new THREE.LineSegments(edges, lineMat);
    mesh.add(neonOutline);

    // Franja luminosa superior
    const bandGeo = new THREE.BoxGeometry(spec.w + 0.2, 0.55, spec.d + 0.2);
    const bandMat = new THREE.MeshBasicMaterial({ color: spec.color });
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.y = spec.h * 0.36;
    mesh.add(band);

    mesh.updateMatrixWorld(true);
    colliders.push(new THREE.Box3().setFromObject(mesh));
  }
}

/**
 * Añade barricadas y contenedores tácticos bajos para cobertura en tiroteos.
 * @param {THREE.Scene} scene
 * @param {THREE.Box3[]} colliders
 */
function createTacticalCovers(scene, colliders) {
  const covers = [
    { x: -12, z: 8, w: 4.5, h: 1.8, d: 1.4, ry: 0.35, color: 0x00f0ff },
    { x: 12, z: 8, w: 4.5, h: 1.8, d: 1.4, ry: -0.35, color: 0xff007f },
    { x: -12, z: -10, w: 4.5, h: 1.8, d: 1.4, ry: -0.4, color: 0xff007f },
    { x: 12, z: -10, w: 4.5, h: 1.8, d: 1.4, ry: 0.4, color: 0x00f0ff },
    { x: -24, z: 4, w: 3.2, h: 2.2, d: 3.2, ry: 0, color: 0xfcee0a },
    { x: 24, z: -4, w: 3.2, h: 2.2, d: 3.2, ry: 0, color: 0xfcee0a }
  ];

  const coverMat = new THREE.MeshStandardMaterial({
    color: 0x18233f,
    roughness: 0.55,
    metalness: 0.5
  });

  for (const c of covers) {
    const geo = new THREE.BoxGeometry(c.w, c.h, c.d);
    const mesh = new THREE.Mesh(geo, coverMat);
    mesh.position.set(c.x, c.h / 2, c.z);
    mesh.rotation.y = c.ry;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    const edges = new THREE.EdgesGeometry(geo);
    mesh.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: c.color })));

    mesh.updateMatrixWorld(true);
    colliders.push(new THREE.Box3().setFromObject(mesh));
  }
}

/**
 * Coloca balizas de loot futuristas (visuales en Fase 1, interactivas en Fase 3).
 * @param {THREE.Scene} scene
 * @param {THREE.Mesh[]} animatedPads
 */
function createLootPads(scene, animatedPads) {
  const positions = [
    [0, 0],
    [-18, -18],
    [18, -18],
    [-18, 18],
    [18, 18],
    [0, -34],
    [0, 34]
  ];

  const padGeo = new THREE.OctahedronGeometry(0.45, 0);
  const padMat = new THREE.MeshBasicMaterial({
    color: 0xfcee0a,
    wireframe: true
  });

  for (const [x, z] of positions) {
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(x, 0.5, z);
    scene.add(pad);
    animatedPads.push(pad);
  }
}

/**
 * Crea el cilindro energético exterior de la Zona Segura / Tormenta.
 * @param {THREE.Scene} scene
 * @returns {THREE.Mesh}
 */
function createStormPerimeter(scene) {
  const stormGeo = new THREE.CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS, 42, 48, 1, true);
  const stormMat = new THREE.MeshBasicMaterial({
    color: 0xff007f,
    transparent: true,
    opacity: 0.25,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const stormRing = new THREE.Mesh(stormGeo, stormMat);
  stormRing.position.y = 21;
  scene.add(stormRing);
  return stormRing;
}
