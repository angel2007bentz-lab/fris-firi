import * as THREE from 'three';
import { createCyberScene } from './scene.js';
import { buildCyberWorld } from './world.js';
import { createInputManager } from './input.js';
import { createPlayerController } from './player.js';
import { createCombatSystem } from './combat.js';
import { createZoneController } from './zone.js';
import { createBotManager } from './bots.js';
import { createAudioEngine } from './audio.js';
import { createMinimap } from './minimap.js';

const canvas = document.getElementById('game-canvas');
const minimapCanvas = document.getElementById('minimap-canvas');
const minimapWrapper = document.getElementById('minimap-wrapper');
const lobbyScreen = document.getElementById('lobby-screen');
const arenaHud = document.getElementById('arena-hud');
const combatHud = document.getElementById('combat-hud');
const lootToast = document.getElementById('loot-toast');
const crosshair = document.getElementById('crosshair');
const reconHint = document.getElementById('recon-hint');
const touchControls = document.getElementById('touch-controls');
const stormWarning = document.getElementById('storm-warning');
const damageVignette = document.getElementById('damage-vignette');
const killFeed = document.getElementById('kill-feed');

const btnDeploy = document.getElementById('btn-deploy');
const btnBackLobby = document.getElementById('btn-back-lobby');
const btnMute = document.getElementById('btn-mute');
const btnPlayAgain = document.getElementById('btn-play-again');
const btnResultLobby = document.getElementById('btn-result-lobby');
const webglStatus = document.getElementById('webgl-status');

const hudAlive = document.getElementById('hud-alive');
const hudKills = document.getElementById('hud-kills');
const hudZone = document.getElementById('hud-zone');
const hudStance = document.getElementById('hud-stance');
const hudStaminaFill = document.getElementById('hud-stamina-fill');
const hudHpText = document.getElementById('hud-hp-text');
const hudHpFill = document.getElementById('hud-hp-fill');
const hudShieldText = document.getElementById('hud-shield-text');
const hudShieldFill = document.getElementById('hud-shield-fill');
const hudWeaponName = document.getElementById('hud-weapon-name');
const hudAmmoMag = document.getElementById('hud-ammo-mag');
const hudAmmoReserve = document.getElementById('hud-ammo-reserve');
const hudMedkits = document.getElementById('hud-medkits');

const resultScreen = document.getElementById('match-result-screen');
const resultCard = document.getElementById('result-card');
const resultBadge = document.getElementById('result-badge');
const resultTitle = document.getElementById('result-title');
const resultSubtitle = document.getElementById('result-subtitle');
const resultRank = document.getElementById('result-rank');
const resultKills = document.getElementById('result-kills');
const resultTime = document.getElementById('result-time');

let mode = 'lobby'; // 'lobby' | 'tps' | 'result'
let toastTimeoutId = null;
let playerKills = 0;
let matchElapsed = 0;
let damageFlashTimer = 0;
let prevVitalSum = 150;
let prevAmmoMag = 12;
let prevWeaponId = 'pulse_pistol';
let prevReloading = false;
let prevHp = 100;

initApp();

/**
 * Inicializa el motor 3D, arena cyberpunk, audio WebAudio, minimapa, bots y ciclo de partida.
 */
