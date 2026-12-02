import * as THREE from 'three';

/**
 * Renderiza un radar/minimapa 2D en tiempo real con edificios, zona segura, bots y jugador.
 * @param {HTMLCanvasElement} canvas
 * @param {{ arenaRadius: number, colliders: THREE.Box3[] }} world
 */
export function createMinimap(canvas, world) {
  const ctx = canvas?.getContext('2d');
  const camDir = new THREE.Vector3();

  // Proyectar huellas estáticas de edificios/coberturas una sola vez
  const obstacles = world.colliders.map((box) => ({
    x: box.min.x,
    z: box.min.z,
    w: box.max.x - box.min.x,
    d: box.max.z - box.min.z
  }));

  const render = ({ playerPos, camera, zoneStatus, botPositions }) => {
    if (!ctx || !canvas) return;

    const size = canvas.width;
    const half = size * 0.5;
    const worldExtent = world.arenaRadius + 6;
    const scale = (half - 6) / worldExtent;

    const toMapX = (wx) => half + wx * scale;
    const toMapY = (wz) => half + wz * scale;

    ctx.clearRect(0, 0, size, size);

    // Recorte circular del radar
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    // Fondo oscuro del radar
    ctx.fillStyle = 'rgba(6, 10, 22, 0.9)';
    ctx.fillRect(0, 0, size, size);

    // Anillos de distancia de referencia
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.14)';
    ctx.lineWidth = 1;
    for (const rFactor of [0.33, 0.66, 0.96]) {
      ctx.beginPath();
      ctx.arc(half, half, (half - 4) * rFactor, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Estructuras / edificios del mapa
    ctx.fillStyle = 'rgba(84, 118, 178, 0.48)';
    for (const ob of obstacles) {
      ctx.fillRect(toMapX(ob.x), toMapY(ob.z), Math.max(2, ob.w * scale), Math.max(2, ob.d * scale));
    }

    // Siguiente anillo objetivo (cian punteado)
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.65)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(
      toMapX(zoneStatus.centerX),
      toMapY(zoneStatus.centerZ),
      Math.max(2, zoneStatus.targetRadius * scale),
      0,
      Math.PI * 2
    );
    ctx.stroke();
    ctx.restore();

    // Anillo actual de la tormenta (magenta)
    ctx.strokeStyle = '#ff007f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(
      toMapX(zoneStatus.centerX),
      toMapY(zoneStatus.centerZ),
      Math.max(2, zoneStatus.currentRadius * scale),
      0,
      Math.PI * 2
    );
    ctx.stroke();

    // Bots enemigos dentro del rango de sensor (55u)
    ctx.fillStyle = '#ff2a6d';
    for (const bot of botPositions) {
      const distToPlayer = Math.hypot(bot.x - playerPos.x, bot.z - playerPos.z);
      if (distToPlayer > 55) continue;
      ctx.beginPath();
      ctx.arc(toMapX(bot.x), toMapY(bot.z), 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Jugador y cono de dirección de cámara
    const px = toMapX(playerPos.x);
    const py = toMapY(playerPos.z);
    camera.getWorldDirection(camDir);
    const angle = Math.atan2(camDir.z, camDir.x);

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);

    // Cono de visión
    ctx.fillStyle = 'rgba(0, 240, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 14, -0.42, 0.42);
    ctx.closePath();
    ctx.fill();

    // Triángulo del jugador
    ctx.fillStyle = '#fcee0a';
    ctx.beginPath();
    ctx.moveTo(5.5, 0);
    ctx.lineTo(-4, -3.5);
    ctx.lineTo(-4, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();

    // Borde neón exterior
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.stroke();
  };

  return { render };
}
