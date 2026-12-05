
import * as THREE from "three";

const relationLines = [];

function createTextSprite(text) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext("2d");
  context.font = "bold 38px Arial";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "#ffffff";
  context.shadowColor = "#202a3a";
  context.shadowBlur = 8;
  context.fillText(text, 256, 64);

  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.4, 0.6, 1);
  sprite.renderOrder = 2;
  return sprite;
}

function getPairKey(avatarA, avatarB) {
  const idA = String(avatarA.userData.memberId);
  const idB = String(avatarB.userData.memberId);
  return idA < idB ? `${idA}|${idB}` : `${idB}|${idA}`;
}

function getLaneIndex(count) {
  if (count === 0) return 0;
  const level = Math.ceil(count / 2);
  return count % 2 === 1 ? level : -level;
}

export function addRelation(scene, avatarA, avatarB, color = 0xffffff, options = {}) {
  const {
    directed = false,
    label = "",
    relationType = null,
    relationId = "",
    coupleName = ""
  } = options;

  if (!avatarA || !avatarB || avatarA === avatarB) return null;

  const pairKey = getPairKey(avatarA, avatarB);
  const samePair = relationLines.filter(group =>
    getPairKey(group.userData.avatarA, group.userData.avatarB) === pairKey
  );
  const lane = getLaneIndex(samePair.length);

  const start = avatarA.getWorldPosition(new THREE.Vector3());
  const end = avatarB.getWorldPosition(new THREE.Vector3());
  const direction = end.clone().sub(start);
  const middle = start.clone().add(end).multiplyScalar(0.5);

  let perpendicular = new THREE.Vector3(
    -direction.z,
    0,
    direction.x
  );

  if (perpendicular.lengthSq() < 0.0001) {
    perpendicular.set(1, 0, 0);
  } else {
    perpendicular.normalize();
  }

  const idA = String(avatarA.userData.memberId);
  const idB = String(avatarB.userData.memberId);

  if (idA > idB) {
    perpendicular.negate();
  }

  middle.y += 0.8;
  middle.add(perpendicular.multiplyScalar(lane * 0.5));

  const curve = new THREE.QuadraticBezierCurve3(start, middle, end);
  const geometry = new THREE.TubeGeometry(curve, 24, 0.025, 6, false);
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.9
  });

  const line = new THREE.Mesh(geometry, material);
  const group = new THREE.Group();
  group.add(line);

  // Vùng bắt chạm rộng hơn nét vẽ để có thể chọn quan hệ ngay cả khi chưa zoom sát.
  const hitGeometry = new THREE.TubeGeometry(curve, 24, 0.46, 12, false);
  const hitMaterial = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    colorWrite: false,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const hitArea = new THREE.Mesh(hitGeometry, hitMaterial);
  hitArea.name = "relation-hit-area";
  group.add(hitArea);

  if (directed) {
    const tangent = curve.getTangent(1).normalize();
    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.09, 0.3, 8),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9
      })
    );

    arrow.position.copy(
      end.clone().sub(tangent.clone().multiplyScalar(0.15))
    );
    arrow.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      tangent
    );
    group.add(arrow);
  }

  // Chỉ hiển thị nhãn chức năng cho loại "Quan hệ khác".
  // Các quan hệ có sẵn được nhận diện bằng màu, không có chữ trên đường nối.
  if (label && relationType === "other") {
    const sprite = createTextSprite(label);
    const labelPosition = curve.getPoint(0.5);
    sprite.userData.curveLabelPosition = labelPosition;
    const labelOffset = relationType === "other" ? 0.13 : 0.35;
    sprite.position.copy(labelPosition);
    // Giữ nhãn ở phía dưới đường nối theo hướng nhìn hiện tại,
    // kể cả khi người dùng xoay cây gia phả sang góc khác.
    sprite.onBeforeRender = (renderer, renderedScene, activeCamera) => {
      activeCamera.updateMatrixWorld();
      const cameraUp = new THREE.Vector3()
        .setFromMatrixColumn(activeCamera.matrixWorld, 1)
        .normalize();
      sprite.position.copy(labelPosition).addScaledVector(cameraUp, -labelOffset);
    };
    group.add(sprite);
  }

  group.userData = {
    relationId: relationId || globalThis.crypto?.randomUUID?.() ||
      `relation-${Date.now()}-${Math.random()}`,
    avatarA,
    avatarB,
    originalColor: color,
    originalOpacity: 0.9,
    directed,
    label,
    relationType,
    coupleName,
    lane
  };

  scene.add(group);
  relationLines.push(group);
  return group;
}

