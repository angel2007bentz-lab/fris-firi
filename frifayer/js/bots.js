import * as THREE from 'three';

const BOT_COUNT = 9;
const BOT_RADIUS = 0.52;
const BOT_HEIGHT = 1.85;
const BOT_SPEED = 5.6;
const BOT_SIGHT_RANGE = 46;
const BOT_FIRE_INTERVAL = 0.72;
const BOT_DAMAGE = 9;

const BOT_CALLSIGNS = [
  'KESTREL-01',
  'VIPER-X',
  'SYNTH-09',
  'NEXUS-7',
  'ZERO-BYTE',
  'CYBER-WOLF',
  'SPECTRA',
  'ROGUE-AI',
  'ONIX-404'
];

/**
 * Gestiona los bots enemigos 3D, patrulla, línea de visión, disparos y loot al morir.
 * @param {THREE.Scene} scene
 * @param {{ arenaRadius: number, colliders: THREE.Box3[] }} world
 */
export function createBotManager(scene, world) {
  const bots = [];
  const ray = new THREE.Ray();
  const rayDir = new THREE.Vector3();
  const hitPoint = new THREE.Vector3();
  const botOrigin = new THREE.Vector3();
  const targetOrigin = new THREE.Vector3();
  const moveVec = new THREE.Vector3();
  const botMin = new THREE.Vector3();
  const botMax = new THREE.Vector3();
  const botTestBox = new THREE.Box3();

  const clearBots = () => {
    for (const bot of bots) {
      scene.remove(bot.mesh);
      bot.mesh.traverse((child) => {
        if (child.isMesh) {
          child.geometry.dispose();
          child.material.dispose();
        }
      });
    }
    bots.length = 0;
  };

  /**
   * Genera un conjunto de bots fuera de edificios y a distancia prudente del jugador.
   */
  const spawnBots = (playerStartPos) => {
    clearBots();

    const spawnCandidates = [
      new THREE.Vector3(-42, 0, -40),
      new THREE.Vector3(42, 0, -40),
      new THREE.Vector3(-44, 0, 42),
      new THREE.Vector3(44, 0, 42),
      new THREE.Vector3(0, 0, -40),
      new THREE.Vector3(-42, 0, 0),
      new THREE.Vector3(42, 0, 0),
      new THREE.Vector3(-18, 0, -48),
      new THREE.Vector3(18, 0, 46),
      new THREE.Vector3(-64, 0, -24),
      new THREE.Vector3(64, 0, 24)
    ];

    for (let i = 0; i < BOT_COUNT; i += 1) {
      const basePos = spawnCandidates[i % spawnCandidates.length].clone();
      basePos.x += (Math.random() - 0.5) * 6;
      basePos.z += (Math.random() - 0.5) * 6;

      if (playerStartPos && basePos.distanceTo(playerStartPos) < 20) {
        basePos.multiplyScalar(-1);
      }

      const { mesh, rig, visorMat } = createBotMesh();
      mesh.position.copy(basePos);
      scene.add(mesh);

      const bot = {
        id: i,
        name: BOT_CALLSIGNS[i % BOT_CALLSIGNS.length],
        mesh,
        rig,
        visorMat,
        position: mesh.position,
        hp: 100,
        maxHp: 100,
        alive: true,
        box: new THREE.Box3(),
        patrolTarget: pickRandomArenaPoint(world.arenaRadius - 12),
        patrolWait: 0,
        fireCooldown: 0.5 + Math.random() * 0.8,
        hitFlashTimer: 0,
        animTime: Math.random() * 10,
        lastAttacker: null,
        onHit: null
      };

      bot.onHit = (damage) => {
        if (!bot.alive) return;
        bot.hp = Math.max(0, bot.hp - damage);
        bot.hitFlashTimer = 0.12;
        bot.lastAttacker = 'JUGADOR';
      };

      updateBotBox(bot);
      bots.push(bot);
    }
  };

  /**
   * Actualiza IA, zona segura, combate entre bots/jugador y bajas.
   * @returns {{ events: Array<{ killer: string, victim: string, byPlayer: boolean }> }}
   */
  const update = (delta, player, combat, zone) => {
    const events = [];
    const zoneStatus = zone.getStatus();
    const playerStatus = player.getStatus();

    for (const bot of bots) {
      if (!bot.alive) continue;

      // Destello visual al recibir impacto
      if (bot.hitFlashTimer > 0) {
        bot.hitFlashTimer -= delta;
        bot.visorMat.color.setHex(0xffffff);
      } else {
        bot.visorMat.color.setHex(0xff2a6d);
      }

      // Daño por tormenta fuera de la zona segura
      if (zone.isOutside(bot.position)) {
        bot.hp = Math.max(0, bot.hp - zoneStatus.damagePerSec * delta);
        if (bot.hp <= 0) {
          bot.lastAttacker = 'TORMENTA';
        }
      }

      if (bot.hp <= 0) {
        eliminateBot(bot, combat, events);
        continue;
      }

      bot.fireCooldown = Math.max(0, bot.fireCooldown - delta);

      // 1. Buscar objetivo más cercano con línea de visión (jugador o bot rival)
      const targetInfo = findVisibleTarget(bot, playerStatus);
      const outsideSafeMargin =
        Math.hypot(bot.position.x - zoneStatus.centerX, bot.position.z - zoneStatus.centerZ) >
        Math.max(4, zoneStatus.currentRadius - 5);

      let desiredMoveX = 0;
      let desiredMoveZ = 0;

      if (outsideSafeMargin) {
        // Prioridad: correr hacia el centro de la zona segura
        const dx = zoneStatus.centerX - bot.position.x;
        const dz = zoneStatus.centerZ - bot.position.z;
        const dist = Math.hypot(dx, dz) || 1;
        desiredMoveX = dx / dist;
        desiredMoveZ = dz / dist;
      } else if (targetInfo) {
        const { targetPos, dist, isPlayer, targetBot } = targetInfo;
        const dx = targetPos.x - bot.position.x;
        const dz = targetPos.z - bot.position.z;
        const targetYaw = Math.atan2(dx, dz);
        bot.mesh.rotation.y = targetYaw;

        // Acercarse si está lejos o moverse lateralmente para no ser blanco quieto
        if (dist > 15) {
          desiredMoveX = dx / dist;
          desiredMoveZ = dz / dist;
        } else {
          const strafeSign = bot.id % 2 === 0 ? 1 : -1;
          desiredMoveX = (-dz / dist) * 0.55 * strafeSign;
          desiredMoveZ = (dx / dist) * 0.55 * strafeSign;
        }

        if (bot.fireCooldown <= 0) {
          bot.fireCooldown = BOT_FIRE_INTERVAL + Math.random() * 0.35;
          fireBotShot(bot, targetPos, isPlayer ? player : null, targetBot, combat);
        }
      } else {
        // Patrulla por puntos aleatorios de la arena
        const dx = bot.patrolTarget.x - bot.position.x;
        const dz = bot.patrolTarget.z - bot.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 2.2) {
          bot.patrolWait -= delta;
          if (bot.patrolWait <= 0) {
            bot.patrolTarget = pickRandomArenaPoint(Math.min(zoneStatus.currentRadius - 4, world.arenaRadius - 10));
            bot.patrolWait = 1.2 + Math.random() * 1.6;
          }
        } else {
          desiredMoveX = dx / dist;
          desiredMoveZ = dz / dist;
        }
      }

      // 2. Aplicar desplazamiento con colisión deslizante
      const isMoving = Math.abs(desiredMoveX) > 0.01 || Math.abs(desiredMoveZ) > 0.01;
      if (isMoving) {
        if (!targetInfo || outsideSafeMargin) {
          bot.mesh.rotation.y = Math.atan2(desiredMoveX, desiredMoveZ);
        }

        moveVec.set(desiredMoveX * BOT_SPEED * delta, 0, desiredMoveZ * BOT_SPEED * delta);
        bot.position.x += moveVec.x;
        resolveBotAxisCollision(bot, 'x', moveVec.x);
        bot.position.z += moveVec.z;
        resolveBotAxisCollision(bot, 'z', moveVec.z);

        // Si choca patrullando, elegir nuevo punto
        bot.animTime += delta * 8.5;
        const swing = Math.sin(bot.animTime) * 0.55;
        bot.rig.leftLeg.rotation.x = swing;
        bot.rig.rightLeg.rotation.x = -swing;
        bot.rig.leftArm.rotation.x = -swing * 0.6;
      } else {
        bot.rig.leftLeg.rotation.x = 0;
        bot.rig.rightLeg.rotation.x = 0;
        bot.rig.leftArm.rotation.x = 0;
      }

      updateBotBox(bot);
    }

    return { events };
  };

  const findVisibleTarget = (bot, playerStatus) => {
    let best = null;
    let bestDist = BOT_SIGHT_RANGE;

    botOrigin.set(bot.position.x, 1.45, bot.position.z);

    // Evaluar al jugador
    if (playerStatus.alive) {
      targetOrigin.set(playerStatus.position.x, playerStatus.position.y + 1.2, playerStatus.position.z);
      const dist = botOrigin.distanceTo(targetOrigin);
      if (dist < bestDist && hasLineOfSight(botOrigin, targetOrigin, dist)) {
        bestDist = dist;
        best = { targetPos: targetOrigin.clone(), dist, isPlayer: true, targetBot: null };
      }
    }

    // Evaluar bots rivales cercanos para combate autónomo de Battle Royale
    for (const other of bots) {
      if (other === bot || !other.alive) continue;
      targetOrigin.set(other.position.x, 1.35, other.position.z);
      const dist = botOrigin.distanceTo(targetOrigin);
      if (dist < Math.min(bestDist, 28) && hasLineOfSight(botOrigin, targetOrigin, dist)) {
        bestDist = dist;
        best = { targetPos: targetOrigin.clone(), dist, isPlayer: false, targetBot: other };
      }
    }

    return best;
  };

  const hasLineOfSight = (from, to, dist) => {
    rayDir.subVectors(to, from).divideScalar(Math.max(dist, 0.001));
    ray.set(from, rayDir);

    for (const box of world.colliders) {
      if (ray.intersectBox(box, hitPoint)) {
        if (from.distanceTo(hitPoint) < dist - 0.3) {
          return false;
        }
      }
    }
    return true;
  };

  const fireBotShot = (bot, targetPos, playerRef, targetBot, combat) => {
    const muzzlePos = new THREE.Vector3(bot.position.x, 1.32, bot.position.z);
    const spread = 1.65;
    const endPoint = targetPos.clone().add(
      new THREE.Vector3(
        (Math.random() - 0.5) * spread,
        (Math.random() - 0.5) * spread * 0.6,
        (Math.random() - 0.5) * spread
      )
    );

    const shotDir = endPoint.clone().sub(muzzlePos);
    const shotDist = Math.min(shotDir.length(), BOT_SIGHT_RANGE);
    shotDir.normalize();
    ray.set(muzzlePos, shotDir);

    let finalEnd = muzzlePos.clone().addScaledVector(shotDir, shotDist);
    let blockedByWall = false;

    for (const box of world.colliders) {
      if (ray.intersectBox(box, hitPoint)) {
        const d = muzzlePos.distanceTo(hitPoint);
        if (d < shotDist) {
          finalEnd.copy(hitPoint);
          blockedByWall = true;
          break;
        }
      }
    }

    // Dibujar trazadora roja usando un rayo visual en combat
    const tracerLineGeo = new THREE.BufferGeometry().setFromPoints([muzzlePos, finalEnd]);
    const tracerLineMat = new THREE.LineBasicMaterial({ color: 0xff2a6d, transparent: true, opacity: 0.9 });
    const tracerLine = new THREE.Line(tracerLineGeo, tracerLineMat);
    scene.add(tracerLine);
    window.setTimeout(() => {
      scene.remove(tracerLine);
      tracerLineGeo.dispose();
      tracerLineMat.dispose();
    }, 65);

    if (blockedByWall) return;

    // Precisión controlada (58% de probabilidad de impacto si la línea no está bloqueada)
    if (Math.random() > 0.58) return;

    if (playerRef) {
      playerRef.takeDamage(BOT_DAMAGE);
    } else if (targetBot && targetBot.alive) {
      targetBot.hp = Math.max(0, targetBot.hp - BOT_DAMAGE);
      targetBot.hitFlashTimer = 0.12;
      targetBot.lastAttacker = bot.name;
    }
  };

  const eliminateBot = (bot, combat, events) => {
    bot.alive = false;
    scene.remove(bot.mesh);
    bot.mesh.traverse((child) => {
      if (child.isMesh) {
        child.geometry.dispose();
        child.material.dispose();
      }
    });

    // Soltar botiquín o escudo en el punto de baja
    const dropRoll = Math.random();
    if (dropRoll < 0.4) {
      combat.spawnLootItem({
        x: bot.position.x,
        z: bot.position.z,
        type: 'medkit',
        amount: 1,
        label: '+1 BOTIQUÍN',
        color: 0x39ff14
      });
    } else if (dropRoll < 0.75) {
      combat.spawnLootItem({
        x: bot.position.x,
        z: bot.position.z,
        type: 'shield',
        amount: 35,
        label: '+35 ESCUDO',
        color: 0x00f0ff
      });
    } else {
      combat.spawnLootItem({
        x: bot.position.x,
        z: bot.position.z,
        type: 'ammo',
        amount: 24,
        label: '+24 MUNICIÓN',
        color: 0xffa600
      });
    }

    const killer = bot.lastAttacker || 'SISTEMA';
    events.push({
      killer,
      victim: bot.name,
      byPlayer: killer === 'JUGADOR'
    });
  };

  const resolveBotAxisCollision = (bot, axis, deltaVal) => {
    botMin.set(bot.position.x - BOT_RADIUS, 0.15, bot.position.z - BOT_RADIUS);
    botMax.set(bot.position.x + BOT_RADIUS, BOT_HEIGHT, bot.position.z + BOT_RADIUS);
    botTestBox.set(botMin, botMax);

    for (const box of world.colliders) {
      if (!botTestBox.intersectsBox(box)) continue;
      if (axis === 'x') {
        if (deltaVal > 0) bot.position.x = box.min.x - BOT_RADIUS - 0.01;
        else if (deltaVal < 0) bot.position.x = box.max.x + BOT_RADIUS + 0.01;
      } else {
        if (deltaVal > 0) bot.position.z = box.min.z - BOT_RADIUS - 0.01;
        else if (deltaVal < 0) bot.position.z = box.max.z + BOT_RADIUS + 0.01;
      }
      bot.patrolTarget = pickRandomArenaPoint(world.arenaRadius - 12);
    }
  };

  const updateBotBox = (bot) => {
    bot.box.min.set(bot.position.x - 0.55, 0, bot.position.z - 0.55);
    bot.box.max.set(bot.position.x + 0.55, 1.95, bot.position.z + 0.55);
  };

  const getTargets = () => bots;
  const getAliveCount = () => bots.reduce((acc, b) => (b.alive ? acc + 1 : acc), 0);
  const getBotPositions = () =>
    bots.filter((b) => b.alive).map((b) => ({ x: b.position.x, z: b.position.z }));

  return {
    spawnBots,
    clearBots,
    update,
    getTargets,
    getAliveCount,
    getBotPositions
  };
}

