/**
 * Gestor unificado de entrada para escritorio (teclado + ratón) y móvil (joystick + botones táctiles).
 * @param {HTMLCanvasElement} canvas
 * @param {{
 *   joystickZone?: HTMLElement | null,
 *   joystickKnob?: HTMLElement | null,
 *   lookZone?: HTMLElement | null,
 *   btnJump?: HTMLElement | null,
 *   btnSprint?: HTMLElement | null,
 *   btnCrouch?: HTMLElement | null,
 *   btnAim?: HTMLElement | null,
 *   btnFire?: HTMLElement | null,
 *   btnReload?: HTMLElement | null,
 *   btnMedkit?: HTMLElement | null,
 *   btnSwitchWeapon?: HTMLElement | null
 * }} touchElements
 */
export function createInputManager(canvas, touchElements = {}) {
  const keys = new Set();

  let enabled = false;
  let lookDeltaX = 0;
  let lookDeltaY = 0;
  let jumpQueued = false;
  let reloadQueued = false;
  let healQueued = false;
  let switchWeaponQueued = false;
  let crouchToggled = false;
  let aimHeldMouse = false;
  let fireHeldMouse = false;
  let firePressedQueued = false;
  let mouseDragging = false;
  let lastMouseX = 0;
  let lastMouseY = 0;

  // Estado táctil
  let joyPointerId = null;
  let joyX = 0;
  let joyY = 0;
  let lookPointerId = null;
  let lastTouchLookX = 0;
  let lastTouchLookY = 0;
  let touchSprintToggled = false;
  let touchAimToggled = false;
  let touchFireHeld = false;

  const {
    joystickZone,
    joystickKnob,
    lookZone,
    btnJump,
    btnSprint,
    btnCrouch,
    btnAim,
    btnFire,
    btnReload,
    btnMedkit,
    btnSwitchWeapon
  } = touchElements;

  const syncTouchButtonVisuals = () => {
    btnSprint?.classList.toggle('is-active', touchSprintToggled);
    btnCrouch?.classList.toggle('is-active', crouchToggled);
    btnAim?.classList.toggle('is-active', touchAimToggled);
    btnFire?.classList.toggle('is-active', touchFireHeld);
  };

  const resetJoystick = () => {
    joyPointerId = null;
    joyX = 0;
    joyY = 0;
    if (joystickKnob) {
      joystickKnob.style.transform = 'translate(-50%, -50%)';
    }
  };

  const updateJoystickFromPointer = (clientX, clientY) => {
    if (!joystickZone) return;
    const rect = joystickZone.getBoundingClientRect();
    const radius = Math.max(rect.width * 0.5, 1);
    const centerX = rect.left + rect.width * 0.5;
    const centerY = rect.top + rect.height * 0.5;

    let dx = (clientX - centerX) / radius;
    let dy = (clientY - centerY) / radius;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }

    joyX = Math.abs(dx) < 0.08 ? 0 : dx;
    joyY = Math.abs(dy) < 0.08 ? 0 : dy;

    if (joystickKnob) {
      const shiftPctX = dx * 55;
      const shiftPctY = dy * 55;
      joystickKnob.style.transform = `translate(calc(-50% + ${shiftPctX}%), calc(-50% + ${shiftPctY}%))`;
    }
  };

  // --- Eventos de teclado ---
  const onKeyDown = (event) => {
    if (!enabled) return;
    keys.add(event.code);

    if (event.code === 'Space' && !event.repeat) {
      jumpQueued = true;
    }
    if (event.code === 'KeyC' && !event.repeat) {
      crouchToggled = !crouchToggled;
      syncTouchButtonVisuals();
    }
    if (event.code === 'KeyR' && !event.repeat) {
      reloadQueued = true;
    }
    if (event.code === 'KeyE' && !event.repeat) {
      healQueued = true;
    }
    if (event.code === 'KeyQ' && !event.repeat) {
      switchWeaponQueued = true;
    }
    if (event.code === 'KeyF' && !event.repeat) {
      firePressedQueued = true;
    }
  };

  const onKeyUp = (event) => {
    keys.delete(event.code);
  };

  // --- Eventos de ratón (Pointer Lock + fallback por arrastre) ---
  const onCanvasMouseDown = (event) => {
    if (!enabled) return;
    if (event.button === 2) {
      aimHeldMouse = true;
      return;
    }
    if (event.button === 0) {
      if (document.pointerLockElement === canvas) {
        fireHeldMouse = true;
        firePressedQueued = true;
      } else if (canvas.requestPointerLock) {
        try {
          const lockAttempt = canvas.requestPointerLock();
          if (lockAttempt && typeof lockAttempt.catch === 'function') {
            lockAttempt.catch(() => {});
          }
        } catch {
          // Respaldo por arrastre manual si Pointer Lock está bloqueado
        }
      }
      mouseDragging = true;
      lastMouseX = event.clientX;
      lastMouseY = event.clientY;
    }
  };

  const onWindowMouseUp = (event) => {
    if (event.button === 2) {
      aimHeldMouse = false;
    }
    if (event.button === 0) {
      fireHeldMouse = false;
      mouseDragging = false;
    }
  };

  const onWindowMouseMove = (event) => {
    if (!enabled) return;
    if (document.pointerLockElement === canvas) {
      lookDeltaX += event.movementX;
      lookDeltaY += event.movementY;
    } else if (mouseDragging) {
      lookDeltaX += event.clientX - lastMouseX;
      lookDeltaY += event.clientY - lastMouseY;
      lastMouseX = event.clientX;
      lastMouseY = event.clientY;
    }
  };

  const onContextMenu = (event) => {
    if (enabled) event.preventDefault();
  };

  // --- Eventos táctiles (Joystick + Cámara + Botones) ---
  const onJoyPointerDown = (event) => {
    if (!enabled || joyPointerId !== null) return;
    joyPointerId = event.pointerId;
    joystickZone?.setPointerCapture?.(event.pointerId);
    updateJoystickFromPointer(event.clientX, event.clientY);
  };

  const onJoyPointerMove = (event) => {
    if (!enabled || event.pointerId !== joyPointerId) return;
    updateJoystickFromPointer(event.clientX, event.clientY);
  };

  const onJoyPointerUp = (event) => {
    if (event.pointerId === joyPointerId) {
      resetJoystick();
    }
  };

  const onLookPointerDown = (event) => {
    if (!enabled || lookPointerId !== null) return;
    lookPointerId = event.pointerId;
    lastTouchLookX = event.clientX;
    lastTouchLookY = event.clientY;
    lookZone?.setPointerCapture?.(event.pointerId);
  };

  const onLookPointerMove = (event) => {
    if (!enabled || event.pointerId !== lookPointerId) return;
    lookDeltaX += (event.clientX - lastTouchLookX) * 1.45;
    lookDeltaY += (event.clientY - lastTouchLookY) * 1.45;
    lastTouchLookX = event.clientX;
    lastTouchLookY = event.clientY;
  };

  const onLookPointerUp = (event) => {
    if (event.pointerId === lookPointerId) {
      lookPointerId = null;
    }
  };

  const onTouchJump = (event) => {
    event.preventDefault();
    if (enabled) jumpQueued = true;
  };

  const onTouchSprint = (event) => {
    event.preventDefault();
    if (!enabled) return;
    touchSprintToggled = !touchSprintToggled;
    syncTouchButtonVisuals();
  };

  const onTouchCrouch = (event) => {
    event.preventDefault();
    if (!enabled) return;
    crouchToggled = !crouchToggled;
    syncTouchButtonVisuals();
  };

  const onTouchAim = (event) => {
    event.preventDefault();
    if (!enabled) return;
    touchAimToggled = !touchAimToggled;
    syncTouchButtonVisuals();
  };

  const onTouchFireDown = (event) => {
    event.preventDefault();
    if (!enabled) return;
    touchFireHeld = true;
    firePressedQueued = true;
    btnFire?.setPointerCapture?.(event.pointerId);
    syncTouchButtonVisuals();
  };

  const onTouchFireUp = (event) => {
    event.preventDefault();
    touchFireHeld = false;
    syncTouchButtonVisuals();
  };

  const onTouchReload = (event) => {
    event.preventDefault();
    if (enabled) reloadQueued = true;
  };

  const onTouchMedkit = (event) => {
    event.preventDefault();
    if (enabled) healQueued = true;
  };

  const onTouchSwitchWeapon = (event) => {
    event.preventDefault();
    if (enabled) switchWeaponQueued = true;
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousedown', onCanvasMouseDown);
  canvas.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('mouseup', onWindowMouseUp);
  window.addEventListener('mousemove', onWindowMouseMove);

  joystickZone?.addEventListener('pointerdown', onJoyPointerDown);
  joystickZone?.addEventListener('pointermove', onJoyPointerMove);
  joystickZone?.addEventListener('pointerup', onJoyPointerUp);
  joystickZone?.addEventListener('pointercancel', onJoyPointerUp);

  lookZone?.addEventListener('pointerdown', onLookPointerDown);
  lookZone?.addEventListener('pointermove', onLookPointerMove);
  lookZone?.addEventListener('pointerup', onLookPointerUp);
  lookZone?.addEventListener('pointercancel', onLookPointerUp);

  btnJump?.addEventListener('pointerdown', onTouchJump);
  btnSprint?.addEventListener('pointerdown', onTouchSprint);
  btnCrouch?.addEventListener('pointerdown', onTouchCrouch);
  btnAim?.addEventListener('pointerdown', onTouchAim);
  btnFire?.addEventListener('pointerdown', onTouchFireDown);
  btnFire?.addEventListener('pointerup', onTouchFireUp);
  btnFire?.addEventListener('pointercancel', onTouchFireUp);
  btnReload?.addEventListener('pointerdown', onTouchReload);
  btnMedkit?.addEventListener('pointerdown', onTouchMedkit);
  btnSwitchWeapon?.addEventListener('pointerdown', onTouchSwitchWeapon);

  const reset = () => {
    keys.clear();
    lookDeltaX = 0;
    lookDeltaY = 0;
    jumpQueued = false;
    reloadQueued = false;
    healQueued = false;
    switchWeaponQueued = false;
    crouchToggled = false;
    aimHeldMouse = false;
    fireHeldMouse = false;
    firePressedQueued = false;
    mouseDragging = false;
    lookPointerId = null;
    touchSprintToggled = false;
    touchAimToggled = false;
    touchFireHeld = false;
    resetJoystick();
    syncTouchButtonVisuals();
    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      document.exitPointerLock();
    }
  };

  const setEnabled = (value) => {
    enabled = Boolean(value);
    if (!enabled) reset();
  };

  /**
   * Devuelve el estado normalizado de movimiento, cámara y acciones de combate.
   */
  const consumeState = () => {
    let moveX = joyX;
    let moveZ = joyY;

    if (keys.has('KeyD') || keys.has('ArrowRight')) moveX += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) moveX -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) moveZ += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) moveZ -= 1;

    const mag = Math.hypot(moveX, moveZ);
    if (mag > 1) {
      moveX /= mag;
      moveZ /= mag;
    }

    const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchSprintToggled;
    const aim = aimHeldMouse || touchAimToggled;
    const fireHeld = fireHeldMouse || keys.has('KeyF') || touchFireHeld;

    const state = {
      moveX,
      moveZ,
      lookDeltaX,
      lookDeltaY,
      sprint,
      crouch: crouchToggled,
      jumpPressed: jumpQueued,
      aim,
      fireHeld,
      firePressed: firePressedQueued,
      reloadPressed: reloadQueued,
      healPressed: healQueued,
      switchWeaponPressed: switchWeaponQueued,
      pointerLocked: document.pointerLockElement === canvas
    };

    lookDeltaX = 0;
    lookDeltaY = 0;
    jumpQueued = false;
    firePressedQueued = false;
    reloadQueued = false;
    healQueued = false;
    switchWeaponQueued = false;

    return state;
  };

  const dispose = () => {
    reset();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    canvas.removeEventListener('mousedown', onCanvasMouseDown);
    canvas.removeEventListener('contextmenu', onContextMenu);
    window.removeEventListener('mouseup', onWindowMouseUp);
    window.removeEventListener('mousemove', onWindowMouseMove);
    joystickZone?.removeEventListener('pointerdown', onJoyPointerDown);
    joystickZone?.removeEventListener('pointermove', onJoyPointerMove);
    joystickZone?.removeEventListener('pointerup', onJoyPointerUp);
    joystickZone?.removeEventListener('pointercancel', onJoyPointerUp);
    lookZone?.removeEventListener('pointerdown', onLookPointerDown);
    lookZone?.removeEventListener('pointermove', onLookPointerMove);
    lookZone?.removeEventListener('pointerup', onLookPointerUp);
    lookZone?.removeEventListener('pointercancel', onLookPointerUp);
    btnJump?.removeEventListener('pointerdown', onTouchJump);
    btnSprint?.removeEventListener('pointerdown', onTouchSprint);
    btnCrouch?.removeEventListener('pointerdown', onTouchCrouch);
    btnAim?.removeEventListener('pointerdown', onTouchAim);
    btnFire?.removeEventListener('pointerdown', onTouchFireDown);
    btnFire?.removeEventListener('pointerup', onTouchFireUp);
    btnFire?.removeEventListener('pointercancel', onTouchFireUp);
    btnReload?.removeEventListener('pointerdown', onTouchReload);
    btnMedkit?.removeEventListener('pointerdown', onTouchMedkit);
    btnSwitchWeapon?.removeEventListener('pointerdown', onTouchSwitchWeapon);
  };

  return { setEnabled, reset, consumeState, dispose };
}