function initApp() {
  if (!canvas) {
    return;
  }

  let cyberScene;
  try {
    cyberScene = createCyberScene(canvas);
  } catch (err) {
    if (webglStatus) {
      webglStatus.textContent = 'Error WebGL: tu navegador no soporta renderizado 3D.';
    }
    console.error('Fallo al inicializar WebGL:', err);
    return;
  }

  const { scene, camera, renderer } = cyberScene;
  const world = buildCyberWorld(scene);
  const combat = createCombatSystem(scene, world);
  const zone = createZoneController(world);
  const bots = createBotManager(scene, world);
  const player = createPlayerController(scene, camera, world);
  const audio = createAudioEngine();
  const minimap = createMinimap(minimapCanvas, world);

  const input = createInputManager(canvas, {
    joystickZone: document.getElementById('joystick-zone'),
    joystickKnob: document.getElementById('joystick-knob'),
    lookZone: document.getElementById('touch-look-zone'),
    btnJump: document.getElementById('btn-touch-jump'),
    btnSprint: document.getElementById('btn-touch-sprint'),
    btnCrouch: document.getElementById('btn-touch-crouch'),
    btnAim: document.getElementById('btn-touch-aim'),
    btnFire: document.getElementById('btn-touch-fire'),
    btnReload: document.getElementById('btn-touch-reload'),
    btnMedkit: document.getElementById('btn-touch-medkit'),
    btnSwitchWeapon: document.getElementById('btn-touch-switch')
  });

  if (webglStatus) {
    webglStatus.textContent = `WebGL activo · ${world.colliders.length} colisionadores · Juego completo listo`;
  }

  const startMatch = () => {
    audio.unlock();
    mode = 'tps';
    playerKills = 0;
    matchElapsed = 0;
    damageFlashTimer = 0;

    if (killFeed) killFeed.innerHTML = '';
    resultScreen?.classList.add('is-hidden');
    lobbyScreen?.classList.add('is-hidden');
    arenaHud?.classList.remove('is-hidden');
    combatHud?.classList.remove('is-hidden');
    minimapWrapper?.classList.remove('is-hidden');
    crosshair?.classList.remove('is-hidden');
    touchControls?.classList.remove('is-hidden');
    reconHint?.classList.remove('is-hidden');
    killFeed?.classList.remove('is-hidden');

    zone.reset();
    combat.reset();
    player.spawn(world.spawnPoints[0]);
    bots.spawnBots(world.spawnPoints[0]);

    const initialStatus = player.getStatus();
    prevVitalSum = initialStatus.hp + initialStatus.shield;
    prevAmmoMag = initialStatus.mag;
    prevWeaponId = initialStatus.weaponId;
    prevReloading = initialStatus.isReloading;
    prevHp = initialStatus.hp;

    input.setEnabled(true);
    showLootToast('PARTIDA INICIADA · ¡SOBREVIVE!');
  };

  const returnToLobby = () => {
    mode = 'lobby';
    input.setEnabled(false);
    player.hide();
    bots.clearBots();
    zone.reset();

    camera.fov = 68;
    camera.updateProjectionMatrix();

    damageVignette?.classList.remove('is-active');
    stormWarning?.classList.add('is-hidden');
    resultScreen?.classList.add('is-hidden');
    arenaHud?.classList.add('is-hidden');
    combatHud?.classList.add('is-hidden');
    minimapWrapper?.classList.add('is-hidden');
    lootToast?.classList.add('is-hidden');
    crosshair?.classList.add('is-hidden');
    touchControls?.classList.add('is-hidden');
    reconHint?.classList.add('is-hidden');
    killFeed?.classList.add('is-hidden');
    lobbyScreen?.classList.remove('is-hidden');
  };

  btnMute?.addEventListener('click', () => {
    const nextMuted = !audio.isMuted();
    audio.setMuted(nextMuted);
    if (!nextMuted) audio.unlock();
    btnMute.textContent = nextMuted ? 'AUDIO: OFF' : 'AUDIO: ON';
    btnMute.setAttribute('aria-pressed', String(nextMuted));
  });

  btnDeploy?.addEventListener('click', startMatch);
  btnPlayAgain?.addEventListener('click', startMatch);
  btnBackLobby?.addEventListener('click', returnToLobby);
  btnResultLobby?.addEventListener('click', returnToLobby);

  const clock = new THREE.Clock();

  const animate = () => {
    requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.1);
    const elapsed = clock.elapsedTime;

    world.update(elapsed);

    if (mode === 'lobby' || mode === 'result') {
      const orbitAngle = elapsed * 0.16;
      camera.position.set(
        Math.cos(orbitAngle) * 52,
        22 + Math.sin(elapsed * 0.35) * 3,
        Math.sin(orbitAngle) * 52
      );
      camera.lookAt(0, 4, 0);
    } else if (mode === 'tps') {
      matchElapsed += delta;
      zone.update(delta);

      const botTargets = bots.getTargets();
      const prevBotHpSnapshot = botTargets.map((b) => (b.alive ? b.hp : 0));

      const inputState = input.consumeState();
      player.update(delta, inputState, combat, botTargets);

      // Detectar impacto del jugador sobre algún bot para reproducir hitmarker
      let playerHitBot = false;
      for (let i = 0; i < botTargets.length; i += 1) {
        const b = botTargets[i];
        if (b.hp < prevBotHpSnapshot[i] && b.lastAttacker === 'JUGADOR') {
          playerHitBot = true;
          break;
        }
      }
      if (playerHitBot) {
        audio.playHit();
      }

      const playerStatusBefore = player.getStatus();
      const outsideZone = zone.isOutside(playerStatusBefore.position);
      const zoneStatus = zone.getStatus();
      if (outsideZone && playerStatusBefore.alive) {
        player.takeDamage(zoneStatus.damagePerSec * delta);
      }

      const botStep = bots.update(delta, player, combat, zone);
      for (const ev of botStep.events) {
        if (ev.byPlayer) {
          playerKills += 1;
          audio.playKill();
          showLootToast(`BAJA CONFIRMADA: ${ev.victim}`);
        }
        pushKillFeedEntry(ev);
      }

      const pickupMessage = combat.update(delta, elapsed, player);
      if (pickupMessage) {
        audio.playPickup();
        showLootToast(pickupMessage);
      }

      const playerStatus = player.getStatus();
      syncCombatAudio(playerStatus, outsideZone, audio, delta);

      const aliveBots = bots.getAliveCount();
      const totalAlive = (playerStatus.alive ? 1 : 0) + aliveBots;

      syncHud(playerStatus, zoneStatus, totalAlive, outsideZone, inputState.pointerLocked);
      minimap.render({
        playerPos: playerStatus.position,
        camera,
        zoneStatus,
        botPositions: bots.getBotPositions()
      });

      if (!playerStatus.alive) {
        finishMatch(false, aliveBots + 1);
      } else if (aliveBots === 0) {
        finishMatch(true, 1);
      }
    }

    renderer.render(scene, camera);
  };

  animate();

  function finishMatch(victory, rank) {
    mode = 'result';
    input.setEnabled(false);
    player.hide();
    audio.playResult(victory);

    stormWarning?.classList.add('is-hidden');
    damageVignette?.classList.remove('is-active');
    minimapWrapper?.classList.add('is-hidden');
    crosshair?.classList.add('is-hidden');
    touchControls?.classList.add('is-hidden');
    reconHint?.classList.add('is-hidden');

    resultCard?.classList.toggle('is-defeat', !victory);
    if (resultBadge) {
      resultBadge.textContent = victory ? 'OPERACIÓN COMPLETADA' : 'SEÑAL PERDIDA';
    }
    if (resultTitle) {
      resultTitle.textContent = victory ? 'VICTORIA CYBERPUNK' : 'OPERADOR ELIMINADO';
    }
    if (resultSubtitle) {
      resultSubtitle.textContent = victory
        ? 'Dominaste Neo-Kowloon 09 y sobreviviste a la tormenta electromagnética.'
        : 'Has caído en combate. Reagrupa y vuelve a desplegar en la arena.';
    }
    if (resultRank) resultRank.textContent = `#${rank}`;
    if (resultKills) resultKills.textContent = String(playerKills);
    if (resultTime) resultTime.textContent = formatMatchTime(matchElapsed);

    resultScreen?.classList.remove('is-hidden');
  }
}