export function updateRelationGeometry(group) {
  if (!group?.userData?.avatarA || !group.userData.avatarB) return false;
  const { avatarA, avatarB, lane = 0, directed = false } = group.userData;
  const start = avatarA.getWorldPosition(new THREE.Vector3());
  const end = avatarB.getWorldPosition(new THREE.Vector3());
  const direction = end.clone().sub(start);
  const middle = start.clone().add(end).multiplyScalar(0.5);
  let perpendicular = new THREE.Vector3(-direction.z, 0, direction.x);
  if (perpendicular.lengthSq() < 0.0001) perpendicular.set(1, 0, 0);
  else perpendicular.normalize();
  if (String(avatarA.userData.memberId) > String(avatarB.userData.memberId)) perpendicular.negate();
  middle.y += 0.8;
  middle.add(perpendicular.multiplyScalar(lane * 0.5));
  // Khi avatar bị kéo thành elip, đường quan hệ cũng bị kéo cong/lệch theo
  // độ giãn và hướng kéo của hai đầu nối.
  const stretchA = Number(avatarA.userData.slimeStretch || 0);
  const stretchB = Number(avatarB.userData.slimeStretch || 0);
  const angleA = Number(avatarA.userData.slimePullAngle || 0);
  const angleB = Number(avatarB.userData.slimePullAngle || 0);
  const deformA = new THREE.Vector3(Math.cos(angleA), Math.sin(angleA), 0).multiplyScalar(stretchA * 0.62);
  const deformB = new THREE.Vector3(Math.cos(angleB), Math.sin(angleB), 0).multiplyScalar(stretchB * 0.62);
  middle.add(deformA).add(deformB);
  const curve = new THREE.QuadraticBezierCurve3(start, middle, end);
  const updateTube = (mesh, radius, radialSegments) => {
    if (!mesh?.geometry?.attributes?.position) return;
    const tubularSegments = 24;
    const frames = curve.computeFrenetFrames(tubularSegments, false);
    const pos = mesh.geometry.attributes.position;
    const normal = mesh.geometry.attributes.normal;
    const center = new THREE.Vector3();
    const vertex = new THREE.Vector3();
    let index = 0;
    for (let i = 0; i <= tubularSegments; i++) {
      curve.getPointAt(i / tubularSegments, center);
      for (let j = 0; j <= radialSegments; j++) {
        const v = j / radialSegments * Math.PI * 2;
        vertex.copy(center)
          .addScaledVector(frames.normals[i], Math.cos(v) * radius)
          .addScaledVector(frames.binormals[i], Math.sin(v) * radius);
        pos.setXYZ(index, vertex.x, vertex.y, vertex.z);
        if (normal) {
          const n = vertex.clone().sub(center).normalize();
          normal.setXYZ(index, n.x, n.y, n.z);
        }
        index++;
      }
    }
    pos.needsUpdate = true;
    if (normal) normal.needsUpdate = true;
    mesh.geometry.computeBoundingSphere();
  };
  const line = group.children.find(child => child.isMesh && child.name !== 'relation-hit-area' && child.geometry?.type === 'TubeGeometry');
  const hit = group.children.find(child => child.name === 'relation-hit-area');
  updateTube(line, 0.025, 6); updateTube(hit, 0.46, 12);
  if (directed) {
    const arrow = group.children.find(child => child.geometry?.type === 'ConeGeometry');
    if (arrow) {
      const tangent = curve.getTangent(1).normalize();
      arrow.position.copy(end.clone().sub(tangent.clone().multiplyScalar(0.15)));
      arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    }
  }
  const label = group.children.find(child => child.isSprite);
  if (label) {
    const labelPosition = curve.getPoint(0.5);
    if (label.userData.curveLabelPosition) label.userData.curveLabelPosition.copy(labelPosition);
    label.position.copy(labelPosition);
  }
  return true;
}

