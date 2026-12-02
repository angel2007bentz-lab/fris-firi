import * as THREE from 'three';
import { WEAPONS } from './combat.js';

const PLAYER_RADIUS = 0.52;
const STAND_HEIGHT = 1.85;
const CROUCH_HEIGHT = 1.25;
const WALK_SPEED = 7.4;
const SPRINT_SPEED = 11.8;
const CROUCH_SPEED = 4.2;
const AIM_SPEED = 4.8;
const JUMP_VELOCITY = 9.4;
const GRAVITY = -24.5;
const MAX_STAMINA = 100;
const MAX_HP = 100;
const MAX_SHIELD = 100;
const HEAL_DURATION = 1.8;

/**
 * Crea el operador 3D cyberpunk, su física contra Box3, combate/inventario y cámara TPS.
 * @param {THREE.Scene} scene
 * @param {THREE.PerspectiveCamera} camera
 * @param {{ arenaRadius: number, colliders: THREE.Box3[], spawnPoints: THREE.Vector3[] }} world
 */
export function createPlayerController(scene, camera, world) {
  const { root, rig, muzzleNode, rifleRailMat } = createCyberOperatorMesh();
  root.visible = false;
  scene.add(root);

  const state = {
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    yaw: 0,
    pitch: 0.18,
    onGround: true,
    stamina: MAX_STAMINA,
    sprintExhausted: false,
    isCrouching: false,
    isSprinting: false,
    isAiming: false,
    animTime: 0,
    // Combate y supervivencia
    alive: true,
    hp: MAX_HP,
    shield: 50,
    medkits: 1,
    inventory: ['pulse_pistol'],
    activeSlot: 0,
    ammoByWeapon: createInitialAmmo(),
    fireCooldown: 0,
    isReloading: false,
    reloadTimer: 0,
    isHealing: false,
    healTimer: 0
  };

  // Vectores reutilizables para evitar asignaciones por frame
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const moveDir = new THREE.Vector3();
  const pivot = new THREE.Vector3();
  const desiredCamPos = new THREE.Vector3();
  const camRayDir = new THREE.Vector3();
  const muzzleWorldPos = new THREE.Vector3();
  const ray = new THREE.Ray();
  const hitPoint = new THREE.Vector3();
  const playerBox = new THREE.Box3();
  const playerMin = new THREE.Vector3();
  const playerMax = new THREE.Vector3();

  const getActiveWeapon = () => {
    const weaponId = state.inventory[state.activeSlot] || 'pulse_pistol';
    return WEAPONS[weaponId];
  };

  const syncWeaponColor = () => {
    const weapon = getActiveWeapon();
    rifleRailMat.color.setHex(weapon.color);
  };

  const spawn = (spawnPos = world.spawnPoints[0]) => {
    state.position.copy(spawnPos);
    state.position.y = 0.05;
    state.velocity.set(0, 0, 0);
    state.yaw = 0;
    state.pitch = 0.2;
    state.onGround = true;
    state.stamina = MAX_STAMINA;
    state.sprintExhausted = false;
    state.isCrouching = false;
    state.isSprinting = false;
    state.isAiming = false;
    state.alive = true;
    state.hp = MAX_HP;
    state.shield = 50;
    state.medkits = 1;
    state.inventory = ['pulse_pistol'];
    state.activeSlot = 0;
    state.ammoByWeapon = createInitialAmmo();
    state.fireCooldown = 0;
    state.isReloading = false;
    state.reloadTimer = 0;
    state.isHealing = false;
    state.healTimer = 0;

    syncWeaponColor();
    root.position.copy(state.position);
    root.rotation.y = Math.PI;
    root.visible = true;
  };

  const hide = () => {
    root.visible = false;
  };

  const startReload = () => {
    const weapon = getActiveWeapon();
    const ammo = state.ammoByWeapon[weapon.id];
    if (state.isReloading || ammo.mag >= weapon.magSize || ammo.reserve <= 0) {
      return;
    }
    state.isReloading = true;
    state.reloadTimer = weapon.reloadTime;
    state.isHealing = false;
  };

  const finishReload = () => {
    const weapon = getActiveWeapon();
    const ammo = state.ammoByWeapon[weapon.id];
    const needed = weapon.magSize - ammo.mag;
    const loaded = Math.min(needed, ammo.reserve);
    ammo.mag += loaded;
    ammo.reserve -= loaded;
    state.isReloading = false;
    state.reloadTimer = 0;
  };

  /**
   * Actualiza movimiento, estamina, combate, colisiones AABB y cámara TPS.
   */
  const update = (delta, input, combatSystem = null, targets = []) => {
    if (!state.alive) return;

    // 1. Rotación orbital de cámara
    const sensitivity = input.aim ? 0.0017 : 0.0026;
    state.yaw -= input.lookDeltaX * sensitivity;
    state.pitch = THREE.MathUtils.clamp(
      state.pitch + input.lookDeltaY * sensitivity,
      -0.42,
      0.82
    );

    // 2. Dirección horizontal relativa a la cámara
    forward.set(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
    right.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));

    moveDir.set(0, 0, 0);
    moveDir.addScaledVector(forward, -input.moveZ);
    moveDir.addScaledVector(right, input.moveX);
    const hasMove = moveDir.lengthSq() > 0.0001;
    if (hasMove) moveDir.normalize();

    // 3. Postura, sprint y energía
    state.isAiming = Boolean(input.aim);
    state.isCrouching = Boolean(input.crouch);

    const wantsSprint = input.sprint && hasMove && !state.isCrouching && !state.isAiming && !input.fireHeld;
    if (wantsSprint && !state.sprintExhausted && state.stamina > 0) {
      state.isSprinting = true;
      state.stamina = Math.max(0, state.stamina - 25 * delta);
      if (state.stamina <= 0) state.sprintExhausted = true;
    } else {
      state.isSprinting = false;
      state.stamina = Math.min(MAX_STAMINA, state.stamina + 18 * delta);
      if (state.sprintExhausted && state.stamina >= 18) {
        state.sprintExhausted = false;
      }
    }

    let targetSpeed = WALK_SPEED;
    if (state.isCrouching) targetSpeed = CROUCH_SPEED;
    else if (state.isAiming) targetSpeed = AIM_SPEED;
    else if (state.isSprinting) targetSpeed = SPRINT_SPEED;

    const accel = state.onGround ? 14 : 6;
    state.velocity.x = THREE.MathUtils.lerp(state.velocity.x, moveDir.x * targetSpeed, Math.min(1, accel * delta));
    state.velocity.z = THREE.MathUtils.lerp(state.velocity.z, moveDir.z * targetSpeed, Math.min(1, accel * delta));

    // 4. Salto y gravedad
    if (input.jumpPressed && state.onGround) {
      state.velocity.y = JUMP_VELOCITY;
      state.onGround = false;
    }
    state.velocity.y += GRAVITY * delta;

    // 5. Desplazamiento con colisión deslizante por eje
    const activeHeight = state.isCrouching ? CROUCH_HEIGHT : STAND_HEIGHT;

    state.position.x += state.velocity.x * delta;
    resolveHorizontalCollisions('x', activeHeight);

    state.position.z += state.velocity.z * delta;
    resolveHorizontalCollisions('z', activeHeight);

    state.position.y += state.velocity.y * delta;
    resolveVerticalCollisions(activeHeight);

    const radialDist = Math.hypot(state.position.x, state.position.z);
    const maxAllowed = world.arenaRadius - 1.5;
    if (radialDist > maxAllowed) {
      const clampFactor = maxAllowed / radialDist;
      state.position.x *= clampFactor;
      state.position.z *= clampFactor;
    }

    // 6. Sincronizar malla y animación procedural
    root.position.copy(state.position);
    const isFiringIntent = Boolean(input.fireHeld || input.firePressed);
    const desiredBodyYaw =
      state.isAiming || isFiringIntent
        ? state.yaw + Math.PI
        : hasMove
          ? Math.atan2(moveDir.x, moveDir.z)
          : root.rotation.y;

    root.rotation.y = lerpAngle(root.rotation.y, desiredBodyYaw, Math.min(1, 14 * delta));
    animateOperator(rig, state, delta, isFiringIntent);

    // 7. Cámara TPS antes del raycast de disparo para alinear mira
    updateThirdPersonCamera(delta);

    // 8. Ciclo de armas, recarga y botiquín
    updateCombatActions(delta, input, combatSystem, targets);
  };

  const updateCombatActions = (delta, input, combatSystem, targets) => {
    state.fireCooldown = Math.max(0, state.fireCooldown - delta);

    if (input.switchWeaponPressed && state.inventory.length > 1) {
      state.activeSlot = (state.activeSlot + 1) % state.inventory.length;
      state.isReloading = false;
      state.reloadTimer = 0;
      syncWeaponColor();
    }

    if (input.reloadPressed) {
      startReload();
    }

    if (input.healPressed && !state.isHealing && state.medkits > 0 && state.hp < MAX_HP) {
      state.isHealing = true;
      state.healTimer = HEAL_DURATION;
      state.isReloading = false;
    }

    if (state.isHealing) {
      if (state.isSprinting || input.fireHeld) {
        state.isHealing = false;
        state.healTimer = 0;
      } else {
        state.healTimer -= delta;
        if (state.healTimer <= 0) {
          state.isHealing = false;
          state.medkits -= 1;
          state.hp = Math.min(MAX_HP, state.hp + 45);
        }
      }
    }

    if (state.isReloading) {
      state.reloadTimer -= delta;
      if (state.reloadTimer <= 0) {
        finishReload();
      }
      return;
    }

    const weapon = getActiveWeapon();
    const ammo = state.ammoByWeapon[weapon.id];
    const wantsShot = weapon.auto ? input.fireHeld : input.firePressed;

    if (wantsShot && state.fireCooldown <= 0) {
      if (ammo.mag > 0) {
        ammo.mag -= 1;
        state.fireCooldown = weapon.fireInterval;
        state.isHealing = false;

        if (combatSystem) {
          root.updateMatrixWorld(true);
          muzzleNode.getWorldPosition(muzzleWorldPos);
          combatSystem.fireWeaponRay({
            camera,
            muzzlePos: muzzleWorldPos,
            weapon,
            isAiming: state.isAiming,
            targets
          });
        }
      } else if (ammo.reserve > 0) {
        startReload();
      }
    }
  };

  /**
   * Procesa la recogida de un ítem de loot del mapa.
   */
  const pickupLoot = (item) => {
    if (item.type === 'weapon') {
      const weapon = WEAPONS[item.weaponId];
      if (!weapon) return { picked: false, message: '' };

      if (!state.inventory.includes(weapon.id)) {
        state.inventory.push(weapon.id);
        state.activeSlot = state.inventory.length - 1;
        state.ammoByWeapon[weapon.id].mag = weapon.magSize;
        state.ammoByWeapon[weapon.id].reserve += weapon.magSize * 2;
        state.isReloading = false;
        syncWeaponColor();
        return { picked: true, message: `EQUIPADO: ${weapon.name}` };
      }

      state.ammoByWeapon[weapon.id].reserve += weapon.magSize;
      return { picked: true, message: `+${weapon.magSize} BALAS (${weapon.name})` };
    }

    if (item.type === 'shield') {
      if (state.shield >= MAX_SHIELD) return { picked: false, message: '' };
      state.shield = Math.min(MAX_SHIELD, state.shield + item.amount);
      return { picked: true, message: item.label };
    }

    if (item.type === 'medkit') {
      state.medkits += item.amount;
      return { picked: true, message: item.label };
    }

    if (item.type === 'ammo') {
      const activeWeapon = getActiveWeapon();
      state.ammoByWeapon[activeWeapon.id].reserve += item.amount;
      return { picked: true, message: `${item.label} (${activeWeapon.name})` };
    }

    return { picked: false, message: '' };
  };

  /**
   * Aplica daño absorbiendo primero con escudo y luego con vida.
   */
  const takeDamage = (amount) => {
    if (!state.alive || amount <= 0) return;
    let remaining = amount;
    if (state.shield > 0) {
      const absorbed = Math.min(state.shield, remaining);
      state.shield -= absorbed;
      remaining -= absorbed;
    }
    state.hp = Math.max(0, state.hp - remaining);
    if (state.hp <= 0) {
      state.alive = false;
    }
  };

  const resolveHorizontalCollisions = (axis, activeHeight) => {
    playerMin.set(
      state.position.x - PLAYER_RADIUS,
      state.position.y + 0.12,
      state.position.z - PLAYER_RADIUS
    );
    playerMax.set(
      state.position.x + PLAYER_RADIUS,
      state.position.y + activeHeight,
      state.position.z + PLAYER_RADIUS
    );
    playerBox.set(playerMin, playerMax);

    for (const box of world.colliders) {
      if (!playerBox.intersectsBox(box)) continue;
      if (state.position.y >= box.max.y - 0.25) continue;

      if (axis === 'x') {
        if (state.velocity.x > 0) {
          state.position.x = box.min.x - PLAYER_RADIUS - 0.001;
        } else if (state.velocity.x < 0) {
          state.position.x = box.max.x + PLAYER_RADIUS + 0.001;
        }
        state.velocity.x = 0;
        playerMin.x = state.position.x - PLAYER_RADIUS;
        playerMax.x = state.position.x + PLAYER_RADIUS;
        playerBox.set(playerMin, playerMax);
      } else {
        if (state.velocity.z > 0) {
          state.position.z = box.min.z - PLAYER_RADIUS - 0.001;
        } else if (state.velocity.z < 0) {
          state.position.z = box.max.z + PLAYER_RADIUS + 0.001;
        }
        state.velocity.z = 0;
        playerMin.z = state.position.z - PLAYER_RADIUS;
        playerMax.z = state.position.z + PLAYER_RADIUS;
        playerBox.set(playerMin, playerMax);
      }
    }
  };

  const resolveVerticalCollisions = (activeHeight) => {
    let groundY = 0;

    playerMin.set(
      state.position.x - PLAYER_RADIUS * 0.85,
      state.position.y,
      state.position.z - PLAYER_RADIUS * 0.85
    );
    playerMax.set(
      state.position.x + PLAYER_RADIUS * 0.85,
      state.position.y + activeHeight,
      state.position.z + PLAYER_RADIUS * 0.85
    );
    playerBox.set(playerMin, playerMax);

    for (const box of world.colliders) {
      const overlapsXZ =
        playerMax.x > box.min.x &&
        playerMin.x < box.max.x &&
        playerMax.z > box.min.z &&
        playerMin.z < box.max.z;

      if (!overlapsXZ) continue;

      if (state.velocity.y <= 0 && state.position.y >= box.max.y - 0.45 && box.max.y > groundY) {
        groundY = box.max.y;
      }
    }

    if (state.position.y <= groundY) {
      state.position.y = groundY;
      state.velocity.y = 0;
      state.onGround = true;
    } else {
      state.onGround = false;
    }
  };

  const updateThirdPersonCamera = (delta) => {
    const targetFov = state.isAiming ? 50 : state.isSprinting ? 74 : 68;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, 10 * delta));
      camera.updateProjectionMatrix();
    }

    const eyeHeight = state.isCrouching ? 1.15 : 1.62;
    const shoulderOffset = state.isAiming ? 0.78 : 0.62;
    const desiredDist = state.isAiming ? 2.4 : 4.65;

    right.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
    pivot.set(
      state.position.x + right.x * shoulderOffset,
      state.position.y + eyeHeight,
      state.position.z + right.z * shoulderOffset
    );

    const cosPitch = Math.cos(state.pitch);
    const sinPitch = Math.sin(state.pitch);
    desiredCamPos.set(
      pivot.x + Math.sin(state.yaw) * cosPitch * desiredDist,
      pivot.y + sinPitch * desiredDist,
      pivot.z + Math.cos(state.yaw) * cosPitch * desiredDist
    );

    camRayDir.subVectors(desiredCamPos, pivot);
    const maxRayDist = camRayDir.length();
    if (maxRayDist > 0.001) {
      camRayDir.divideScalar(maxRayDist);
      ray.set(pivot, camRayDir);

      let closestDist = maxRayDist;
      for (const box of world.colliders) {
        if (ray.intersectBox(box, hitPoint)) {
          const dist = pivot.distanceTo(hitPoint);
          if (dist < closestDist) {
            closestDist = Math.max(0.65, dist - 0.35);
          }
        }
      }
      desiredCamPos.copy(pivot).addScaledVector(camRayDir, closestDist);
    }

    desiredCamPos.y = Math.max(0.35, desiredCamPos.y);
    camera.position.lerp(desiredCamPos, Math.min(1, 18 * delta));
    camera.lookAt(
      pivot.x - Math.sin(state.yaw) * 6,
      pivot.y - sinPitch * 3.5,
      pivot.z - Math.cos(state.yaw) * 6
    );
  };

  const getStatus = () => {
    const weapon = getActiveWeapon();
    const ammo = state.ammoByWeapon[weapon.id];
    return {
      stamina: Math.round(state.stamina),
      stance: !state.onGround
        ? 'EN EL AIRE'
        : state.isCrouching
          ? 'AGACHADO'
          : state.isSprinting
            ? 'SPRINT'
            : state.isAiming
              ? 'APUNTANDO'
              : 'DE PIE',
      isAiming: state.isAiming,
      position: state.position,
      alive: state.alive,
      hp: Math.round(state.hp),
      maxHp: MAX_HP,
      shield: Math.round(state.shield),
      maxShield: MAX_SHIELD,
      medkits: state.medkits,
      weaponId: weapon.id,
      weaponName: weapon.name,
      weaponCount: state.inventory.length,
      mag: ammo.mag,
      magSize: weapon.magSize,
      reserve: ammo.reserve,
      isReloading: state.isReloading,
      isHealing: state.isHealing
    };
  };

  return {
    spawn,
    hide,
    update,
    pickupLoot,
    takeDamage,
    getStatus,
    mesh: root
  };
}

