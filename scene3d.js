import * as THREE from "three";
import { TrackballControls } from "three/addons/controls/TrackballControls.js";

export function initScene(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x202a3a);

  const camera = new THREE.PerspectiveCamera(
    55,
    container.clientWidth / Math.max(container.clientHeight, 1),
    0.001,
    10000
  );
  camera.position.set(0, 5, 20);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(container.clientWidth, container.clientHeight);
  container.appendChild(renderer.domElement);

  const canvas = renderer.domElement;
  const controls = new TrackballControls(camera, canvas);
  controls.rotateSpeed = 4.5;
  controls.zoomSpeed = 6.6;
  controls.panSpeed = 1.5;
  controls.staticMoving = true;
  controls.dynamicDampingFactor = 1;
  controls.noZoom = false;
  controls.noPan = false;
  controls.noRotate = false;
  controls.minDistance = 0.05;
  controls.maxDistance = 2000;

  // Dùng duy nhất TrackballControls cho zoom bằng con lăn và pinch hai ngón.
  // Không ghép thêm touch handler tự zoom vì nó cạnh tranh với gesture nội bộ
  // của TrackballControls, gây giật camera khi kết thúc pinch.

  scene.add(new THREE.AmbientLight(0xffffff, 1.8));
  const light = new THREE.DirectionalLight(0xffffff, 1.2);
  light.position.set(8, 12, 10);
  scene.add(light);

  const panFog = document.createElement("div");
  panFog.className = "pan-fog";
  panFog.setAttribute("aria-hidden", "true");
  container.appendChild(panFog);

  let holdTimer = null;
  let panMode = false;
  let activePointerId = null;
  let startX = 0, startY = 0, lastX = 0, lastY = 0;
  const HOLD_DELAY = 300;
  const MOVE_THRESHOLD = 8;

  function isEmptySpace(event) {
    const rect = canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObjects(scene.children, true).length === 0;
  }

  function stopHold() {
    if (holdTimer !== null) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
  }

  function startPanMode() {
    panMode = true;
    // Pan được xử lý thủ công bên dưới, vì vậy tắt cả pan/rotate nội bộ
    // để TrackballControls không cộng thêm một lần di chuyển.
    controls.noPan = true;
    controls.noRotate = true;
    panFog.classList.add("is-visible");
  }

  function endPanMode() {
    panMode = false;
    controls.noPan = false;
    controls.noRotate = false;
    panFog.classList.remove("is-visible");
  }

  canvas.addEventListener("pointerdown", event => {
    if (event.pointerType === "touch" && event.isPrimary === false) {
      // Khi ngón thứ hai đặt xuống, nhường toàn bộ gesture cho TrackballControls.
      stopHold();
      activePointerId = null;
      if (panMode) endPanMode();
      return;
    }
    if (event.button !== undefined && event.button !== 0) return;
    if (!isEmptySpace(event)) return;

    activePointerId = event.pointerId;
    startX = lastX = event.clientX;
    startY = lastY = event.clientY;
    endPanMode();
    stopHold();
    holdTimer = setTimeout(startPanMode, HOLD_DELAY);
  });

  canvas.addEventListener("pointermove", event => {
    if (event.pointerId !== activePointerId) return;

    const dx = event.clientX - startX;
    const dy = event.clientY - startY;

    if (!panMode && Math.hypot(dx, dy) > MOVE_THRESHOLD) {
      stopHold();
      activePointerId = null;
      return;
    }

    if (panMode) {
      const rect = canvas.getBoundingClientRect();
      const distance = controls.target.distanceTo(camera.position);
      const worldPerPixel =
        (2 * distance * Math.tan(
          THREE.MathUtils.degToRad(camera.fov / 2)
        )) / Math.max(rect.height, 1);

      camera.updateMatrixWorld(true);

      const right = new THREE.Vector3()
        .setFromMatrixColumn(camera.matrixWorld, 0)
        .normalize();

      const up = new THREE.Vector3()
        .setFromMatrixColumn(camera.matrixWorld, 1)
        .normalize();

      const movement = right
        .multiplyScalar(
          -(event.clientX - lastX) * worldPerPixel * controls.panSpeed
        )
        .add(
          up.multiplyScalar(
            (event.clientY - lastY) * worldPerPixel * controls.panSpeed
          )
        );

      camera.position.add(movement);
      controls.target.add(movement);

      lastX = event.clientX;
      lastY = event.clientY;
    }
  });

  function finishPointer(event) {
    if (event.pointerId !== activePointerId) return;

    stopHold();
    activePointerId = null;
    endPanMode();
  }

  canvas.addEventListener("pointerup", finishPointer);
  canvas.addEventListener("pointercancel", finishPointer);
  canvas.addEventListener("pointerleave", finishPointer);

  function resize() {
    const width = container.clientWidth;
    const height = Math.max(container.clientHeight, 1);

    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    renderer.setSize(width, height);
    controls.handleResize();
  }

  window.addEventListener("resize", resize);

  function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  }

  animate();

  return { scene, camera, renderer, controls };
}