export function getRelationAt(camera, renderer, clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  const pointer = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1
  );

  const raycaster = new THREE.Raycaster();
  raycaster.params.Line.threshold = 0.18;
  raycaster.setFromCamera(pointer, camera);

  const selectableLines = relationLines.filter(group => group.visible);
  const hits = raycaster.intersectObjects(selectableLines, true);
  if (!hits.length) return null;

  // Không nhận đường quan hệ ở sát hai đầu avatar. Vùng loại trừ bao phủ
  // phần ảnh avatar đang che đường nối và thêm 5px đệm để tránh chạm nhầm.
  const endpointIsProtected = (hitPoint, avatar) => {
    if (!avatar) return false;
    const center = avatar.getWorldPosition(new THREE.Vector3());
    const cameraRight = new THREE.Vector3(1, 0, 0)
      .applyQuaternion(camera.quaternion);
    const edge = center.clone().add(
      cameraRight.multiplyScalar(Math.abs(avatar.scale.x) * 0.5)
    );
    const centerScreen = center.project(camera);
    const edgeScreen = edge.project(camera);
    const hitScreen = hitPoint.clone().project(camera);
    if (
      centerScreen.z < -1 || centerScreen.z > 1 ||
      hitScreen.z < -1 || hitScreen.z > 1
    ) return false;

    const cx = (centerScreen.x + 1) * 0.5 * rect.width;
    const cy = (1 - centerScreen.y) * 0.5 * rect.height;
    const ex = (edgeScreen.x + 1) * 0.5 * rect.width;
    const ey = (1 - edgeScreen.y) * 0.5 * rect.height;
    const hx = (hitScreen.x + 1) * 0.5 * rect.width;
    const hy = (1 - hitScreen.y) * 0.5 * rect.height;
    const protectedRadius = Math.hypot(ex - cx, ey - cy) + 5;
    return Math.hypot(hx - cx, hy - cy) <= protectedRadius;
  };

  for (const hit of hits) {
    let selected = hit.object;
    while (selected.parent && !relationLines.includes(selected)) {
      selected = selected.parent;
    }
    if (!relationLines.includes(selected)) continue;

    const { avatarA, avatarB } = selected.userData;
    if (
      endpointIsProtected(hit.point, avatarA) ||
      endpointIsProtected(hit.point, avatarB)
    ) continue;

    selected.userData._lastHitDistance = hit.distance;
    return selected;
  }
  return null;
}

export function removeRelation(scene, group) {
  const index = relationLines.indexOf(group);
  if (index < 0) return false;

  scene.remove(group);

  group.traverse(object => {
    object.geometry?.dispose();

    if (object.material) {
      if (object.material.map) object.material.map.dispose();
      object.material.dispose();
    }
  });

  relationLines.splice(index, 1);
  return true;
}

export function removeRelationsForAvatar(scene, avatar) {
  const matches = relationLines.filter(group =>
    group.userData.avatarA === avatar ||
    group.userData.avatarB === avatar
  );

  matches.forEach(group => removeRelation(scene, group));
}

export function focusRelations(selectedAvatar) {
  relationLines.forEach(group => {
    const related =
      group.userData.avatarA === selectedAvatar ||
      group.userData.avatarB === selectedAvatar;

    group.children.forEach(object => {
      if (!object.material) return;

      object.material.color.setHex(
        related ? group.userData.originalColor : 0x8494aa
      );
      object.material.opacity =
        related ? group.userData.originalOpacity : 0.55;
    });
  });
}

export function resetRelations() {
  relationLines.forEach(group => {
    group.children.forEach(object => {
      if (!object.material) return;

      object.material.color.setHex(group.userData.originalColor);
      object.material.opacity = group.userData.originalOpacity;
    });
  });
}

export function clearRelations(scene) {
  [...relationLines].forEach(group => removeRelation(scene, group));
}

export function getRelationGroups() {
  return relationLines;
}