function createBotMesh() {
  const mesh = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x24101c, roughness: 0.45, metalness: 0.65 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0e0910, roughness: 0.65, metalness: 0.35 });
  const visorMat = new THREE.MeshBasicMaterial({ color: 0xff2a6d });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.72, 0.36), bodyMat);
  torso.position.y = 1.15;
  torso.castShadow = true;
  mesh.add(torso);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), bodyMat);
  head.position.y = 1.75;
  head.castShadow = true;
  mesh.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.06), visorMat);
  visor.position.set(0, 1.77, 0.21);
  mesh.add(visor);

  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.2), darkMat);
  leftArm.position.set(-0.44, 1.18, 0);
  mesh.add(leftArm);

  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.2), darkMat);
  rightArm.position.set(0.44, 1.24, 0.18);
  rightArm.rotation.x = -0.8;
  mesh.add(rightArm);

  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.76, 0.26), darkMat);
  leftLeg.position.set(-0.18, 0.4, 0);
  mesh.add(leftLeg);

  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.76, 0.26), darkMat);
  rightLeg.position.set(0.18, 0.4, 0);
  mesh.add(rightLeg);

  return {
    mesh,
    visorMat,
    rig: { leftArm, rightArm, leftLeg, rightLeg }
  };
}

function pickRandomArenaPoint(maxRadius) {
  const safeR = Math.max(8, maxRadius);
  const angle = Math.random() * Math.PI * 2;
  const dist = Math.random() * safeR;
  return new THREE.Vector3(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
}
