import * as THREE from "three";

export function setupAvatarSelection(camera, renderer, avatars, onSelect, shouldIgnore = () => false) {
  const canvas = renderer.domElement;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pressTimer = null;
  let pressedAvatar = null;
  let pressStartX = 0;
  let pressStartY = 0;
  let longPressTriggered = false;
  let firstTapAvatar = null;
  let firstTapTime = 0;

  const LONG_PRESS_DELAY = 550;
  const DOUBLE_TAP_DELAY = 500;
  const MOVE_CANCEL_DISTANCE = 12;

  function getAvatarAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const visibleAvatars = avatars.filter(avatar => {
      if (!avatar.visible) return false;
      let parent = avatar.parent;
      while (parent) {
        if (!parent.visible) return false;
        parent = parent.parent;
      }
      return true;
    });
    const hits = raycaster.intersectObjects(visibleAvatars, false);
    if (hits.length) return hits[0].object;

    // Vùng nhận diện avatar rộng thêm 3px quanh mép ảnh.
    const cameraRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    let nearest = null;
    let nearestPixelDistance = Infinity;
    for (const avatar of visibleAvatars) {
      const center = avatar.getWorldPosition(new THREE.Vector3());
      const edge = center.clone().add(cameraRight.clone().multiplyScalar(avatar.scale.x * 0.5));
      const centerScreen = center.clone().project(camera);
      const edgeScreen = edge.project(camera);
      if (centerScreen.z < -1 || centerScreen.z > 1) continue;
      const sx = rect.left + (centerScreen.x + 1) * 0.5 * rect.width;
      const sy = rect.top + (1 - centerScreen.y) * 0.5 * rect.height;
      const ex = rect.left + (edgeScreen.x + 1) * 0.5 * rect.width;
      const ey = rect.top + (1 - edgeScreen.y) * 0.5 * rect.height;
      const radius = Math.hypot(ex - sx, ey - sy) + 3;
      const pixelDistance = Math.hypot(clientX - sx, clientY - sy);
      if (pixelDistance <= radius && pixelDistance < nearestPixelDistance) {
        nearest = avatar;
        nearestPixelDistance = pixelDistance;
      }
    }
    return nearest;
  }

  function clearPressTimer() {
    if (pressTimer !== null) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
  }

  canvas.addEventListener("pointerdown", event => {
    if (shouldIgnore()) return;
    if (event.button !== undefined && event.button !== 0) return;
    pressedAvatar = getAvatarAt(event.clientX, event.clientY);
    pressStartX = event.clientX;
    pressStartY = event.clientY;
    longPressTriggered = false;
    if (!pressedAvatar) return;
    clearPressTimer();
    pressTimer = setTimeout(() => {
      longPressTriggered = true;
      firstTapAvatar = null;
      firstTapTime = 0;
      onSelect(pressedAvatar, false, true);
    }, LONG_PRESS_DELAY);
  });

  canvas.addEventListener("pointermove", event => {
    if (!pressedAvatar || longPressTriggered) return;
    if (Math.hypot(event.clientX - pressStartX, event.clientY - pressStartY) > MOVE_CANCEL_DISTANCE) {
      clearPressTimer();
      pressedAvatar = null;
      firstTapAvatar = null;
      firstTapTime = 0;
    }
  });

  function finishPress() {
    clearPressTimer();
    if (!pressedAvatar) return;
    const avatar = pressedAvatar;
    pressedAvatar = null;
    if (longPressTriggered) {
      longPressTriggered = false;
      return;
    }
    const now = Date.now();
    const doubleTap = avatar === firstTapAvatar && now - firstTapTime <= DOUBLE_TAP_DELAY;
    if (doubleTap) {
      onSelect(avatar, true, false);
      firstTapAvatar = null;
      firstTapTime = 0;
    } else {
      firstTapAvatar = avatar;
      firstTapTime = now;
      onSelect(avatar, false, false);
    }
  }

  canvas.addEventListener("pointerup", finishPress);
  canvas.addEventListener("pointercancel", () => {
    clearPressTimer();
    pressedAvatar = null;
    longPressTriggered = false;
  });
  canvas.addEventListener("pointerleave", () => {
    clearPressTimer();
    pressedAvatar = null;
    longPressTriggered = false;
  });
}
