import * as THREE from "three";

const SEASON_COLORS = [0xf2a7c5, 0x9ac7f5, 0xb7d9a2, 0xf2cf86];

function drawCircularImage(image, color = 0x66758a) {
  const size = 768;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 366, 0, Math.PI * 2);
  ctx.clip();

  if (image && image.width && image.height) {
    const scale = Math.max(size / image.width, size / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    ctx.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
  } else {
    ctx.fillStyle = `#${color.toString(16).padStart(6, "0")}`;
    ctx.fillRect(0, 0, size, size);
  }

  ctx.restore();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 366, 0, Math.PI * 2);
  ctx.strokeStyle = "#dce6ee";
  ctx.lineWidth = 15;
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createSeasonGroup(scene, seasonName, seasonIndex = 0, seasonId = "") {
  const group = new THREE.Group();
  group.userData.seasonName = seasonName;
  group.userData.seasonIndex = seasonIndex;
  group.userData.seasonId = seasonId || seasonName;
  const seasonSpacing = 2.75;
  group.position.set(
    ((seasonIndex % 3) * 10.5 - 10.5) * seasonSpacing,
    (Math.floor(seasonIndex / 3) * -8.5) * seasonSpacing,
    ((Math.floor(seasonIndex / 3) % 2) * -2.5) * seasonSpacing
  );
  scene.add(group);
  return group;
}

export function createMemberAvatar(group, data, position) {
  const seasonIndex = data.seasonIndex ?? group.userData.seasonIndex ?? 0;
  const fallbackColor = SEASON_COLORS[seasonIndex % SEASON_COLORS.length];
  const material = new THREE.SpriteMaterial({
    map: drawCircularImage(null, fallbackColor),
    transparent: true,
    alphaTest: 0.05,
    depthTest: true,
    depthWrite: true
  });
  const avatar = new THREE.Sprite(material);
  avatar.renderOrder = 2;
  avatar.position.copy(position || new THREE.Vector3());
  avatar.scale.set(1.05, 1.05, 1);
  avatar.userData = {
    memberId: data.memberId || globalThis.crypto?.randomUUID?.() || `member-${Date.now()}-${Math.random()}`,
    memberName: data.stageName || data.realName || "Thành viên mới",
    realName: data.realName || "",
    stageName: data.stageName || "",
    birthDate: data.birthDate || "",
    introduction: data.introduction || "",
    seasonName: data.seasonName || group.userData.seasonName || "",
    seasonId: data.seasonId || group.userData.seasonId || "",
    seasonIndex,
    imageUrl: data.imageUrl || data.imageData || "",
    imageData: data.imageData || ""
  };

  const imageUrl = data.imageUrl || data.imageData || "";
  if (imageUrl) {
    const loader = new THREE.TextureLoader();
    loader.load(imageUrl, loadedTexture => {
      const circularTexture = drawCircularImage(loadedTexture.image, fallbackColor);
      material.map?.dispose();
      material.map = circularTexture;
      material.needsUpdate = true;
      loadedTexture.dispose();
    }, undefined, error => {
      console.warn("Không tải được ảnh thành viên:", error);
    });
  }

  group.add(avatar);
  return avatar;
}

export function updateMemberAvatarImage(avatar, imageUrl) {
  if (!avatar?.material) return false;

  const fallbackColor = SEASON_COLORS[
    (avatar.userData.seasonIndex || 0) % SEASON_COLORS.length
  ];

  if (!imageUrl) {
    avatar.material.map?.dispose();
    avatar.material.map = drawCircularImage(null, fallbackColor);
    avatar.material.needsUpdate = true;
    avatar.userData.imageUrl = "";
    avatar.userData.imageData = "";
    return true;
  }

  const image = new Image();
  image.onload = () => {
    const texture = drawCircularImage(image, fallbackColor);
    avatar.material.map?.dispose();
    avatar.material.map = texture;
    avatar.material.needsUpdate = true;
  };
  image.onerror = () => console.warn("Không cập nhật được ảnh thành viên.");
  image.src = imageUrl;

  avatar.userData.imageUrl = imageUrl;
  avatar.userData.imageData = imageUrl;
  return true;
}