function createInitialAmmo() {
  return {
    pulse_pistol: { mag: WEAPONS.pulse_pistol.magSize, reserve: 48 },
    neon_smg: { mag: 0, reserve: 0 },
    plasma_rifle: { mag: 0, reserve: 0 }
  };
}

/**
 * Construye el modelo modular del operador cyberpunk con visor, rifle y nodo de cañón.
 */
function createCyberOperatorMesh() {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x161f38,
    roughness: 0.4,
    metalness: 0.7
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f1c,
    roughness: 0.65,
    metalness: 0.35
  });
  const cyanNeonMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
  const magentaNeonMat = new THREE.MeshBasicMaterial({ color: 0xff007f });
  const rifleRailMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.72, 0.36), armorMat);
  torso.position.y = 1.15;
  torso.castShadow = true;
  bodyGroup.add(torso);

  const chestStrip = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.38), cyanNeonMat);
  chestStrip.position.y = 1.24;
  bodyGroup.add(chestStrip);

  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.2), darkMat);
  backpack.position.set(0, 1.16, -0.26);
  backpack.castShadow = true;
  bodyGroup.add(backpack);

  const packGlow = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.04), magentaNeonMat);
  packGlow.position.set(0, 1.28, -0.37);
  bodyGroup.add(packGlow);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), armorMat);
  head.position.y = 1.75;
  head.castShadow = true;
  bodyGroup.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.06), cyanNeonMat);
  visor.position.set(0, 1.77, 0.21);
  bodyGroup.add(visor);

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.44, 1.44, 0);
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.2), darkMat);
  leftArm.position.y = -0.26;
  leftArm.castShadow = true;
  leftArmPivot.add(leftArm);
  bodyGroup.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.44, 1.44, 0);
  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.2), darkMat);
  rightArm.position.y = -0.26;
  rightArm.castShadow = true;
  rightArmPivot.add(rightArm);

  const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.72), darkMat);
  rifle.position.set(-0.04, -0.45, 0.32);
  const rifleRail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.56), rifleRailMat);
  rifleRail.position.set(-0.04, -0.37, 0.34);

  const muzzleNode = new THREE.Object3D();
  muzzleNode.position.set(-0.04, -0.42, 0.72);

  rightArmPivot.add(rifle, rifleRail, muzzleNode);
  bodyGroup.add(rightArmPivot);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.18, 0.78, 0);
  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.76, 0.26), darkMat);
  leftLeg.position.y = -0.38;
  leftLeg.castShadow = true;
  leftLegPivot.add(leftLeg);
  bodyGroup.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.18, 0.78, 0);
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.76, 0.26), darkMat);
  rightLeg.position.y = -0.38;
  rightLeg.castShadow = true;
  rightLegPivot.add(rightLeg);
  bodyGroup.add(rightLegPivot);

  return {
    root,
    rig: { bodyGroup, leftArmPivot, rightArmPivot, leftLegPivot, rightLegPivot },
    muzzleNode,
    rifleRailMat
  };
}

