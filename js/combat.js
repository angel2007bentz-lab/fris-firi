import * as THREE from 'three';

/**
 * Catálogo de armas cyberpunk del Battle Royale.
 */
export const WEAPONS = {
  pulse_pistol: {
    id: 'pulse_pistol',
    name: 'PISTOLA PULSO',
    damage: 22,
    fireInterval: 0.24,
    magSize: 12,
    reloadTime: 1.15,
    range: 72,
    spread: 0.012,
    color: 0x00f0ff,
    auto: false
  },
  neon_smg: {
    id: 'neon_smg',
    name: 'SUBFUSIL NEÓN',
    damage: 16,
    fireInterval: 0.095,
    magSize: 30,
    reloadTime: 1.5,
    range: 65,
    spread: 0.024,
    color: 0xff007f,
    auto: true
  },
  plasma_rifle: {
    id: 'plasma_rifle',
    name: 'RIFLE PLASMA',
    damage: 32,
    fireInterval: 0.145,
    magSize: 24,
    reloadTime: 1.75,
    range: 110,
    spread: 0.007,
    color: 0xfcee0a,
    auto: true
  }
};

/**
 * Crea el sistema de combate (raycast de disparos, trazadoras láser, impactos y loot 3D).
 * @param {THREE.Scene} scene
 * @param {{ colliders: THREE.Box3[] }} world
 */