/**
 * Dispara efectos de sonido según cambios de estado de arma, curación y daño.
 */
function syncCombatAudio(status, outsideZone, audio, delta) {
  if (status.weaponId === prevWeaponId && status.mag < prevAmmoMag) {
    audio.playShot(status.weaponId);
  }
  if (!prevReloading && status.isReloading) {
    audio.playReload();
  }
  if (status.hp > prevHp + 5) {
    audio.playHeal();
  }

  const vitalSum = status.hp + status.shield;
  if (vitalSum < prevVitalSum - 1.2 && !outsideZone) {
    damageFlashTimer = 0.25;
    audio.playDamage();
  } else if (vitalSum < prevVitalSum - 0.5) {
    damageFlashTimer = 0.22;
  }

  prevVitalSum = vitalSum;
  prevAmmoMag = status.mag;
  prevWeaponId = status.weaponId;
  prevReloading = status.isReloading;
  prevHp = status.hp;
  damageFlashTimer = Math.max(0, damageFlashTimer - delta);
}

/**
 * Actualiza todos los indicadores del HUD durante la partida.
 */
function syncHud(status, zoneStatus, totalAlive, outsideZone, pointerLocked) {
  if (hudAlive) hudAlive.textContent = String(totalAlive);
  if (hudKills) hudKills.textContent = String(playerKills);
  if (hudZone) {
    hudZone.textContent =
      zoneStatus.stage === 'shrinking'
        ? `CIERRE F${zoneStatus.phase} · ${zoneStatus.timeRemaining}s`
        : zoneStatus.stage === 'final'
          ? 'ZONA FINAL'
          : `F${zoneStatus.phase} · ${zoneStatus.timeRemaining}s`;
  }

  if (hudStance) {
    hudStance.textContent = status.isReloading
      ? 'RECARGANDO...'
      : status.isHealing
        ? 'CURANDO...'
        : status.stance;
  }
  if (hudStaminaFill) hudStaminaFill.style.width = `${status.stamina}%`;
  if (hudHpText) hudHpText.textContent = String(status.hp);
  if (hudHpFill) hudHpFill.style.width = `${(status.hp / status.maxHp) * 100}%`;
  if (hudShieldText) hudShieldText.textContent = String(status.shield);
  if (hudShieldFill) hudShieldFill.style.width = `${(status.shield / status.maxShield) * 100}%`;
  if (hudWeaponName) hudWeaponName.textContent = status.weaponName;
  if (hudAmmoMag) hudAmmoMag.textContent = String(status.mag);
  if (hudAmmoReserve) hudAmmoReserve.textContent = String(status.reserve);
  if (hudMedkits) hudMedkits.textContent = String(status.medkits);

  stormWarning?.classList.toggle('is-hidden', !outsideZone);
  damageVignette?.classList.toggle('is-active', outsideZone || damageFlashTimer > 0);
  crosshair?.classList.toggle('is-aiming', status.isAiming);
  reconHint?.classList.toggle('is-hidden', pointerLocked);
}

function pushKillFeedEntry(ev) {
  if (!killFeed) return;
  const li = document.createElement('li');
  li.textContent = `${ev.killer} ✕ ${ev.victim}`;
  if (ev.byPlayer) {
    li.classList.add('is-player-kill');
  }
  killFeed.prepend(li);
  while (killFeed.children.length > 4) {
    killFeed.removeChild(killFeed.lastElementChild);
  }
}

function formatMatchTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function showLootToast(message) {
  if (!lootToast) return;
  lootToast.textContent = message;
  lootToast.classList.remove('is-hidden');

  if (toastTimeoutId !== null) {
    clearTimeout(toastTimeoutId);
  }
  toastTimeoutId = window.setTimeout(() => {
    lootToast.classList.add('is-hidden');
    toastTimeoutId = null;
  }, 2200);
}