function animateOperator(rig, state, delta, isFiringIntent) {
  const horizSpeed = Math.hypot(state.velocity.x, state.velocity.z);
  const targetBodyY = state.isCrouching ? -0.38 : 0;
  rig.bodyGroup.position.y = THREE.MathUtils.lerp(rig.bodyGroup.position.y, targetBodyY, Math.min(1, 14 * delta));
  const aimArmAngle = state.isAiming || isFiringIntent ? -1.42 : -0.45;

  if (!state.onGround) {
    rig.leftLegPivot.rotation.x = 0.45;
    rig.rightLegPivot.rotation.x = -0.35;
    rig.leftArmPivot.rotation.x = -0.5;
    rig.rightArmPivot.rotation.x = aimArmAngle;
    return;
  }

  if (horizSpeed > 0.35) {
    state.animTime += delta * (horizSpeed * 1.45);
    const swing = Math.sin(state.animTime) * 0.65;
    rig.leftLegPivot.rotation.x = swing;
    rig.rightLegPivot.rotation.x = -swing;
    rig.leftArmPivot.rotation.x = -swing * 0.7;
    rig.rightArmPivot.rotation.x = state.isAiming || isFiringIntent ? -1.35 : swing * 0.4 - 0.55;
  } else {
    state.animTime += delta * 2.2;
    const idle = Math.sin(state.animTime) * 0.04;
    rig.leftLegPivot.rotation.x = THREE.MathUtils.lerp(rig.leftLegPivot.rotation.x, 0, 0.2);
    rig.rightLegPivot.rotation.x = THREE.MathUtils.lerp(rig.rightLegPivot.rotation.x, 0, 0.2);
    rig.leftArmPivot.rotation.x = idle;
    rig.rightArmPivot.rotation.x = aimArmAngle + idle;
  }
}

function lerpAngle(current, target, factor) {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + diff * factor;
}
