const ZONE_PHASES = [
  { waitTime: 12, shrinkTime: 18, targetRadius: 56, damagePerSec: 4 },
  { waitTime: 10, shrinkTime: 18, targetRadius: 34, damagePerSec: 8 },
  { waitTime: 8, shrinkTime: 16, targetRadius: 16, damagePerSec: 14 },
  { waitTime: 6, shrinkTime: 14, targetRadius: 5, damagePerSec: 22 }
];

/**
 * Gestiona la Zona Segura y la reducción progresiva de la tormenta electromagnética.
 * @param {{ arenaRadius: number, stormRing: import('three').Mesh }} world
 */
export function createZoneController(world) {
  const initialRadius = world.arenaRadius;

  const state = {
    phaseIndex: 0,
    stage: 'waiting', // 'waiting' | 'shrinking' | 'final'
    timer: ZONE_PHASES[0].waitTime,
    currentRadius: initialRadius,
    startRadius: initialRadius,
    targetRadius: ZONE_PHASES[0].targetRadius,
    damagePerSec: ZONE_PHASES[0].damagePerSec,
    centerX: 0,
    centerZ: 0
  };

  const syncRingMesh = () => {
    const scaleFactor = Math.max(0.02, state.currentRadius / initialRadius);
    world.stormRing.scale.set(scaleFactor, 1, scaleFactor);
    world.stormRing.position.x = state.centerX;
    world.stormRing.position.z = state.centerZ;
  };

  const reset = () => {
    state.phaseIndex = 0;
    state.stage = 'waiting';
    state.timer = ZONE_PHASES[0].waitTime;
    state.currentRadius = initialRadius;
    state.startRadius = initialRadius;
    state.targetRadius = ZONE_PHASES[0].targetRadius;
    state.damagePerSec = ZONE_PHASES[0].damagePerSec;
    // Ligero desplazamiento aleatorio del centro final para variar partidas
    state.centerX = (Math.random() - 0.5) * 14;
    state.centerZ = (Math.random() - 0.5) * 14;
    syncRingMesh();
  };

  const update = (delta) => {
    if (state.stage === 'final') {
      return;
    }

    const phase = ZONE_PHASES[state.phaseIndex];
    state.timer -= delta;

    if (state.stage === 'waiting') {
      if (state.timer <= 0) {
        state.stage = 'shrinking';
        state.startRadius = state.currentRadius;
        state.targetRadius = phase.targetRadius;
        state.timer = phase.shrinkTime;
      }
      return;
    }

    if (state.stage === 'shrinking') {
      const progress = 1 - Math.max(0, state.timer) / phase.shrinkTime;
      state.currentRadius =
        state.startRadius + (state.targetRadius - state.startRadius) * Math.min(1, progress);
      syncRingMesh();

      if (state.timer <= 0) {
        state.currentRadius = state.targetRadius;
        syncRingMesh();

        if (state.phaseIndex + 1 < ZONE_PHASES.length) {
          state.phaseIndex += 1;
          const nextPhase = ZONE_PHASES[state.phaseIndex];
          state.stage = 'waiting';
          state.timer = nextPhase.waitTime;
          state.targetRadius = nextPhase.targetRadius;
          state.damagePerSec = nextPhase.damagePerSec;
        } else {
          state.stage = 'final';
          state.timer = 0;
        }
      }
    }
  };

  const isOutside = (pos) => {
    const dist = Math.hypot(pos.x - state.centerX, pos.z - state.centerZ);
    return dist > state.currentRadius;
  };

  const getStatus = () => ({
    phase: state.phaseIndex + 1,
    stage: state.stage,
    timeRemaining: Math.max(0, Math.ceil(state.timer)),
    currentRadius: state.currentRadius,
    targetRadius: state.targetRadius,
    damagePerSec: state.damagePerSec,
    centerX: state.centerX,
    centerZ: state.centerZ
  });

  return { reset, update, isOutside, getStatus };
}