export function createCombatSystem(scene, world) {
  const tracers = [];
  const lootItems = [];
  const ray = new THREE.Ray();
  const hitPoint = new THREE.Vector3();
  const camOrigin = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  const spreadVec = new THREE.Vector3();

  /**
   * Dispara un rayo hitscan desde el centro de la cámara (con dispersión según arma/ADS)
   * y dibuja una trazadora desde el cañón del arma hasta el punto de impacto.
   */
  const fireWeaponRay = ({
    camera,
    muzzlePos,
    weapon,
    isAiming,
    targets = []
  }) => {
    camera.getWorldPosition(camOrigin);
    camera.getWorldDirection(camDir);

    const spreadFactor = isAiming ? weapon.spread * 0.35 : weapon.spread;
    spreadVec.set(
      (Math.random() - 0.5) * spreadFactor,
      (Math.random() - 0.5) * spreadFactor,
      (Math.random() - 0.5) * spreadFactor
    );
    camDir.add(spreadVec).normalize();

    ray.set(camOrigin, camDir);

    let closestDist = weapon.range;
    const finalHitPoint = camOrigin.clone().addScaledVector(camDir, weapon.range);
    let hitTarget = null;
    let hitWorld = false;

    // 1. Comprobar intersección contra edificios y coberturas
    for (const box of world.colliders) {
      if (ray.intersectBox(box, hitPoint)) {
        const dist = camOrigin.distanceTo(hitPoint);
        if (dist < closestDist && dist > 1.2) {
          closestDist = dist;
          finalHitPoint.copy(hitPoint);
          hitWorld = true;
        }
      }
    }

    // 2. Comprobar intersección contra objetivos (bots en Fase 4)
    for (const target of targets) {
      if (!target.alive || !target.box) continue;
      if (ray.intersectBox(target.box, hitPoint)) {
        const dist = camOrigin.distanceTo(hitPoint);
        if (dist < closestDist) {
          closestDist = dist;
          finalHitPoint.copy(hitPoint);
          hitTarget = target;
          hitWorld = false;
        }
      }
    }

    spawnTracer(muzzlePos, finalHitPoint, weapon.color, hitWorld || Boolean(hitTarget));

    if (hitTarget && typeof hitTarget.onHit === 'function') {
      hitTarget.onHit(weapon.damage);
    }

    return {
      hitTarget,
      hitWorld,
      hitPoint: finalHitPoint
    };
  };

  /**
   * Crea una línea láser temporal y una chispa de impacto con limpieza automática.
   */
  const spawnTracer = (start, end, color, showImpact) => {
    const lineGeo = new THREE.BufferGeometry().setFromPoints([start.clone(), end.clone()]);
    const lineMat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95
    });
    const line = new THREE.Line(lineGeo, lineMat);
    scene.add(line);

    let spark = null;
    if (showImpact) {
      const sparkGeo = new THREE.SphereGeometry(0.14, 8, 8);
      const sparkMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95
      });
      spark = new THREE.Mesh(sparkGeo, sparkMat);
      spark.position.copy(end);
      scene.add(spark);
    }

    tracers.push({ line, spark, age: 0, maxAge: 0.08 });
  };

  /**
   * Genera cajas e ítems de loot por la arena (armas, munición, escudo y botiquines).
   */
  const spawnInitialLoot = () => {
    clearLoot();

    const specs = [
      { x: 0, z: 0, type: 'weapon', weaponId: 'plasma_rifle', label: 'RIFLE PLASMA', color: 0xfcee0a },
      { x: -18, z: -18, type: 'weapon', weaponId: 'neon_smg', label: 'SUBFUSIL NEÓN', color: 0xff007f },
      { x: 18, z: -18, type: 'shield', amount: 35, label: '+35 ESCUDO', color: 0x00f0ff },
      { x: -18, z: 18, type: 'medkit', amount: 1, label: '+1 BOTIQUÍN', color: 0x39ff14 },
      { x: 18, z: 18, type: 'ammo', amount: 30, label: '+30 MUNICIÓN', color: 0xffa600 },
      { x: 0, z: -34, type: 'weapon', weaponId: 'plasma_rifle', label: 'RIFLE PLASMA', color: 0xfcee0a },
      { x: 0, z: 34, type: 'shield', amount: 50, label: '+50 ESCUDO', color: 0x00f0ff },
      { x: -10, z: 10, type: 'ammo', amount: 24, label: '+24 MUNICIÓN', color: 0xffa600 },
      { x: 10, z: 10, type: 'medkit', amount: 1, label: '+1 BOTIQUÍN', color: 0x39ff14 },
      { x: -34, z: 0, type: 'weapon', weaponId: 'neon_smg', label: 'SUBFUSIL NEÓN', color: 0xff007f },
      { x: 34, z: 0, type: 'shield', amount: 35, label: '+35 ESCUDO', color: 0x00f0ff }
    ];

    for (const spec of specs) {
      spawnLootItem(spec);
    }
  };

  const spawnLootItem = (spec) => {
    const geo =
      spec.type === 'weapon'
        ? new THREE.BoxGeometry(0.9, 0.35, 0.45)
        : new THREE.OctahedronGeometry(0.38, 0);

    const mat = new THREE.MeshStandardMaterial({
      color: spec.color,
      emissive: spec.color,
      emissiveIntensity: 0.65,
      roughness: 0.3,
      metalness: 0.6
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(spec.x, 0.65, spec.z);
    mesh.castShadow = true;
    scene.add(mesh);

    lootItems.push({ ...spec, mesh, active: true });
  };

  /**
   * Actualiza trazadoras activas, anima el loot y verifica recogida por cercanía.
   */
  const update = (delta, elapsedTime, player) => {
    // Actualizar y limpiar trazadoras expiradas
    for (let i = tracers.length - 1; i >= 0; i -= 1) {
      const t = tracers[i];
      t.age += delta;
      const ratio = Math.max(0, 1 - t.age / t.maxAge);
      t.line.material.opacity = ratio;
      if (t.spark) {
        t.spark.material.opacity = ratio;
        t.spark.scale.setScalar(0.7 + (1 - ratio) * 0.8);
      }

      if (t.age >= t.maxAge) {
        scene.remove(t.line);
        t.line.geometry.dispose();
        t.line.material.dispose();
        if (t.spark) {
          scene.remove(t.spark);
          t.spark.geometry.dispose();
          t.spark.material.dispose();
        }
        tracers.splice(i, 1);
      }
    }

    if (!player) return null;

    const playerPos = player.getStatus().position;
    let pickupMessage = null;

    for (let i = lootItems.length - 1; i >= 0; i -= 1) {
      const item = lootItems[i];
      if (!item.active) continue;

      item.mesh.rotation.y = elapsedTime * 1.8 + i;
      item.mesh.position.y = 0.65 + Math.sin(elapsedTime * 3 + i) * 0.14;

      const distXZ = Math.hypot(playerPos.x - item.mesh.position.x, playerPos.z - item.mesh.position.z);
      if (distXZ < 1.85 && Math.abs(playerPos.y - item.mesh.position.y) < 2.2) {
        const result = player.pickupLoot(item);
        if (result.picked) {
          pickupMessage = result.message;
          item.active = false;
          scene.remove(item.mesh);
          item.mesh.geometry.dispose();
          item.mesh.material.dispose();
          lootItems.splice(i, 1);
        }
      }
    }

    return pickupMessage;
  };

  const clearLoot = () => {
    for (const item of lootItems) {
      scene.remove(item.mesh);
      item.mesh.geometry.dispose();
      item.mesh.material.dispose();
    }
    lootItems.length = 0;
  };

  const reset = () => {
    for (const t of tracers) {
      scene.remove(t.line);
      t.line.geometry.dispose();
      t.line.material.dispose();
      if (t.spark) {
        scene.remove(t.spark);
        t.spark.geometry.dispose();
        t.spark.material.dispose();
      }
    }
    tracers.length = 0;
    spawnInitialLoot();
  };

  return {
    fireWeaponRay,
    spawnInitialLoot,
    spawnLootItem,
    update,
    reset
  };
}
