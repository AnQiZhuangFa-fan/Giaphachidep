import * as THREE from "three";
import { initScene } from "./scene3d.js";
import {
  createSeasonGroup,
  createMemberAvatar,
  updateMemberAvatarImage
} from "./avatar.js";
import {
  addRelation, focusRelations, resetRelations, getRelationAt,
  removeRelation, removeRelationsForAvatar, clearRelations, updateRelationGeometry
} from "./relations.js";
import { setupAvatarSelection } from "./controls.js";
import {
  auth, db, signInAnonymously, signInWithEmailAndPassword,
  onAuthStateChanged, signOut, collection, doc, getDoc, getDocs,
  setDoc, deleteDoc, addDoc, serverTimestamp, query, where
} from "./firebase.js";

const ADMIN_UID = "jdNPhNx84OfaTukUb5lJ4JgEFuG2";
const container = document.getElementById("scene");
if (!container) throw new Error("Không tìm thấy #scene");

const { scene, camera, renderer, controls } = initScene(container);
const allAvatars = [];
const seasonGroups = new Map();
const relationPairs = [];
const namedGroups = new Map();
const groupMeshes = new Map();
const groupOutlines = new Map();
const GROUP_OUTLINE_COLORS = ["#E4C0FF", "#C0FFFB", "#FF9F9F", "#FFC1ED", "#C0FFCB", "#FFEEBD"];
let highlightedGroupIds = new Set();
let groupHighlightActive = false;

const relationTypes = [
  {id:"lover",label:"Người yêu",color:0xFF4800,directed:false},
  {id:"ex-lover",label:"Người yêu cũ",color:0xFF9568,directed:false},
  {id:"married",label:"Vợ chồng",color:0xFF6E7D,directed:false},
  {id:"divorced",label:"Ly hôn",color:0xFFB9BD,directed:false},
  {id:"father",label:"Cha",color:0x0B8A00,directed:true},
  {id:"adoptive-father",label:"Cha nuôi",color:0xABFFA4,directed:true},
  {id:"mother",label:"Mẹ",color:0x78EFFF,directed:true},
  {id:"adoptive-mother",label:"Mẹ nuôi",color:0xF4FFAC,directed:true},
  {id:"old-ambiguous",label:"Mập mờ cũ",color:0xFFD063,directed:false},
  {id:"ambiguous",label:"Mập mờ",color:0xFFB200,directed:false},
  {id:"older-sister",label:"Chị",color:0x35006A,directed:true},
  {id:"older-brother",label:"Anh",color:0x7F00FF,directed:true},
  {id:"aunt",label:"Dì",color:0xBB77FF,directed:true},
  {id:"baby",label:"Hồng hài nhi",color:0x00FFAE,directed:true},
  {id:"white-moonlight",label:"Bạch nguyệt quang",color:0xFFAEEC,directed:true},
  {id:"teacher",label:"Cô",color:0xB0B0B0,directed:true},
  {id:"childhood-friend",label:"Thanh mai trúc mã",color:0xFF78FC,directed:false},
  {id:"microwave",label:"Lò vi sóng",color:0xB9C1FF,directed:false},
  {id:"crush",label:"Crush",color:0x860018,directed:true},
  {id:"other",label:"Vai trò khác",color:0xFFFFFF,directed:true}
];

let editMode = "off";
let selectedRole = null;
let firstRelationAvatar = null;
let isAdmin = false;
let editHasChanges = false;
let anonymousLoginPending = false;
let loadingData = false;
let baselineMembers = new Map();
let baselineRelations = new Map();
let baselineSeasons = new Map();
let baselineNamedGroups = new Map();
let groupsDataAvailable = true;
let inboxLayer = null;
let inboxContent = null;
let inboxButton = null;
let adminInboxButton = null;
let shoutoutButton = null;
const SHOUTOUT_COLLECTION = "publicContent";
const SHOUTOUT_DOCUMENT = "shoutoutBoard";
const DEFAULT_SHOUTOUT_TEXT = "";
const DAY2_STATUS_DOCUMENT = "concertDay2";
let concertDay2Confirmed = false;
let day2StatusLoaded = false;
let day2CounterElement = null;
let day2AdminButton = null;

function renderDay2Counter() {
  document.body.classList.toggle("day2-confirmed-layout", Boolean(day2StatusLoaded && concertDay2Confirmed));
  if (!day2CounterElement) return;
  if (!day2StatusLoaded) {
    day2CounterElement.textContent = "Đang tải trạng thái Day 2...";
    day2CounterElement.setAttribute("aria-label", day2CounterElement.textContent);
    return;
  }
  if (concertDay2Confirmed) {
    day2CounterElement.textContent = "Gió vẫn thổi, tình yêu vẫn còn đó. Sau một hành trình dài đằng đẵng chờ đợi, những Gió Em cuối cùng cũng có một mái nhà để trở về, một cuộc hẹn để mong chờ và một lần nữa được gặp lại những người mình thương.";
    day2CounterElement.setAttribute("aria-label", "Gió vẫn thổi, tình yêu vẫn còn đó. Sau một hành trình dài đằng đẵng chờ đợi, những Gió Em cuối cùng cũng có một mái nhà để trở về, một cuộc hẹn để mong chờ và một lần nữa được gặp lại những người mình thương.");
    return;
  }
  const start = new Date(2025, 3, 12);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  start.setHours(0, 0, 0, 0);
  const days = Math.max(0, Math.floor((today.getTime() - start.getTime()) / 86400000));
  day2CounterElement.textContent = `${days} ngày đợi concert Chị Đẹp Day 2`;
  day2CounterElement.setAttribute("aria-label", day2CounterElement.textContent);
}

function ensureDay2UI() {
  if (!day2CounterElement) day2CounterElement = $("concert-day2-counter");
  if (!day2CounterElement) {
    day2CounterElement = document.createElement("div");
    day2CounterElement.id = "concert-day2-counter";
    Object.assign(day2CounterElement.style, {
      position: "fixed", left: "50%", bottom: "calc(11px + env(safe-area-inset-bottom))",
      transform: "translateX(-50%)", zIndex: "30", width: "max-content",
      maxWidth: "94vw", boxSizing: "border-box", padding: "4px 10px",
      color: "#b9c6d8", font: "12px/1.35 Arial,sans-serif", textAlign: "center",
      letterSpacing: ".15px", textShadow: "0 1px 4px #000", pointerEvents: "none"
    });
    document.body.appendChild(day2CounterElement);
  }
  renderDay2Counter();

  const actions = document.querySelector(".tool-actions");
  if (actions && !day2AdminButton) {
    day2AdminButton = document.createElement("button");
    day2AdminButton.type = "button";
    day2AdminButton.id = "day2-admin-button";
    day2AdminButton.textContent = "★ Day 2";
    day2AdminButton.title = "Bật hoặc đặt lại trạng thái concert Chị Đẹp Day 2";
    day2AdminButton.className = "day2-admin-action";
    day2AdminButton.addEventListener("click", async () => {
      if (!isAdmin) return;
      const nextState = !concertDay2Confirmed;
      const confirmed = await showConfirmDialog(
        nextState ? "Xác nhận concert Day 2" : "Đặt lại trạng thái Day 2",
        nextState
          ? "Concert Chị Đẹp thật sự đã có Day 2 chưa? Xác nhận để hiện lời chúc mừng cho tất cả Gió Em."
          : "Đặt lại về trạng thái chưa có Day 2? Dòng đếm ngày sẽ xuất hiện trở lại cho tất cả người xem.",
        nextState ? "Đã có Day 2" : "Đặt lại"
      );
      if (!confirmed) return;
      day2AdminButton.disabled = true;
      try {
        await setDoc(doc(db, SHOUTOUT_COLLECTION, DAY2_STATUS_DOCUMENT), {
          confirmed: nextState,
          updatedAt: serverTimestamp(),
          updatedBy: auth.currentUser?.uid || ""
        }, {merge:true});
        concertDay2Confirmed = nextState;
        day2StatusLoaded = true;
        renderDay2Counter();
        showAdminToast(nextState ? "Đã xác nhận concert Chị Đẹp Day 2." : "Đã đặt lại trạng thái chưa có Day 2.");
      } catch (error) {
        console.error("Không thể cập nhật trạng thái Day 2:", error);
        await showNotice("Không thể cập nhật Day 2", error.message || error.code || "Lỗi không xác định.");
      } finally {
        day2AdminButton.disabled = false;
      }
    });
    actions.appendChild(day2AdminButton);
  }
  if (day2AdminButton) {
    day2AdminButton.style.display = isAdmin ? "inline-flex" : "none";
    day2AdminButton.textContent = concertDay2Confirmed ? "✓ Day 2" : "★ Day 2";
  }
}

async function loadDay2Status() {
  try {
    const snapshot = await getDoc(doc(db, SHOUTOUT_COLLECTION, DAY2_STATUS_DOCUMENT));
    concertDay2Confirmed = Boolean(snapshot.exists() && snapshot.data().confirmed === true);
    day2StatusLoaded = true;
  } catch (error) {
    day2StatusLoaded = false;
    console.error("Không tải được trạng thái concert Day 2:", error);
  }
  renderDay2Counter();
  if (day2AdminButton) day2AdminButton.textContent = concertDay2Confirmed ? "✓ Day 2" : "★ Day 2";
}

const $ = id => document.getElementById(id);
const info = $("member-info");
const detailPanel = $("member-detail");
const detailClose = $("detail-close");
const detailName = $("detail-name");
const detailRealName = $("detail-real-name");
const detailStageName = $("detail-stage-name");
const detailBirthDate = $("detail-birth-date");
const detailIntroduction = $("detail-introduction");
const detailRelations = $("detail-relations");
const roleLegend = $("role-legend");
const legendToggle = $("legend-toggle");
const legendClose = $("legend-close");
const searchInput = $("member-search");
const searchResults = $("search-results");
const familyStats = $("family-stats");
const pencilButton = $("pencil-button");
const pencilPanel = $("pencil-panel");
const editMemberModeButton = $("edit-member-mode-button");
const roleOptions = $("role-options");
const instruction = $("tool-instruction");
const eraserButton = $("eraser-button");
const addMemberButton = $("add-member-button");
const addNamedGroupButton = $("add-group-button");
const editSubmitButton = $("edit-submit");
const editCancelButton = $("edit-cancel");
const editStatus = $("edit-status");
const adminEmail = $("admin-email");
const adminPassword = $("admin-password");
const adminLoginButton = $("admin-login");
const adminNote = document.querySelector(".admin-note");
const overlay = $("member-form-overlay");
const memberForm = $("member-form");
const memberSeasonOptions = $("member-season-options");
const seasonPicker = $("season-picker");
const seasonPickerToggle = $("season-picker-toggle");
const formClose = $("member-form-close");
const memberEntries = $("member-entries");
const addMemberRowButton = $("add-member-row");


function normalizeText(value) {
  return String(value || "").toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d").trim();
}

function showAdminToast(message,duration=3000) {
  $("admin-toast")?.remove();
  const toast = document.createElement("div");
  toast.id = "admin-toast";
  toast.textContent = message;
  Object.assign(toast.style,{
    position:"fixed",top:"75px",left:"50%",
    transform:"translateX(-50%)",zIndex:"6000",
    padding:"13px 20px",border:"1px solid #78EFFF",
    borderRadius:"12px",background:"#29364a",
    color:"#78EFFF",fontSize:"14px",fontWeight:"bold",
    textAlign:"center",maxWidth:"90%"
  });
  document.body.appendChild(toast);
  setTimeout(()=>toast.remove(),duration);
}

function openLegend() {
  roleLegend?.classList.add("is-open");
  roleLegend?.setAttribute("aria-hidden","false");
  legendToggle?.classList.add("is-hidden");
  legendToggle?.setAttribute("aria-expanded","true");
  document.body.classList.add("is-legend-open");
}

function closeLegend() {
  roleLegend?.classList.remove("is-open");
  roleLegend?.setAttribute("aria-hidden","true");
  legendToggle?.classList.remove("is-hidden");
  legendToggle?.setAttribute("aria-expanded","false");
  document.body.classList.remove("is-legend-open");
}

legendToggle?.addEventListener("click",openLegend);
legendClose?.addEventListener("click",closeLegend);

function getSeasonGroup(name,savedId="") {
  const key = normalizeText(name);
  if (seasonGroups.has(key)) return seasonGroups.get(key);
  const index = seasonGroups.size;
  const group = createSeasonGroup(scene,name,index);
  group.userData.seasonId = savedId || name;
  group.userData.seasonName = name;
  group.userData.seasonIndex = index;
  seasonGroups.set(key,group);
  return group;
}

function nextMemberPosition(group) {
  const count = group.children.filter(child=>child.isSprite).length;

  // Sinh vị trí giả ngẫu nhiên ổn định và tránh đặt avatar quá gần nhau.
  let seed = (count + 1) * 374761393;
  const random = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let value = seed;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };

  const existing = group.children.filter(child=>child.isSprite);
  const minDistance = 2.475;
  const minDistanceSq = minDistance * minDistance;
  const sphereRadius = 7.2;

  for (let attempt = 0; attempt < 1800; attempt++) {
    const angle = random() * Math.PI * 2;
    const vertical = random() * 2 - 1;
    const horizontal = Math.sqrt(1 - vertical * vertical);
    const radius = sphereRadius * Math.pow(random(), 0.42);

    const candidate = new THREE.Vector3(
      Math.cos(angle) * horizontal * radius,
      vertical * radius,
      Math.sin(angle) * horizontal * radius
    );

    const overlaps = existing.some(avatar =>
      avatar.position.distanceToSquared(candidate) < minDistanceSq
    );

    if (!overlaps) return candidate;
  }

  // Trường hợp cụm có rất nhiều thành viên, nới nhẹ khoảng cách để vẫn thêm được.
  for (let attempt = 0; attempt < 1800; attempt++) {
    const angle = random() * Math.PI * 2;
    const vertical = random() * 2 - 1;
    const horizontal = Math.sqrt(1 - vertical * vertical);
    const radius = 7.8 * Math.cbrt(random());
    const candidate = new THREE.Vector3(
      Math.cos(angle) * horizontal * radius,
      vertical * radius,
      Math.sin(angle) * horizontal * radius
    );
    if (existing.every(avatar => avatar.position.distanceToSquared(candidate) >= 2.1 * 2.1)) {
      return candidate;
    }
  }

  return new THREE.Vector3(5.2, 0, 0);
}

function focusCameraOnAvatar(avatar) {
  const target = avatar.getWorldPosition(new THREE.Vector3());
  const direction = camera.position.clone().sub(controls.target);
  if (direction.lengthSq()<0.0001) direction.set(0,0,1);
  direction.normalize();
  controls.target.copy(target);
  camera.position.copy(target.clone().add(direction.multiplyScalar(7.5)));
  camera.lookAt(target);
  controls.update();
}

function describeRelation(relation,selectedAvatar) {
  const {avatarA,avatarB,relationType,customLabel} = relation;
  const nameA = avatarA.userData.memberName || "Chưa có tên";
  const nameB = avatarB.userData.memberName || "Chưa có tên";
  const source = selectedAvatar===avatarA;
  const other = source ? nameB : nameA;

  if (relationType.id==="divorced") {
    return source
      ? `${nameA} đã ly hôn với ${nameB}`
      : `${nameB} đã ly hôn với ${nameA}`;
  }
  if (relationType.id==="microwave") {
    return source
      ? `${nameA} và ${nameB} đã lò vi sóng`
      : `${nameB} và ${nameA} đã lò vi sóng`;
  }
  if (relationType.id==="baby") {
    return source
      ? `${nameA} là Hồng hài nhi của ${nameB}`
      : `${nameB} là Ngưu Ma Vương của ${nameA}`;
  }
  if (!relationType.directed) return `${relationType.label} với ${other}`;

  switch (relationType.id) {
    case "father":
    case "mother":
      return source ? `${relationType.label} của ${nameB}` : `Con của ${nameA}`;
    case "adoptive-father":
      return source ? `Cha nuôi của ${nameB}` : `Con nuôi của ${nameA}`;
    case "aunt":
    case "teacher":
      return source ? `${relationType.label} của ${nameB}` : `Cháu của ${nameA}`;
    case "older-brother":
    case "older-sister":
      return source ? `${relationType.label} của ${nameB}` : `Em của ${nameA}`;
    case "adoptive-mother":
      return source ? `Mẹ nuôi của ${nameB}` : `Con nuôi của ${nameA}`;
    case "white-moonlight":
      return source
        ? `Bạch nguyệt quang của ${nameA} là ${nameB}`
        : `${nameB} là bạch nguyệt quang của ${nameA}`;
    case "crush":
      return source ? `${nameA} đang crush ${nameB}` : `${nameB} là crush của ${nameA}`;
    case "other":
      return `${customLabel || "Vai trò khác"} với ${other}`;
    default:
      return `${relationType.label} với ${other}`;
  }
}

function formatBirthDate(value) {
  const raw = String(value || "").trim();
  if (!raw) return "Chưa cập nhật";
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : raw;
}

function updateFamilyStats() {
  if (!familyStats) return;
  const namedCouples = relationPairs.filter(relation=>(relation.coupleName || "").trim()).length;
  familyStats.textContent = `${allAvatars.length} thành viên · ${relationPairs.length} quan hệ · ${namedCouples} couple đã đặt tên`;
}

function refreshGroupMembershipOnMembers() {
  for (const avatar of allAvatars) {
    avatar.userData.groupIds = [...namedGroups.values()]
      .filter(group=>group.memberIds.includes(avatar.userData.memberId))
      .map(group=>group.id);
  }
}

function getAvatarSeasonKey(avatar) {
  return String(avatar?.userData?.seasonId || avatar?.userData?.seasonName || avatar?.parent?.userData?.seasonId || avatar?.parent?.userData?.seasonName || "Chưa phân mùa");
}

function getGroupSeasonLayouts(group) {
  const bySeason = new Map();
  group.memberIds.map(id=>allAvatars.find(a=>a.userData.memberId===id)).filter(Boolean).forEach(avatar=>{
    const key=getAvatarSeasonKey(avatar);
    if(!bySeason.has(key))bySeason.set(key,[]);
    bySeason.get(key).push(avatar);
  });
  return [...bySeason.entries()].map(([seasonKey,members])=>{
    scene.updateMatrixWorld(true);
    const points=members.map(avatar=>avatar.getWorldPosition(new THREE.Vector3()));
    const center=points.reduce((sum,p)=>sum.add(p),new THREE.Vector3()).multiplyScalar(1/points.length);
    return {seasonKey,members,points,center};
  });
}

function removeGroupHitZone(groupId) {
  for(const [key,mesh] of [...groupMeshes]){
    if(key===groupId || mesh.userData.groupId===groupId){
      scene.remove(mesh);mesh.geometry?.dispose();mesh.material?.dispose();groupMeshes.delete(key);
    }
  }
  for(const [key,outline] of [...groupOutlines]){
    if(key===groupId || outline.userData.groupId===groupId){
      scene.remove(outline);outline.geometry?.dispose();outline.material?.dispose();groupOutlines.delete(key);
    }
  }
}

function convexHull2D(points) {
  const sorted=[...points].sort((a,b)=>a.x-b.x || a.y-b.y);
  if(sorted.length<=2)return sorted;
  const cross=(o,a,b)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
  const lower=[],upper=[];
  for(const point of sorted){while(lower.length>=2 && cross(lower[lower.length-2],lower[lower.length-1],point)<=0)lower.pop();lower.push(point);}
  for(let i=sorted.length-1;i>=0;i--){const point=sorted[i];while(upper.length>=2 && cross(upper[upper.length-2],upper[upper.length-1],point)<=0)upper.pop();upper.push(point);}
  lower.pop();upper.pop();return lower.concat(upper);
}

function updateGroupOutline(group, layout) {
  if(!layout)return;
  camera.updateMatrixWorld(true);
  const right=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0).normalize();
  const up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1).normalize();
  const viewDirection=new THREE.Vector3();camera.getWorldDirection(viewDirection);
  const projected=[];
  layout.members.forEach((avatar,index)=>{
    const center=layout.points[index],worldScale=avatar.getWorldScale(new THREE.Vector3());
    const radius=Math.max(worldScale.x,worldScale.y,0.9)*0.78+0.38;
    for(let i=0;i<24;i++){const angle=i*Math.PI*2/24;projected.push({x:center.clone().sub(layout.center).dot(right)+Math.cos(angle)*radius,y:center.clone().sub(layout.center).dot(up)+Math.sin(angle)*radius});}
  });
  let hull=convexHull2D(projected);
  if(hull.length<3){const center=projected[0]||{x:0,y:0};hull=Array.from({length:24},(_,i)=>{const angle=i*Math.PI*2/24;return{x:center.x+Math.cos(angle)*2,y:center.y+Math.sin(angle)*2};});}
  else{const center=hull.reduce((sum,p)=>({x:sum.x+p.x/hull.length,y:sum.y+p.y/hull.length}),{x:0,y:0});hull=hull.map(point=>{const dx=point.x-center.x,dy=point.y-center.y,length=Math.hypot(dx,dy)||1,scale=(length+0.42)/length;return{x:center.x+dx*scale,y:center.y+dy*scale};});}
  const curvePoints=hull.map(point=>layout.center.clone().addScaledVector(right,point.x).addScaledVector(up,point.y).addScaledVector(viewDirection,-0.08));
  const curve=new THREE.CatmullRomCurve3(curvePoints,true,"centripetal",0.35);
  const vertices=curve.getPoints(Math.max(64,hull.length*12));vertices.push(vertices[0].clone());
  const geometry=new THREE.BufferGeometry().setFromPoints(vertices);
  const key=`${group.id}::${layout.seasonKey}`;
  let outline=groupOutlines.get(key);
  const outlineOpacity = groupHighlightActive
    ? (highlightedGroupIds.has(group.id) ? 0.96 : 0.07)
    : 0.92;
  if(!outline){
    const material=new THREE.LineBasicMaterial({color:group.color||GROUP_OUTLINE_COLORS[0],transparent:true,opacity:outlineOpacity,depthTest:true,depthWrite:false});
    outline=new THREE.Line(geometry,material);outline.renderOrder=1;outline.userData.groupId=group.id;outline.userData.seasonKey=layout.seasonKey;scene.add(outline);groupOutlines.set(key,outline);
  }else{
    outline.geometry.dispose();
    outline.geometry=geometry;
    outline.material.color.set(group.color||GROUP_OUTLINE_COLORS[0]);
    outline.material.opacity=outlineOpacity;
    outline.material.transparent=true;
  }
}

function refreshGroupMembrane(group) {
  removeGroupHitZone(group.id);
  getGroupSeasonLayouts(group).forEach(layout=>updateGroupOutline(group,layout));
}

function updateAllGroupOutlines() {
  namedGroups.forEach(refreshGroupMembrane);
}

controls.addEventListener("change",updateAllGroupOutlines);
function refreshAllGroupMembranes() {
  namedGroups.forEach(refreshGroupMembrane);
}

function highlightMemberGroup(avatar) {
  const ids = [...namedGroups.values()].filter(group=>group.memberIds.includes(avatar?.userData?.memberId)).map(group=>group.id);
  highlightedGroupIds = new Set(ids);
  groupHighlightActive = true;
  updateGroupHighlight();
}

function focusMemberNetwork(avatar) {
  if (!avatar?.userData?.memberId) return;
  const memberId = avatar.userData.memberId;
  const relatedIds = new Set([memberId]);
  relationPairs.forEach(relation => {
    const idA = relation.avatarA?.userData?.memberId;
    const idB = relation.avatarB?.userData?.memberId;
    if (idA === memberId && idB) relatedIds.add(idB);
    if (idB === memberId && idA) relatedIds.add(idA);
  });

  allAvatars.forEach(item => {
    if (!item.material) return;
    item.material.transparent = true;
    const itemId = item.userData.memberId;
    item.material.opacity = itemId === memberId ? 1 : relatedIds.has(itemId) ? 0.78 : 0.14;
  });

  relationPairs.forEach(relation => {
    const line = relation._renderedLine;
    if (!line) return;
    const related = relation.avatarA === avatar || relation.avatarB === avatar;
    line.traverse(object => {
      if (!object.material || object.name === "relation-hit-area") return;
      const originalColor = object.userData.originalColor ?? line.userData.originalColor;
      const originalOpacity = object.userData.originalOpacity ?? line.userData.originalOpacity ?? 0.9;
      if (originalColor !== undefined) object.material.color.setHex(related ? originalColor : 0x8494aa);
      object.material.transparent = true;
      object.material.opacity = related ? originalOpacity : 0.07;
    });
  });

  const relatedGroupIds = [...namedGroups.values()]
    .filter(group => group.memberIds.includes(memberId))
    .map(group => group.id);
  highlightedGroupIds = new Set(relatedGroupIds);
  groupHighlightActive = true;
  groupOutlines.forEach((outline, id) => {
    if (!outline?.material) return;
    outline.material.transparent = true;
    outline.material.opacity = highlightedGroupIds.has(outline.userData.groupId) ? 0.96 : 0.07;
  });
}
function updateGroupHighlight() {
  groupHighlightActive = true;
  groupOutlines.forEach((outline,id)=>{
    // Set rỗng nghĩa là không có nhóm nào được chọn: tất cả đường bao tắt màu.
    const active = highlightedGroupIds.has(outline.userData.groupId);
    outline.material.opacity = active ? 0.96 : 0.08;
    outline.material.transparent = true;
  });
}

function focusGroupRelations(group) {
  const memberIds = new Set(group?.memberIds || []);

  // Đồng bộ lại avatar: chỉ thành viên thuộc nhóm được làm nổi bật.
  allAvatars.forEach(avatar => {
    if (!avatar.material) return;
    const belongs = memberIds.has(avatar.userData.memberId);
    avatar.material.transparent = true;
    avatar.material.opacity = belongs ? 1 : 0.14;
  });

  // Chỉ giữ sáng các quan hệ có cả hai đầu mút đều thuộc nhóm.
  relationPairs.forEach(relation => {
    const line = relation._renderedLine;
    if (!line) return;
    const idA = relation.avatarA?.userData?.memberId;
    const idB = relation.avatarB?.userData?.memberId;
    const belongs = memberIds.has(idA) && memberIds.has(idB);
    line.traverse(object => {
      if (!object.material || object.name === "relation-hit-area") return;
      const originalColor = object.userData.originalColor ?? line.userData.originalColor;
      const originalOpacity = object.userData.originalOpacity ?? line.userData.originalOpacity ?? 0.9;
      if (originalColor !== undefined) object.material.color.setHex(belongs ? originalColor : 0x8494aa);
      object.material.opacity = belongs ? originalOpacity : Math.min(0.07, originalOpacity);
      object.material.transparent = true;
    });
  });
}

function getGroupAt(clientX,clientY) {
  const rect=renderer.domElement.getBoundingClientRect();
  if(!rect.width || !rect.height)return null;
  camera.updateMatrixWorld(true);
  scene.updateMatrixWorld(true);
  const px=clientX-rect.left, py=clientY-rect.top;
  const candidates=[];

  // Không dùng quả cầu hit-zone 3D để chọn nhóm: nó quá lớn nên có thể
  // bắt cả những cú chạm ở ngoài vùng nhóm. Thay vào đó kiểm tra đúng
  // đa giác đường viền đang nhìn thấy trên màn hình.
  groupOutlines.forEach((outline,id)=>{
    if(!outline.visible || !outline.geometry?.attributes?.position)return;
    const positions=outline.geometry.attributes.position;
    const polygon=[];
    for(let i=0;i<positions.count;i++){
      const point=new THREE.Vector3().fromBufferAttribute(positions,i);
      point.applyMatrix4(outline.matrixWorld).project(camera);
      if(point.z < -1 || point.z > 1)continue;
      polygon.push({x:(point.x+1)*0.5*rect.width,y:(1-point.y)*0.5*rect.height});
    }
    if(polygon.length<3)return;

    let inside=false;
    let minEdgeDistance=Infinity;
    for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
      const a=polygon[j],b=polygon[i];
      if(((a.y>py)!==(b.y>py)) && px<(b.x-a.x)*(py-a.y)/(b.y-a.y)+a.x)inside=!inside;
      const dx=b.x-a.x,dy=b.y-a.y;
      const length2=dx*dx+dy*dy || 1;
      const t=Math.max(0,Math.min(1,((px-a.x)*dx+(py-a.y)*dy)/length2));
      minEdgeDistance=Math.min(minEdgeDistance,Math.hypot(px-(a.x+t*dx),py-(a.y+t*dy)));
    }
    // Cho phép chạm sát đường viền tối đa 10px, nhưng không bắt vùng
    // không gian rộng xung quanh nhóm.
    if(inside || minEdgeDistance<=10){
      const area=Math.abs(polygon.reduce((sum,p,i)=>{
        const q=polygon[(i+1)%polygon.length];return sum+p.x*q.y-q.x*p.y;
      },0))*0.5;
      candidates.push({group:namedGroups.get(outline.userData.groupId),area,minEdgeDistance});
    }
  });
  if(!candidates.length)return null;
  // Khi hai vùng nhóm chồng nhau, ưu tiên vùng nhỏ hơn/đường viền gần hơn.
  candidates.sort((a,b)=>a.area-b.area || a.minEdgeDistance-b.minEdgeDistance);
  return candidates[0].group || null;
}

function openGroupInfo(group) {
  if(!group)return;
  $("group-info-overlay")?.remove();
  const members=group.memberIds
    .map(id=>allAvatars.find(avatar=>avatar.userData.memberId===id))
    .filter(Boolean);

  const layer=document.createElement("div");
  layer.id="group-info-overlay";
  Object.assign(layer.style,{
    position:"fixed",inset:"0",zIndex:"7000",display:"flex",
    alignItems:"center",justifyContent:"center",padding:"18px",
    background:"rgba(8,13,23,.72)",backdropFilter:"blur(5px)"
  });
  const panel=document.createElement("section");
  Object.assign(panel.style,{
    width:"min(420px,100%)",maxHeight:"min(78vh,680px)",
    display:"flex",flexDirection:"column",overflow:"hidden",
    background:"#202a3a",color:"#f3f6fc",border:"1px solid #65748b",
    borderRadius:"16px",boxShadow:"0 18px 55px rgba(0,0,0,.45)"
  });
  const header=document.createElement("header");
  Object.assign(header.style,{
    display:"flex",alignItems:"center",justifyContent:"space-between",
    gap:"12px",padding:"17px 18px",borderBottom:"1px solid #465267"
  });
  const title=document.createElement("h2");
  title.textContent=group.name||"Nhóm chưa đặt tên";
  Object.assign(title.style,{margin:"0",fontSize:"19px",fontWeight:"700",overflowWrap:"anywhere"});
  const close=document.createElement("button");
  close.type="button";close.textContent="×";close.setAttribute("aria-label","Đóng thông tin nhóm");
  Object.assign(close.style,{
    flex:"0 0 34px",width:"34px",height:"34px",border:"1px solid #68758a",
    borderRadius:"9px",background:"transparent",color:"#fff",fontSize:"24px",cursor:"pointer"
  });
  header.append(title,close);

  const content=document.createElement("div");
  Object.assign(content.style,{padding:"16px 18px 20px",overflowY:"auto"});
  const heading=document.createElement("h3");
  heading.textContent=`Thành viên (${members.length})`;
  Object.assign(heading.style,{margin:"0 0 12px",fontSize:"15px",color:"#c7d5e8"});
  const list=document.createElement("ol");
  Object.assign(list.style,{margin:"0",paddingLeft:"25px",display:"grid",gap:"9px"});
  if(!members.length){
    const empty=document.createElement("p");empty.textContent="Nhóm chưa có thành viên.";
    Object.assign(empty.style,{margin:"0",color:"#aeb9ca"});content.append(heading,empty);
  }else{
    members.forEach(avatar=>{
      const data=avatar.userData;
      const item=document.createElement("li");
      const name=document.createElement("div");
      name.textContent=data.memberName||data.realName||data.stageName||"Chưa có tên";
      Object.assign(name.style,{fontWeight:"600",overflowWrap:"anywhere"});
      item.appendChild(name);
      const stage=data.stageName&&data.stageName!==name.textContent?data.stageName:"";
      if(stage){
        const sub=document.createElement("small");sub.textContent=stage;
        Object.assign(sub.style,{display:"block",marginTop:"2px",color:"#aeb9ca",overflowWrap:"anywhere"});
        item.appendChild(sub);
      }
      list.appendChild(item);
    });
    content.append(heading,list);
  }
  panel.append(header,content);layer.appendChild(panel);document.body.appendChild(layer);
  const closePanel=()=>layer.remove();
  close.addEventListener("click",closePanel);
  layer.addEventListener("click",event=>{if(event.target===layer)closePanel();});
  const onKey=event=>{if(event.key==="Escape"){closePanel();document.removeEventListener("keydown",onKey);}};
  document.addEventListener("keydown",onKey);
}

function arrangeGroupMembers(group) {
  // Nhóm chỉ tạo đường bao quanh các thành viên; tuyệt đối không thay đổi
  // vị trí avatar. Một thành viên có thể thuộc nhiều nhóm mà không bị kéo
  // dồn về tâm của từng nhóm.
  if (!group) return;
  scene.updateMatrixWorld(true);
  relationPairs.forEach(relation => {
    if (relation._renderedLine) updateRelationGeometry(relation._renderedLine);
  });
  refreshGroupMembrane(group);
}
function markGroupChanged(message) {
  editHasChanges = true;
  if (editStatus) editStatus.textContent = "Đã có thay đổi trong bản xem trước.";
  if (message) setInstruction(message);
}

function showGroupDialog(existing=null) {
  const editing = Boolean(existing);
  const layer = document.createElement("div");
  Object.assign(layer.style,{position:"fixed",inset:"0",zIndex:"7100",display:"flex",alignItems:"center",justifyContent:"center",padding:"14px",background:"rgba(0,0,0,.76)"});
  const panel = document.createElement("div");
  Object.assign(panel.style,{width:"100%",maxWidth:"440px",maxHeight:"88vh",overflowY:"auto",padding:"18px",border:"1px solid #53627a",borderRadius:"15px",background:"#29364a",color:"#f4f2ed",boxSizing:"border-box"});
  const heading = document.createElement("h3"); heading.textContent = editing ? "Sửa nhóm" : "Thêm nhóm"; heading.style.marginTop="0";
  const nameLabel = document.createElement("label"); nameLabel.textContent="Tên nhóm"; nameLabel.style.cssText="display:block;margin:10px 0 6px;font-size:13px;";
  const nameInput = document.createElement("input"); nameInput.value=existing?.name || ""; nameInput.placeholder="Nhập tên nhóm"; nameInput.required=true;
  nameInput.style.cssText="width:100%;box-sizing:border-box;padding:10px;border:1px solid #53627a;border-radius:8px;background:#202a3a;color:#fff;";
  const colorLabel=document.createElement("p"); colorLabel.textContent="Màu đường bao"; colorLabel.style.cssText="margin:13px 0 7px;font-size:13px;";
  const colorChoices=document.createElement("div"); colorChoices.style.cssText="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px;";
  let selectedColor=GROUP_OUTLINE_COLORS.includes(existing?.color) ? existing.color : GROUP_OUTLINE_COLORS[0];
  const colorButtons=[];
  GROUP_OUTLINE_COLORS.forEach(color=>{
    const chip=document.createElement("button"); chip.type="button"; chip.title=color;
    chip.setAttribute("aria-label",`Chọn màu ${color}`);
    chip.style.cssText=`width:34px;height:34px;border-radius:50%;border:3px solid ${selectedColor===color?"#fff":"#53627a"};background:${color};padding:0;`;
    chip.onclick=()=>{selectedColor=color;colorButtons.forEach(item=>item.style.borderColor=item.dataset.color===color?"#fff":"#53627a");};
    chip.dataset.color=color; colorButtons.push(chip); colorChoices.appendChild(chip);
  });
  const memberLabel=document.createElement("p"); memberLabel.textContent="Thành viên trong nhóm"; memberLabel.style.cssText="margin:12px 0 6px;font-size:13px;";
  const memberSearch=document.createElement("input");memberSearch.type="search";memberSearch.placeholder="Nhập tên thành viên để tìm...";memberSearch.style.cssText="width:100%;box-sizing:border-box;padding:10px;border:1px solid #53627a;border-radius:8px;background:#202a3a;color:#fff;";
  const selectedWrap=document.createElement("div");selectedWrap.style.cssText="display:flex;flex-wrap:wrap;gap:6px;margin:8px 0;";
  const suggestionList=document.createElement("div");suggestionList.style.cssText="max-height:24vh;overflow:auto;border:1px solid #53627a;border-radius:9px;padding:6px;";
  const selectedIds=new Set(existing?.memberIds||[]);
  const renderSelected=()=>{selectedWrap.replaceChildren();selectedIds.forEach(id=>{const a=allAvatars.find(x=>x.userData.memberId===id);if(!a)return;const chip=document.createElement("button");chip.type="button";chip.textContent=(a.userData.memberName||a.userData.stageName||"Chưa có tên")+" ×";chip.style.cssText="padding:6px 9px;border:1px solid #8290a5;border-radius:16px;background:#3d4c62;color:#fff;font-size:12px;";chip.onclick=()=>{selectedIds.delete(id);renderSelected();renderSuggestions();};selectedWrap.appendChild(chip);});};
  const renderSuggestions=()=>{suggestionList.replaceChildren();const q=normalizeText(memberSearch.value);const matches=allAvatars.filter(a=>!selectedIds.has(a.userData.memberId)&&(!q||normalizeText([a.userData.memberName,a.userData.realName,a.userData.stageName].join(" ")).includes(q))).slice(0,30);if(!matches.length){const empty=document.createElement("p");empty.textContent="Không có thành viên phù hợp.";empty.style.cssText="margin:6px;color:#aebbd0;font-size:12px;";suggestionList.appendChild(empty);return;}matches.forEach(a=>{const option=document.createElement("button");option.type="button";option.style.cssText="display:block;width:100%;padding:8px;text-align:left;border:0;border-radius:6px;background:transparent;color:#fff;font-size:13px;";option.textContent=`${a.userData.memberName||"Chưa có tên"}${a.userData.stageName?` · ${a.userData.stageName}`:""}`;option.onclick=()=>{selectedIds.add(a.userData.memberId);memberSearch.value="";renderSelected();renderSuggestions();};suggestionList.appendChild(option);});};
  memberSearch.addEventListener("input",renderSuggestions);renderSelected();renderSuggestions();
  const actions=document.createElement("div"); actions.style.cssText="display:flex;gap:8px;margin-top:15px;";
  const cancel=document.createElement("button"); cancel.type="button"; cancel.textContent="Huỷ";
  const save=document.createElement("button"); save.type="button"; save.textContent=editing?"Lưu thay đổi":"Tạo nhóm";
  [cancel,save].forEach(b=>b.style.cssText="flex:1;padding:10px;border:0;border-radius:8px;background:#46546a;color:#fff;");
  save.style.background="#c4b3dc"; save.style.color="#25283a";
  cancel.onclick=()=>layer.remove();
  save.onclick=async()=>{
    const name=nameInput.value.trim(); const ids=[...selectedIds];
    if(!name){await showNotice("Thiếu tên nhóm","Hãy nhập tên nhóm trước khi lưu.");return;}
    const duplicate=[...namedGroups.values()].some(group=>group.id!==existing?.id&&normalizeText(group.name)===normalizeText(name));
    if(duplicate){await showNotice("Tên nhóm đã tồn tại","Vui lòng chọn một tên nhóm khác.");return;}
    if(!ids.length){await showNotice("Chưa có thành viên","Hãy chọn ít nhất một thành viên cho nhóm.");return;}
    const record=existing || {id:makeId("group"),name:"",memberIds:[]};
    const previousMemberIds=existing ? [...existing.memberIds] : [];
    record.name=name; record.memberIds=ids; record.color=selectedColor;
    namedGroups.set(record.id,record);
    refreshGroupMembershipOnMembers();
    arrangeGroupMembers(record,previousMemberIds);
    markGroupChanged(editing?`Đã cập nhật nhóm ${name}.`:`Đã tạo nhóm ${name}.`);
    info.textContent=name;
    layer.remove();
    if(editing) showAdminToast("Đã cập nhật bản xem trước nhóm.");
  };
  actions.append(cancel,save); panel.append(heading,nameLabel,nameInput,colorLabel,colorChoices,memberLabel,memberSearch,selectedWrap,suggestionList,actions); layer.appendChild(panel); document.body.appendChild(layer);
  layer.addEventListener("click",event=>{if(event.target===layer)layer.remove();});
}

function openMemberDetail(avatar) {
  if (!avatar) return;
  const data = avatar.userData;
  detailName.textContent = data.memberName || "Chưa có tên";
  detailRealName.textContent = data.realName || "Chưa cập nhật";
  detailStageName.textContent = data.stageName || "Chưa cập nhật";
  detailBirthDate.textContent = formatBirthDate(data.birthDate);
  detailIntroduction.textContent = data.introduction || "Chưa có phần giới thiệu.";
  let groupSection = $("detail-groups");
  if (!groupSection) {
    groupSection = document.createElement("section");
    groupSection.id = "detail-groups";
    groupSection.className = "detail-section";
    const heading = document.createElement("h3");
    heading.textContent = "Thành viên của";
    const list = document.createElement("ul");
    list.id = "detail-group-list";
    groupSection.append(heading,list);
    detailPanel.querySelector(".detail-content")?.appendChild(groupSection);
  }
  const groupList = $("detail-group-list");
  groupList?.replaceChildren();
  const memberships = [...namedGroups.values()].filter(group=>group.memberIds.includes(data.memberId));
  if (groupList) {
    if (!memberships.length) {
      const item = document.createElement("li");
      item.textContent = "Chưa thuộc nhóm nào.";
      groupList.appendChild(item);
    } else memberships.forEach(group=>{
      const item = document.createElement("li");
      item.textContent = group.name;
      groupList.appendChild(item);
    });
  }

  const direct = relationPairs.filter(r=>r.avatarA===avatar || r.avatarB===avatar);
  detailRelations.replaceChildren();

  if (!direct.length) {
    const li = document.createElement("li");
    li.textContent = "Chưa có quan hệ trực tiếp.";
    detailRelations.appendChild(li);
  } else {
    direct.forEach(relation=>{
      const li = document.createElement("li");
      li.textContent = describeRelation(relation,avatar);
      detailRelations.appendChild(li);
    });
  }

  detailPanel.classList.add("is-open");
  document.body.classList.add("member-detail-open");
  detailPanel.setAttribute("aria-hidden","false");
}

function closeMemberDetail() {
  detailPanel?.classList.remove("is-open");
  document.body.classList.remove("member-detail-open");
  detailPanel?.setAttribute("aria-hidden","true");
}

detailClose?.addEventListener("click",closeMemberDetail);

function searchMembers(keyword) {
  if (!searchResults) return;
  const queryText = normalizeText(keyword);
  searchResults.replaceChildren();

  if (!queryText) {
    searchResults.classList.remove("is-visible");
    return;
  }

  const matches = allAvatars.filter(avatar=>{
    const d = avatar.userData;
    return normalizeText(d.realName).includes(queryText) ||
      normalizeText(d.stageName).includes(queryText) ||
      normalizeText(d.memberName).includes(queryText);
  });

  searchResults.classList.add("is-visible");

  if (!matches.length) {
    const empty = document.createElement("div");
    empty.className = "search-empty";
    empty.textContent = "Không tìm thấy thành viên phù hợp.";
    searchResults.appendChild(empty);
    return;
  }

  matches.forEach(avatar=>{
    const d = avatar.userData;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "search-result";
    const name = document.createElement("span");
    name.textContent = d.realName || d.memberName;
    const stage = document.createElement("small");
    stage.textContent = `Nghệ danh: ${d.stageName || "Chưa cập nhật"}`;
    button.append(name,stage);
    button.addEventListener("click",()=>{
      openMemberDetail(avatar);
      focusRelations(avatar);
      highlightMemberGroup(avatar);
      focusCameraOnAvatar(avatar);
      searchInput.value = d.realName || d.stageName || d.memberName;
      searchResults.classList.remove("is-visible");
      info.textContent = d.memberName;
    });
    searchResults.appendChild(button);
  });
}

searchInput?.addEventListener("input",()=>searchMembers(searchInput.value));
searchInput?.addEventListener("keydown",event=>{
  if (event.key==="Escape") {
    searchResults.classList.remove("is-visible");
    searchInput.blur();
  }
});

document.addEventListener("pointerdown",event=>{
  const wrap = document.querySelector(".search-wrap");
  if (wrap && !wrap.contains(event.target)) {
    searchResults?.classList.remove("is-visible");
  }
});

function cloneData(data) {
  return JSON.parse(JSON.stringify(data || {}));
}

function getMemberData(avatar) {
  const d = avatar.userData;
  return {
    realName:d.realName || "",
    stageName:d.stageName || "",
    birthDate:d.birthDate || "",
    introduction:d.introduction || "",
    seasonName:d.seasonName || "",
    seasonId:d.seasonId || d.seasonName || "",
    imageData:d.imageData || ""
  };
}

function getRelationData(relation) {
  return {
    memberA:relation.avatarA.userData.memberId,
    memberB:relation.avatarB.userData.memberId,
    relationType:relation.relationType.id,
    customLabel:relation.customLabel || "",
    coupleName:relation.coupleName || "",
    directed:relation.relationType.directed,
    color:relation.relationType.id==="other"
      ? 0xFFFFFF
      : (relation.color ?? relation.relationType.color)
  };
}

function compressMemberImage(file) {
  return new Promise((resolve,reject)=>{
    if (!file) return resolve("");
    if (!file.type.startsWith("image/")) {
      return reject(new Error("Tệp tải lên không phải ảnh."));
    }
    const reader = new FileReader();
    reader.onerror = ()=>reject(new Error("Không đọc được ảnh."));
    reader.onload = ()=>{
      const image = new Image();
      image.onerror = ()=>reject(new Error("Ảnh không hợp lệ."));
      image.onload = ()=>{
        const canvas = document.createElement("canvas");
        const maxSize = 768;
        const scale = Math.min(1,maxSize/Math.max(image.width,image.height));
        canvas.width = Math.max(1,Math.round(image.width*scale));
        canvas.height = Math.max(1,Math.round(image.height*scale));
        canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);
        let quality = 0.78;
        let result = canvas.toDataURL("image/jpeg",quality);
        while (result.length>180000 && quality>0.3) {
          quality -= 0.08;
          result = canvas.toDataURL("image/jpeg",quality);
        }
        if (result.length>220000) {
          return reject(new Error("Ảnh quá lớn sau khi nén. Hãy chọn ảnh khác."));
        }
        resolve(result);
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function loadDatabase() {
  const [seasonsSnapshot,membersSnapshot,relationsSnapshot,groupsSnapshot] = await Promise.all([
    getDocs(collection(db,"seasons")),
    getDocs(collection(db,"members")),
    getDocs(collection(db,"relations")),
    getDocs(collection(db,"groups")).catch(error=>{
      console.warn("Chưa thể đọc bộ sưu tập nhóm. Kiểm tra quyền Firestore cho groups:",error);
      return {docs:[],unavailable:true};
    })
  ]);
  groupsDataAvailable=!groupsSnapshot.unavailable;

  clearRelations(scene);
  allAvatars.forEach(avatar=>{
    avatar.parent?.remove(avatar);
    avatar.material?.map?.dispose();
    avatar.material?.dispose();
  });

  allAvatars.length = 0;
  relationPairs.length = 0;
  [...namedGroups.keys()].forEach(removeGroupHitZone);
  namedGroups.clear();
  groupMeshes.forEach(mesh=>{ scene.remove(mesh); mesh.geometry?.dispose(); mesh.material?.dispose(); });
  groupMeshes.clear();
  seasonGroups.clear();
  baselineMembers.clear();
  baselineRelations.clear();
  baselineSeasons.clear();
  baselineNamedGroups.clear();

  const seasons = seasonsSnapshot.docs.map(d=>({id:d.id,...d.data()}));
  seasons.sort((a,b)=>(a.order||0)-(b.order||0));
  const seasonMap = new Map();

  seasons.forEach((season,index)=>{
    const group = getSeasonGroup(season.name,season.id);
    group.userData.seasonIndex = season.index ?? index;
    group.userData.seasonName = season.name;
    group.userData.seasonId = season.id;
    seasonMap.set(season.id,group);
    baselineSeasons.set(season.id,cloneData({
      name:season.name,
      index:season.index ?? index,
      order:season.order ?? index
    }));
  });

  const memberMap = new Map();

  membersSnapshot.forEach(snapshot=>{
    const data = snapshot.data();
    baselineMembers.set(snapshot.id,cloneData(data));
    const group = seasonMap.get(data.seasonId) ||
      getSeasonGroup(data.seasonName || "Chưa phân mùa",data.seasonId || "");

    const avatar = createMemberAvatar(group,{
      ...data,
      memberId:snapshot.id,
      imageUrl:data.imageData || data.imageUrl || "",
      seasonIndex:group.userData.seasonIndex
    },nextMemberPosition(group));

    avatar.userData.memberId = snapshot.id;
    avatar.userData.groupIds = Array.isArray(data.groupIds) ? [...data.groupIds] : [];
    avatar.userData.seasonId = data.seasonId || data.seasonName || "";
    allAvatars.push(avatar);
    memberMap.set(snapshot.id,avatar);
  });

  relationsSnapshot.forEach(snapshot=>{
    const data = snapshot.data();
    baselineRelations.set(snapshot.id,cloneData(data));
    const avatarA = memberMap.get(data.memberA);
    const avatarB = memberMap.get(data.memberB);
    if (!avatarA || !avatarB) return;

    const type = relationTypes.find(item=>item.id===data.relationType) || relationTypes.find(item=>item.id==="other");
    const color = type.id==="other" ? 0xFFFFFF : (data.color ?? type.color);
    const relation = {
      relationId:snapshot.id,avatarA,avatarB,
      relationType:type,customLabel:data.customLabel || "",
      coupleName:data.coupleName || "",color
    };

    relation._renderedLine=addRelation(scene,avatarA,avatarB,color,{
      directed:data.directed ?? type.directed,
      label:relation.customLabel,
      relationType:type.id,
      relationId:snapshot.id,
      coupleName:relation.coupleName
    });
    relationPairs.push(relation);
  });

  groupsSnapshot.docs.forEach(snapshot=>{
    const data = snapshot.data();
    // Chỉ tải nhóm đã được duyệt vào sơ đồ. Nhóm pending/voting không phải dữ liệu gia phả chính thức.
    if (data.status && data.status !== "approved") return;
    if (data.approved === false) return;
    const record = {
      id:snapshot.id,
      name:String(data.name || "Nhóm chưa đặt tên"),
      memberIds:Array.isArray(data.memberIds) ? [...data.memberIds] : [],
      color:GROUP_OUTLINE_COLORS.includes(data.color) ? data.color : GROUP_OUTLINE_COLORS[0]
    };
    namedGroups.set(record.id,record);
    baselineNamedGroups.set(record.id,cloneData({name:record.name,memberIds:record.memberIds,color:record.color}));
  });
  if(groupsDataAvailable){
    refreshGroupMembershipOnMembers();
    for(const avatar of allAvatars){
      const baseline=baselineMembers.get(avatar.userData.memberId);
      if(baseline) baseline.groupIds=[...avatar.userData.groupIds];
    }
    namedGroups.forEach(group=>arrangeGroupMembers(group));
  }
  refreshAllGroupMembranes();

  info.textContent = allAvatars.length
    ? `Đã tải ${allAvatars.length} thành viên.`
    : "Chưa có dữ liệu thành viên.";
  updateFamilyStats();
}
function showConfirmDialog(titleText,messageText,confirmText="Xác nhận") {
  return new Promise(resolve=>{
    const layer = document.createElement("div");
    Object.assign(layer.style,{
      position:"fixed",inset:"0",zIndex:"8000",display:"flex",
      alignItems:"center",justifyContent:"center",padding:"20px",
      background:"rgba(0,0,0,.72)"
    });

    const panel = document.createElement("div");
    Object.assign(panel.style,{
      width:"100%",maxWidth:"390px",padding:"22px",
      border:"1px solid #53627a",borderRadius:"15px",
      background:"#29364a",color:"#f4f2ed",boxSizing:"border-box"
    });

    const title = document.createElement("h3");
    title.textContent = titleText;
    title.style.marginTop = "0";

    const message = document.createElement("p");
    message.textContent = messageText;
    message.style.cssText = "font-size:14px;line-height:1.5;color:#dce6ee;";

    const actions = document.createElement("div");
    Object.assign(actions.style,{
      display:"flex",justifyContent:"flex-end",gap:"9px",marginTop:"20px"
    });

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Huỷ";

    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.textContent = confirmText;

    [cancel,confirm].forEach(button=>Object.assign(button.style,{
      padding:"10px 15px",border:"0",borderRadius:"8px",
      fontSize:"13px",cursor:"pointer"
    }));

    cancel.style.background = "#46546a";
    cancel.style.color = "#fff";
    confirm.style.background = "#c4b3dc";
    confirm.style.color = "#25283a";

    let closed = false;
    function close(value) {
      if (closed) return;
      closed = true;
      layer.remove();
      resolve(value);
    }

    cancel.onclick = event=>{
      event.stopPropagation();
      close(false);
    };
    confirm.onclick = event=>{
      event.stopPropagation();
      close(true);
    };
    layer.onclick = event=>event.stopPropagation();
    panel.onclick = event=>event.stopPropagation();

    actions.append(cancel,confirm);
    panel.append(title,message,actions);
    layer.appendChild(panel);
    document.body.appendChild(layer);
  });
}

function showCoupleNameDialog(relation) {
  return new Promise(resolve=>{
    const layer = document.createElement("div");
    Object.assign(layer.style,{
      position:"fixed",inset:"0",zIndex:"8000",display:"flex",
      alignItems:"center",justifyContent:"center",padding:"20px",
      background:"rgba(0,0,0,.72)"
    });
    const panel = document.createElement("div");
    Object.assign(panel.style,{
      width:"100%",maxWidth:"390px",padding:"22px",
      border:"1px solid #53627a",borderRadius:"15px",
      background:"#29364a",color:"#f4f2ed",boxSizing:"border-box"
    });
    const title = document.createElement("h3");
    title.textContent = relation.coupleName ? "Đổi tên couple" : "Đặt tên couple";
    title.style.marginTop = "0";
    const description = document.createElement("p");
    description.textContent = `${relation.avatarA.userData.memberName || "A"} × ${relation.avatarB.userData.memberName || "B"}`;
    description.style.cssText = "font-size:14px;color:#dce6ee;margin-bottom:12px;";
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = 80;
    input.placeholder = "Nhập tên couple";
    input.value = relation.coupleName || "";
    input.autocomplete = "off";
    Object.assign(input.style,{
      width:"100%",boxSizing:"border-box",padding:"11px",
      border:"1px solid #53627a",borderRadius:"8px",
      background:"#202a3a",color:"#f4f2ed",fontSize:"14px"
    });
    const hint = document.createElement("p");
    hint.textContent = "Tên couple chỉ hiện ở thanh dưới khi chạm vào đường quan hệ.";
    hint.style.cssText = "font-size:12px;line-height:1.45;color:#aebbd0;margin:9px 0 0;";
    const actions = document.createElement("div");
    Object.assign(actions.style,{display:"flex",justifyContent:"flex-end",gap:"9px",marginTop:"20px"});
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Huỷ";
    const save = document.createElement("button");
    save.type = "button";
    save.textContent = "Lưu tên";
    [cancel,save].forEach(button=>Object.assign(button.style,{
      padding:"10px 15px",border:"0",borderRadius:"8px",fontSize:"13px",cursor:"pointer"
    }));
    cancel.style.background = "#46546a";
    cancel.style.color = "#fff";
    save.style.background = "#c4b3dc";
    save.style.color = "#25283a";
    let closed = false;
    function close(value) {
      if (closed) return;
      closed = true;
      layer.remove();
      resolve(value);
    }
    cancel.onclick = ()=>close(null);
    save.onclick = ()=>close(input.value.trim());
    input.addEventListener("keydown",event=>{
      if (event.key === "Enter") { event.preventDefault(); close(input.value.trim()); }
      if (event.key === "Escape") close(null);
    });
    layer.addEventListener("click",event=>{ if (event.target===layer) close(null); });
    panel.append(title,description,input,hint,actions);
    actions.append(cancel,save);
    layer.appendChild(panel);
    document.body.appendChild(layer);
    input.focus();
  });
}

function showNotice(title,message,buttonText="Đóng") {
  return showConfirmDialog(title,message,buttonText);
}

function showCancelDialog() {
  return showConfirmDialog(
    "Xác nhận huỷ chỉnh sửa",
    "Tất cả thay đổi chưa được gửi hoặc lưu sẽ bị huỷ.",
    "Huỷ thay đổi"
  );
}

function setInstruction(message) {
  if (instruction) instruction.textContent = message;
}

function resetEditMode() {
  editMode = "off";
  selectedRole = null;
  firstRelationAvatar = null;
  eraserButton?.classList.remove("active");
  editMemberModeButton?.classList.remove("active");
  roleOptions?.querySelectorAll(".role-choice").forEach(button=>{
    button.classList.remove("selected");
  });
  setInstruction("Chọn vai trò để tạo quan hệ, hoặc chọn Sửa / Xoá / Thêm người.");
}

function startEditSession() {
  pencilPanel?.classList.add("is-open");
  document.body.classList.add("is-editing");

  if (editSubmitButton) {
    editSubmitButton.textContent = isAdmin ? "Cập nhật" : "Gửi Admin";
  }
  if (editStatus) {
    editStatus.textContent = isAdmin
      ? "Chế độ Admin đang bật."
      : "Chế độ khách: thay đổi sẽ được gửi Admin xem xét.";
  }
}

function closeEditSession() {
  pencilPanel?.classList.remove("is-open");
  document.body.classList.remove("is-editing");
  resetEditMode();
}

pencilButton?.addEventListener("click",()=>{
  if (!pencilPanel.classList.contains("is-open")) startEditSession();
  else setInstruction("Phiên chỉnh sửa vẫn đang mở.");
});

function createEditField(form,labelText,type,value,name) {
  const label = document.createElement("label");
  label.textContent = labelText;
  Object.assign(label.style,{
    display:"block",marginTop:"12px",marginBottom:"6px",
    color:"#dce6ee",fontSize:"13px"
  });

  const input = document.createElement(type==="textarea"?"textarea":"input");
  input.name = name;
  if (type==="textarea") {
    input.rows = 4;
    input.value = value || "";
  } else {
    input.type = type;
    input.value = value || "";
  }

  Object.assign(input.style,{
    width:"100%",boxSizing:"border-box",padding:"10px",
    border:"1px solid #53627a",borderRadius:"8px",
    background:"#202a3a",color:"#f4f2ed",fontSize:"14px"
  });
  form.append(label,input);
  return input;
}

function showEditMemberDialog(avatar) {
  if (!avatar) return;
  const data = avatar.userData;
  const layer = document.createElement("div");

  Object.assign(layer.style,{
    position:"fixed",inset:"0",zIndex:"7000",display:"flex",
    alignItems:"center",justifyContent:"center",padding:"16px",
    background:"rgba(0,0,0,.75)"
  });

  const panel = document.createElement("div");
  Object.assign(panel.style,{
    width:"100%",maxWidth:"420px",maxHeight:"90vh",overflowY:"auto",
    padding:"20px",border:"1px solid #53627a",borderRadius:"15px",
    background:"#29364a",color:"#f4f2ed",boxSizing:"border-box"
  });

  const title = document.createElement("h3");
  title.textContent = "Sửa thông tin thành viên";
  title.style.marginTop = "0";

  const form = document.createElement("form");
  const stageName = createEditField(form,"Nghệ danh","text",data.stageName,"stageName");
  const realName = createEditField(form,"Tên thật","text",data.realName,"realName");
  const birthDate = createEditField(form,"Ngày sinh","date",data.birthDate,"birthDate");
  const introduction = createEditField(form,"Giới thiệu","textarea",data.introduction,"introduction");

  const seasonLabel = document.createElement("label");
  seasonLabel.textContent = "Mùa / cụm";
  Object.assign(seasonLabel.style,{display:"block",marginTop:"12px",marginBottom:"6px",color:"#dce6ee",fontSize:"13px"});
  const seasonSelect = document.createElement("select");
  Object.assign(seasonSelect.style,{width:"100%",boxSizing:"border-box",padding:"10px",border:"1px solid #53627a",borderRadius:"8px",background:"#202a3a",color:"#f4f2ed",fontSize:"14px"});
  const seasonNames = [...new Map([...seasonGroups.values()].map(group=>{
    const name = group.userData.seasonName || "";
    return [normalizeText(name),name];
  }).filter(([key,name])=>key && name)).values()];
  const currentSeason = data.seasonName || avatar.parent?.userData?.seasonName || "Chưa phân mùa";
  if (currentSeason && !seasonNames.some(name=>normalizeText(name)===normalizeText(currentSeason))) seasonNames.push(currentSeason);
  seasonNames.sort((a,b)=>a.localeCompare(b,"vi"));
  seasonNames.forEach(name=>{
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    seasonSelect.appendChild(option);
  });
  seasonSelect.value = currentSeason;
  form.append(seasonLabel,seasonSelect);

  const groupsLabel=document.createElement("label"); groupsLabel.textContent="Nhóm thành viên tham gia"; groupsLabel.style.cssText="display:block;margin-top:14px;margin-bottom:7px;color:#dce6ee;font-size:13px;";
  const groupsWrap=document.createElement("div"); groupsWrap.style.cssText="border:1px solid #53627a;border-radius:8px;padding:8px;";
  const groupChecks=[];
  namedGroups.forEach(group=>{
    const row=document.createElement("label"); row.style.cssText="display:flex;align-items:center;gap:8px;padding:5px 2px;font-size:13px;";
    const checkbox=document.createElement("input"); checkbox.type="checkbox"; checkbox.value=group.id; checkbox.checked=group.memberIds.includes(data.memberId);
    const name=document.createElement("span"); name.textContent=group.name;
    row.append(checkbox,name); groupsWrap.appendChild(row); groupChecks.push(checkbox);
  });
  if(!namedGroups.size){const empty=document.createElement("p");empty.textContent="Chưa có nhóm nào. Có thể tạo nhóm bằng nút Thêm nhóm.";empty.style.cssText="font-size:12px;color:#aebbd0;margin:4px;";groupsWrap.appendChild(empty);}

  const imageLabel = document.createElement("label");
  imageLabel.textContent = "Ảnh đại diện";
  imageLabel.style.cssText = "display:block;margin-top:12px;margin-bottom:6px;font-size:13px;";

  const imageInput = document.createElement("input");
  imageInput.type = "file";
  imageInput.accept = "image/*";
  imageInput.style.width = "100%";

  const imageNote = document.createElement("p");
  imageNote.textContent = "Để trống nếu muốn giữ ảnh hiện tại.";
  imageNote.style.cssText = "font-size:12px;color:#aebbd0;margin:6px 0;";

  const actions = document.createElement("div");
  Object.assign(actions.style,{display:"flex",gap:"9px",marginTop:"18px"});

  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "Huỷ";

  const save = document.createElement("button");
  save.type = "submit";
  save.textContent = "Lưu thay đổi";

  [cancel,save].forEach(button=>Object.assign(button.style,{
    flex:"1",padding:"11px",border:"0",borderRadius:"9px",fontSize:"14px"
  }));
  cancel.style.background = "#46546a";
  cancel.style.color = "#fff";
  save.style.background = "#c4b3dc";
  save.style.color = "#25283a";

  function close() { layer.remove(); }
  cancel.onclick = close;
  layer.onclick = event=>{
    if (event.target===layer) close();
  };

  actions.append(cancel,save);
  form.append(groupsLabel,groupsWrap,imageLabel,imageInput,imageNote,actions);
  panel.append(title,form);
  layer.appendChild(panel);
  document.body.appendChild(layer);

  form.addEventListener("submit",async event=>{
    event.preventDefault();
    const newStage = stageName.value.trim();
    const newReal = realName.value.trim();

    if (!newStage && !newReal) {
      await showNotice("Thiếu thông tin","Hãy nhập ít nhất nghệ danh hoặc tên thật.");
      return;
    }

    save.disabled = true;
    save.textContent = "Đang cập nhật...";

    try {
      const imageFile = imageInput.files?.[0] || null;
      if (imageFile) {
        const imageData = await compressMemberImage(imageFile);
        data.imageData = imageData;
        data.imageUrl = imageData;
        updateMemberAvatarImage(avatar,imageData);
        delete data.pendingImageFile;
      }

      data.stageName = newStage;
      data.realName = newReal;
      data.birthDate = birthDate.value;
      data.introduction = introduction.value.trim();
      data.memberName = newStage || newReal;
      const nextSeasonName = seasonSelect.value || currentSeason;
      if (normalizeText(nextSeasonName)!==normalizeText(currentSeason)) {
        const nextGroup = getSeasonGroup(nextSeasonName);
        const nextSeasonId = nextGroup.userData.seasonId || nextSeasonName;
        const nextPosition = nextMemberPosition(nextGroup);
        avatar.parent?.remove(avatar);
        nextGroup.add(avatar);
        avatar.position.copy(nextPosition);
        data.seasonName = nextSeasonName;
        data.seasonId = nextSeasonId;
        data.seasonIndex = nextGroup.userData.seasonIndex;
      }

      const previousGroupIds=[...namedGroups.values()]
        .filter(group=>group.memberIds.includes(data.memberId))
        .map(group=>group.id);
      const nextGroupIds=groupChecks.filter(c=>c.checked).map(c=>c.value);
      const sameGroupMembership=previousGroupIds.length===nextGroupIds.length &&
        previousGroupIds.every(id=>nextGroupIds.includes(id));

      // Không đụng vào danh sách nhóm nếu người dùng không thay đổi checkbox.
      // Trước đây thao tác lọc rồi push lại thành viên làm đổi thứ tự memberIds,
      // khiến buildOperations hiểu nhầm là hàng loạt nhóm đã được chỉnh sửa.
      if(!sameGroupMembership){
        const emptiedGroup=[...namedGroups.values()].find(group=>
          group.memberIds.length===1 &&
          group.memberIds.includes(data.memberId) &&
          !nextGroupIds.includes(group.id)
        );
        if(emptiedGroup){
          await showNotice("Nhóm cần có thành viên","Không thể bỏ thành viên cuối cùng khỏi nhóm. Hãy thêm thành viên khác vào nhóm trước.");
          return;
        }

        namedGroups.forEach(group=>{
          const wasMember=previousGroupIds.includes(group.id);
          const shouldBeMember=nextGroupIds.includes(group.id);
          if(wasMember===shouldBeMember) return;
          if(shouldBeMember) group.memberIds.push(data.memberId);
          else group.memberIds=group.memberIds.filter(id=>id!==data.memberId);
        });
        data.groupIds=nextGroupIds;
        namedGroups.forEach(group=>arrangeGroupMembers(group,group.memberIds));
        refreshAllGroupMembranes();
      }
      editHasChanges = true;
      info.textContent = `Đã sửa thông tin ${data.memberName}.`;
      if (editStatus) editStatus.textContent = "Đã có thay đổi trong bản xem trước.";
      openMemberDetail(avatar);
      close();
      showAdminToast("Đã cập nhật bản xem trước thành viên.");
    } catch (error) {
      console.error(error);
      await showNotice("Không thể cập nhật",error.message || "Có lỗi khi xử lý ảnh.");
    } finally {
      save.disabled = false;
      save.textContent = "Lưu thay đổi";
    }
  });
}


function findEditTargets(raw) {
  const q = normalizeText(raw);
  if (!q) return [];
  const memberAliases = avatar => {
    const data = avatar.userData || {};
    return [...new Set([data.memberName, data.stageName, data.realName]
      .filter(Boolean).map(name => normalizeText(name)))];
  };
  const memberLabel = avatar => {
    const data = avatar.userData || {};
    return data.memberName || data.stageName || data.realName || "Thành viên";
  };
  const findMembers = query => {
    const normalized = normalizeText(query);
    if (!normalized) return [];
    const exact = allAvatars.filter(avatar => memberAliases(avatar).includes(normalized));
    return exact.length ? exact : allAvatars.filter(avatar =>
      memberAliases(avatar).some(alias => alias.includes(normalized) || normalized.includes(alias))
    );
  };
  const groupResults = query => {
    const normalized = normalizeText(query);
    if (!normalized) return [];
    const groups = [...namedGroups.values()];
    const exact = groups.filter(group => normalizeText(group.name) === normalized);
    const matched = exact.length ? exact : groups.filter(group => normalizeText(group.name).includes(normalized));
    return matched.map(group => ({
      kind: "group",
      label: group.name || "Nhóm chưa đặt tên",
      detail: `Nhóm · ${group.memberIds?.length || 0} thành viên`,
      group
    }));
  };
  const relationResults = (matches, seen = new Set()) => {
    const found = [];
    for (const relation of relationPairs) {
      if (!matches.has(relation.avatarA) && !matches.has(relation.avatarB)) continue;
      const key = relation.relationId || relation;
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({
        kind: "relation",
        label: `${memberLabel(relation.avatarA)} — ${memberLabel(relation.avatarB)}`,
        detail: relation.customLabel || relation.relationType?.label || "Quan hệ",
        relation
      });
    }
    return found;
  };
  const exactMemberMatches = allAvatars.filter(avatar => memberAliases(avatar).includes(q));
  if (exactMemberMatches.length) {
    const results = exactMemberMatches.map(avatar => ({
      kind: "member", label: memberLabel(avatar), detail: "Thông tin cá nhân", avatar
    }));
    results.push(...relationResults(new Set(exactMemberMatches)));
    results.push(...groupResults(q));
    return results;
  }

  // Ưu tiên nhận diện hai tên trước để không nhầm tên đầy đủ của một người.
  const separators = /\s+(?:và|&|×|x|,)\s+/i;
  const namePairs = [];
  if (separators.test(raw)) {
    const parts = raw.split(separators).map(part => part.trim()).filter(Boolean);
    if (parts.length === 2) namePairs.push(parts);
  } else {
    const words = raw.trim().split(/\s+/);
    for (let i = 1; i < words.length; i++) {
      namePairs.push([words.slice(0, i).join(" "), words.slice(i).join(" ")]);
    }
  }

  const pairResults = [];
  const seenPairRelations = new Set();
  for (const [firstName, secondName] of namePairs) {
    const firstMatches = new Set(findMembers(firstName));
    const secondMatches = new Set(findMembers(secondName));
    if (!firstMatches.size || !secondMatches.size) continue;
    for (const relation of relationPairs) {
      const direct = firstMatches.has(relation.avatarA) && secondMatches.has(relation.avatarB);
      const reverse = firstMatches.has(relation.avatarB) && secondMatches.has(relation.avatarA);
      if (!direct && !reverse) continue;
      const key = relation.relationId || relation;
      if (seenPairRelations.has(key)) continue;
      seenPairRelations.add(key);
      pairResults.push({
        kind: "relation",
        label: `${memberLabel(relation.avatarA)} — ${memberLabel(relation.avatarB)}`,
        detail: relation.customLabel || relation.relationType?.label || "Quan hệ",
        relation
      });
    }
  }
  if (pairResults.length) {
    pairResults.push(...groupResults(q));
    return pairResults;
  }

  // Một tên: hiện thông tin cá nhân, quan hệ liên quan và nhóm khớp tên.
  const memberMatches = findMembers(q);
  if (!memberMatches.length) return groupResults(q);
  const results = memberMatches.map(avatar => ({
    kind: "member", label: memberLabel(avatar), detail: "Thông tin cá nhân", avatar
  }));
  results.push(...relationResults(new Set(memberMatches)));
  results.push(...groupResults(q));
  return results;
}

function showTargetSearchDialog(action) {
  return new Promise(resolve=>{
    const layer=document.createElement("div");
    Object.assign(layer.style,{position:"fixed",inset:"0",zIndex:"8500",display:"flex",alignItems:"center",justifyContent:"center",padding:"16px",background:"rgba(0,0,0,.76)"});
    const panel=document.createElement("div");
    Object.assign(panel.style,{width:"100%",maxWidth:"420px",maxHeight:"80vh",overflowY:"auto",padding:"20px",border:"1px solid #53627a",borderRadius:"15px",background:"#29364a",color:"#f4f2ed",boxSizing:"border-box"});
    const title=document.createElement("h3"); title.textContent=action==="edit"?"Tìm người, quan hệ hoặc nhóm cần sửa":"Tìm người, quan hệ hoặc nhóm cần xoá"; title.style.marginTop="0";
    const hint=document.createElement("p"); hint.textContent="Nhập tên thành viên để xem thông tin và quan hệ, nhập tên hai người để tìm quan hệ giữa họ, hoặc nhập tên nhóm để sửa/xoá nhóm."; hint.style.cssText="font-size:13px;color:#b8c5d8;line-height:1.45;";
    const input=document.createElement("input"); input.type="search"; input.placeholder="Nhập tên thành viên, hai người hoặc tên nhóm..."; input.autocomplete="off";
    Object.assign(input.style,{width:"100%",boxSizing:"border-box",padding:"12px",border:"1px solid #53627a",borderRadius:"8px",background:"#202a3a",color:"#f4f2ed",fontSize:"15px"});
    const list=document.createElement("div"); list.style.cssText="display:grid;gap:7px;margin-top:12px;max-height:42vh;overflow:auto;";
    const footer=document.createElement("div"); footer.style.cssText="display:flex;justify-content:flex-end;margin-top:15px;";
    const cancel=document.createElement("button"); cancel.type="button"; cancel.textContent="Đóng"; cancel.style.cssText="padding:10px 16px;border:0;border-radius:8px;background:#46546a;color:white;";
    function close(value=null){layer.remove();resolve(value);}
    cancel.onclick=()=>close(null);
    function render(){
      list.replaceChildren();
      const q=input.value.trim();
      if(!q){const p=document.createElement("p");p.textContent="Kết quả sẽ hiển thị tại đây khi nhập.";p.style.cssText="font-size:12px;color:#9eacc2;";list.append(p);return;}
      const matches=findEditTargets(q);
      if(!matches.length){const p=document.createElement("p");p.textContent="Chưa tìm thấy kết quả. Hãy kiểm tra tên thành viên, quan hệ hoặc nhóm.";p.style.cssText="font-size:12px;color:#ffcf9f;";list.append(p);return;}
      matches.slice(0,20).forEach(item=>{
        const button=document.createElement("button"); button.type="button";
        button.textContent=`${item.label} · ${item.detail}`;
        button.style.cssText="text-align:left;padding:11px;border:1px solid #53627a;border-radius:8px;background:#35445b;color:#f4f2ed;font-size:13px;";
        button.onclick=()=>close(item);
        list.append(button);
      });
    }
    input.addEventListener("input",render);
    input.addEventListener("keydown",event=>{if(event.key==="Escape")close(null);});
    footer.append(cancel); panel.append(title,hint,input,list,footer); layer.append(panel); layer.addEventListener("click",event=>{if(event.target===layer)close(null);}); document.body.append(layer); render(); input.focus();
  });
}

async function deleteSelectedMember(avatar) {
  const name=avatar.userData.memberName||"thành viên này";
  const confirmed=await showConfirmDialog("Xác nhận xoá thành viên",`Xoá ${name} và toàn bộ quan hệ liên quan?`,"Xoá thành viên");
  if(!confirmed)return;
  removeRelationsForAvatar(scene,avatar);
  for(let i=relationPairs.length-1;i>=0;i--) if(relationPairs[i].avatarA===avatar||relationPairs[i].avatarB===avatar) relationPairs.splice(i,1);
  const emptyGroups=[];
  namedGroups.forEach(group=>{group.memberIds=group.memberIds.filter(id=>id!==avatar.userData.memberId);if(!group.memberIds.length)emptyGroups.push(group.id);});
  emptyGroups.forEach(id=>{namedGroups.delete(id);removeGroupHitZone(id);});
  const index=allAvatars.indexOf(avatar); if(index>=0)allAvatars.splice(index,1);
  avatar.parent?.remove(avatar); avatar.material?.map?.dispose(); avatar.material?.dispose();
  refreshGroupMembershipOnMembers(); refreshAllGroupMembranes(); editHasChanges=true; updateFamilyStats(); info.textContent=`Đã xoá ${name} và các quan hệ liên quan.`; if(editStatus)editStatus.textContent="Đã có thay đổi trong bản xem trước."; closeMemberDetail();
}

async function deleteSelectedGroup(group) {
  const name=group.name || "nhóm này";
  const confirmed=await showConfirmDialog("Xác nhận xoá nhóm",`Bạn có chắc chắn muốn xoá nhóm ${name}? Các thành viên vẫn được giữ nguyên.` ,"Xoá nhóm");
  if(!confirmed)return;
  namedGroups.delete(group.id);
  removeGroupHitZone(group.id);
  refreshGroupMembershipOnMembers();
  refreshAllGroupMembranes();
  markGroupChanged(`Đã xoá nhóm ${name}.`);
  info.textContent=`Đã xoá nhóm ${name}.`;
}

async function deleteSelectedRelation(relation) {
  const a=relation.avatarA?.userData?.memberName||"A", b=relation.avatarB?.userData?.memberName||"B";
  const label=relation.customLabel||relation.relationType?.label||"quan hệ";
  const confirmed=await showConfirmDialog("Xác nhận xoá quan hệ",`Bạn có chắc chắn muốn xoá quan hệ ${a} ${label} ${b} khỏi gia phả không?`,"Xoá quan hệ");
  if(!confirmed)return;
  const index=relationPairs.findIndex(item=>item.relationId===relation.relationId); if(index>=0)relationPairs.splice(index,1);
  if(relation._renderedLine)removeRelation(scene,relation._renderedLine);
  editHasChanges=true; updateFamilyStats(); info.textContent="Đã xoá quan hệ."; if(editStatus)editStatus.textContent="Đã có thay đổi trong bản xem trước.";
}

async function runSearchAction(action) {
  const target=await showTargetSearchDialog(action); if(!target)return;
  if(action==="edit"){
    if(target.kind==="member")showEditMemberDialog(target.avatar);
    else if(target.kind==="group")showGroupDialog(target.group);
    else {const nextName=await showCoupleNameDialog(target.relation);if(nextName===null)return;target.relation.coupleName=nextName;if(target.relation._renderedLine)target.relation._renderedLine.userData.coupleName=nextName;editHasChanges=true;updateFamilyStats();if(editStatus)editStatus.textContent="Đã có thay đổi trong bản xem trước.";setInstruction(nextName?`Đã đặt tên couple: ${nextName}`:"Đã xoá tên couple.");}
  } else {
    if(target.kind==="member")await deleteSelectedMember(target.avatar);
    else if(target.kind==="group")await deleteSelectedGroup(target.group);
    else await deleteSelectedRelation(target.relation);
  }
}

function makeId(prefix) {
  return globalThis.crypto?.randomUUID?.() ||
    `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function equalValue(a,b) {
  return JSON.stringify(a)===JSON.stringify(b);
}

async function prepareCurrentMembers() {
  const result = [];
  for (const avatar of allAvatars) {
    const data = getMemberData(avatar);
    if (avatar.userData.pendingImageFile) {
      data.imageData = await compressMemberImage(avatar.userData.pendingImageFile);
    }
    result.push({id:avatar.userData.memberId,data});
  }
  return result;
}

/* Tạo danh sách thao tác thay đổi, không gửi toàn bộ gia phả */
async function buildOperations() {
  const operations = [];
  const currentMembers = await prepareCurrentMembers();
  const currentMemberMap = new Map(currentMembers.map(item=>[item.id,item.data]));
  const currentRelationMap = new Map();

  for (const relation of relationPairs) {
    if (!relation.relationId) relation.relationId = makeId("relation");
    currentRelationMap.set(relation.relationId,getRelationData(relation));
  }

  for (const [key,group] of seasonGroups) {
    const id = group.userData.seasonId || key;
    const data = {
      name:group.userData.seasonName || key,
      index:group.userData.seasonIndex || 0,
      order:group.userData.seasonIndex || 0
    };
    if (!baselineSeasons.has(id)) {
      operations.push({action:"add_season",id,data});
    }
  }

  for (const [id,data] of currentMemberMap) {
    if (!baselineMembers.has(id)) {
      operations.push({action:"add_member",id,data});
      continue;
    }

    const before = baselineMembers.get(id);
    const changes = {};
    for (const key of Object.keys(data)) {
      if (!equalValue(data[key],before[key] ?? "")) changes[key] = data[key];
    }

    if (Object.keys(changes).length) {
      const proposalBefore = cloneData(before);
      // Không đính kèm ảnh đại diện cũ trong đề xuất nếu ảnh không thay đổi.
      // Ảnh cũ chỉ cần giữ lại khi chính ảnh là trường đang được chỉnh sửa,
      // để Admin vẫn kiểm tra xung đột dữ liệu trước khi duyệt.
      for (const imageKey of ["imageData","imageUrl"]) {
        if (!Object.prototype.hasOwnProperty.call(changes,imageKey)) {
          delete proposalBefore[imageKey];
        }
      }
      operations.push({action:"update_member",id,before:proposalBefore,changes});
    }
  }

  for (const [id] of baselineMembers) {
    if (!currentMemberMap.has(id)) operations.push({action:"delete_member",id});
  }

  for (const [id,data] of baselineRelations) {
    if (!currentRelationMap.has(id)) operations.push({action:"delete_relation",id,data:cloneData(data)});
  }

  for (const [id,data] of currentRelationMap) {
    if (!baselineRelations.has(id)) {
      operations.push({action:"add_relation",id,data});
      continue;
    }
    const before = baselineRelations.get(id);
    const changes = {};
    for (const key of Object.keys(data)) {
      if (!equalValue(data[key],before[key] ?? "")) changes[key] = data[key];
    }
    if (Object.keys(changes).length) {
      operations.push({action:"update_relation",id,before:cloneData(before),changes});
    }
  }

  for (const [id,group] of namedGroups) {
    const data={name:group.name,memberIds:[...group.memberIds],color:group.color || GROUP_OUTLINE_COLORS[0]};
    if(!baselineNamedGroups.has(id)) operations.push({action:"add_group",id,data});
    else {
      const before=baselineNamedGroups.get(id); const changes={};
      for(const key of Object.keys(data)) if(!equalValue(data[key],before[key] ?? "")) changes[key]=data[key];
      if(Object.keys(changes).length) operations.push({action:"update_group",id,before:cloneData(before),changes});
    }
  }
  for(const [id,before] of baselineNamedGroups) if(!namedGroups.has(id)) operations.push({action:"delete_group",id,before:cloneData(before)});

  return operations;
}

/* Admin chỉ ghi đúng các mục được yêu cầu */
async function applyOperations(operations) {
  for (const operation of operations) {
    const {action,id,data,changes} = operation;

    if (action==="add_season") {
      const ref = doc(db,"seasons",id);
      const existing = await getDoc(ref);
      if (!existing.exists()) await setDoc(ref,data);
    }

    if (action==="add_group") {
      const ref=doc(db,"groups",id); const existing=await getDoc(ref);
      if(existing.exists()) throw new Error("Nhóm này đã tồn tại.");
      await setDoc(ref,data);
    }
    if (action==="update_group") {
      const ref=doc(db,"groups",id); const existing=await getDoc(ref);
      if(!existing.exists()) throw new Error("Nhóm cần sửa không còn tồn tại.");
      const current=existing.data();
      for(const key of Object.keys(changes)) if(!equalValue(current[key] ?? "",operation.before[key] ?? "")) throw new Error("Nhóm đã được thay đổi ở nơi khác. Hãy tải lại gia phả.");
      await setDoc(ref,changes,{merge:true});
    }
    if (action==="delete_group") await deleteDoc(doc(db,"groups",id));

    if (action==="update_shoutout_board") {
      const ref = doc(db,SHOUTOUT_COLLECTION,SHOUTOUT_DOCUMENT);
      const existing = await getDoc(ref);
      const currentText = existing.exists() ? String(existing.data().text || "") : DEFAULT_SHOUTOUT_TEXT;
      if (currentText !== String(operation.beforeText || "")) {
        throw new Error("Bảng xướng tên đã được cập nhật ở nơi khác. Hãy tải lại bảng trước khi duyệt.");
      }
      await setDoc(ref,{text:String(operation.afterText || ""),updatedAt:serverTimestamp()},{merge:true});
    }

    if (action==="add_member") {
      const ref = doc(db,"members",id);
      const existing = await getDoc(ref);
      if (existing.exists()) throw new Error(`Thành viên ${id} đã tồn tại.`);
      await setDoc(ref,data);
    }

    if (action==="update_member") {
      const ref = doc(db,"members",id);
      const existing = await getDoc(ref);
      if (!existing.exists()) throw new Error("Thành viên cần sửa không còn tồn tại.");

      const current = existing.data();
      for (const key of Object.keys(changes)) {
        if (!equalValue(current[key] ?? "",operation.before[key] ?? "")) {
          throw new Error("Thông tin thành viên đã được người khác thay đổi. Hãy tải lại gia phả trước khi duyệt.");
        }
      }
      await setDoc(ref,changes,{merge:true});
    }

    if (action==="delete_relation") {
      await deleteDoc(doc(db,"relations",id));
    }

    if (action==="delete_member") {
      await deleteDoc(doc(db,"members",id));
      const relations = await getDocs(collection(db,"relations"));
      for (const relation of relations.docs) {
        const relationData = relation.data();
        if (relationData.memberA===id || relationData.memberB===id) {
          await deleteDoc(doc(db,"relations",relation.id));
        }
      }
    }

    if (action==="add_relation") {
      const ref = doc(db,"relations",id);
      const existing = await getDoc(ref);
      if (existing.exists()) throw new Error("Quan hệ này đã tồn tại.");
      await setDoc(ref,data);
    }

    if (action==="update_relation") {
      const ref = doc(db,"relations",id);
      const existing = await getDoc(ref);
      if (!existing.exists()) throw new Error("Quan hệ cần sửa không còn tồn tại.");
      const current = existing.data();
      for (const key of Object.keys(changes)) {
        if (!equalValue(current[key] ?? "",operation.before[key] ?? "")) {
          throw new Error("Quan hệ này đã được người khác thay đổi. Hãy tải lại gia phả trước khi duyệt.");
        }
      }
      await setDoc(ref,changes,{merge:true});
    }
  }
}

function updateAdminUI(user) {
  const wasAdmin = isAdmin;
  isAdmin = Boolean(user && user.uid===ADMIN_UID);

  if (adminLoginButton) adminLoginButton.textContent = isAdmin ? "Đăng xuất" : "Đăng nhập";

  if (adminNote) {
    adminNote.textContent = isAdmin
      ? "Đã đăng nhập với quyền Admin."
      : user
        ? "Bạn đang truy cập với tư cách khách."
        : "Đang kết nối Firebase...";
  }

  if (isAdmin && adminPassword) adminPassword.value = "";
  if (isAdmin && !wasAdmin) showAdminToast("Đã đăng nhập chế độ Admin.");
  if (!isAdmin && wasAdmin) showAdminToast("Đã đăng xuất Admin.");

  if (editSubmitButton) editSubmitButton.textContent = isAdmin ? "Cập nhật" : "Gửi Admin";

  createInboxButtons();
  ensureDay2UI();
  refreshInboxIndicators();
}


onAuthStateChanged(auth,async user=>{
  if (user) {
    updateAdminUI(user);
    await loadDay2Status();
    if (!loadingData) {
      loadingData = true;
      try {
        await loadDatabase();
        await refreshInboxIndicators();
      } catch (error) {
        console.error(error);
        showAdminToast("Không tải được dữ liệu Firebase.");
      } finally {
        loadingData = false;
      }
    }
    return;
  }

  updateAdminUI(null);
  if (anonymousLoginPending) return;
  anonymousLoginPending = true;

  try {
    await signInAnonymously(auth);
  } catch (error) {
    console.error("Lỗi đăng nhập khách:",error);
    if (adminNote) adminNote.textContent = `Lỗi Firebase: ${error.code || error.message}`;
  } finally {
    anonymousLoginPending = false;
  }
},error=>{
  console.error(error);
  if (adminNote) adminNote.textContent = `Lỗi Firebase: ${error.code || error.message}`;
});

adminLoginButton?.addEventListener("click",async()=>{
  if (isAdmin) {
    try {
      await signOut(auth);
    } catch (error) {
      console.error(error);
      await showNotice("Đăng xuất thất bại",error.message);
    }
    return;
  }

  const email = adminEmail?.value.trim();
  const password = adminPassword?.value;

  if (!email || !password) {
    await showNotice("Thiếu thông tin","Nhập email và mật khẩu Admin.");
    return;
  }

  adminLoginButton.disabled = true;

  try {
    const result = await signInWithEmailAndPassword(auth,email,password);
    if (result.user.uid!==ADMIN_UID) {
      await signOut(auth);
      await showNotice("Không có quyền","Tài khoản này không có quyền Admin.");
      return;
    }
    updateAdminUI(result.user);
  } catch (error) {
    const messages = {
      "auth/invalid-credential":"Email hoặc mật khẩu không chính xác.",
      "auth/invalid-email":"Email không hợp lệ.",
      "auth/too-many-requests":"Thử quá nhiều lần. Hãy đợi một lúc.",
      "auth/network-request-failed":"Lỗi mạng. Kiểm tra Internet.",
      "auth/unauthorized-domain":"Tên miền chưa được Firebase cho phép.",
      "auth/operation-not-allowed":"Phương thức đăng nhập chưa được bật."
    };
    await showNotice("Đăng nhập thất bại",messages[error.code] || error.message);
  } finally {
    adminLoginButton.disabled = false;
  }
});

/* Gửi đề xuất hoặc Admin cập nhật */
editSubmitButton?.addEventListener("click",async()=>{
  if (!editHasChanges) {
    await showNotice("Chưa có thay đổi","Vui lòng thực hiện thay đổi trước khi gửi.");
    return;
  }

  editSubmitButton.disabled = true;

  try {
    const operations = await buildOperations();
    if (!operations.length) {
      await showNotice("Không có thay đổi","Không tìm thấy thao tác mới để lưu.");
      return;
    }

    if (isAdmin) {
      const confirmed = await showConfirmDialog(
        "Xác nhận cập nhật",
        "Bạn có muốn áp dụng trực tiếp các thay đổi này vào gia phả không?",
        "Cập nhật"
      );
      if (!confirmed) return;

      await applyOperations(operations);
      await loadDatabase();
      editHasChanges = false;
      closeEditSession();

      await showNotice("Cập nhật thành công","Các thay đổi đã được lưu lên gia phả.");
    } else {
      const confirmed = await showConfirmDialog(
        "Gửi đề xuất đến Admin",
        "Bạn có chắc chắn muốn gửi đề xuất này đến Admin không?",
        "Gửi Admin"
      );
      if (!confirmed) return;
      if (!auth.currentUser) throw new Error("Chưa đăng nhập Firebase.");

      const memberIds = new Set();
      for (const operation of operations) {
        if (["add_member","update_member","delete_member"].includes(operation.action)) {
          memberIds.add(operation.id);
        }
        const groupData=operation.data || operation.before || {};
        if(Array.isArray(groupData.memberIds)) groupData.memberIds.forEach(id=>memberIds.add(id));
        if(Array.isArray(operation.changes?.memberIds)) operation.changes.memberIds.forEach(id=>memberIds.add(id));
        const relationData = operation.data || operation.before || {};
        if (relationData.memberA) memberIds.add(relationData.memberA);
        if (relationData.memberB) memberIds.add(relationData.memberB);
      }
      const memberDetails = {};
      const makeProposalMemberDetails = source => {
        const details = cloneData(source);
        // Thông tin thành viên trong proposal chỉ dùng để hiển thị tên/ngữ cảnh.
        // Không gửi lại ảnh base64 ở đây vì ảnh (nếu có thay đổi) đã nằm trong operation.
        delete details.imageData;
        delete details.imageUrl;
        return details;
      };
      for (const avatar of allAvatars) {
        const memberId = avatar.userData.memberId;
        if (memberIds.has(memberId)) {
          memberDetails[memberId] = makeProposalMemberDetails(getMemberData(avatar));
        }
      }
      for (const memberId of memberIds) {
        if (!memberDetails[memberId] && baselineMembers.has(memberId)) {
          memberDetails[memberId] = makeProposalMemberDetails(baselineMembers.get(memberId));
        }
      }

      const proposalData = {operations,memberDetails};
      const proposal = {
        type:"change",
        title:formatProposalTitle(proposalData),
        data:proposalData,
        createdBy:auth.currentUser.uid,
        createdAt:serverTimestamp(),
        status:"pending"
      };

      if (JSON.stringify(proposal).length>850000) {
        throw new Error("Đề xuất quá lớn. Hãy chia thành nhiều lần gửi.");
      }

      await addDoc(collection(db,"proposals"),proposal);
      editHasChanges = false;
      closeEditSession();

      // Khôi phục sơ đồ về dữ liệu đã được duyệt, không giữ quan hệ trong bản xem trước.
      const approvedGroupsBeforeReload = [...baselineNamedGroups.entries()].map(([id,data])=>[id,cloneData(data)]);
      try {
        await loadDatabase();
      } catch (reloadError) {
        console.error("Không thể tải lại gia phả sau khi gửi đề xuất:",reloadError);
        // Nếu tải lại thất bại, khôi phục danh sách nhóm đã được duyệt trước phiên chỉnh sửa.
        namedGroups.clear();
        for (const [id,data] of approvedGroupsBeforeReload) {
          namedGroups.set(id,{id,name:data.name,memberIds:[...(data.memberIds || [])],color:data.color || GROUP_OUTLINE_COLORS[0]});
        }
        refreshGroupMembershipOnMembers();
        refreshAllGroupMembranes();
      }

      showAdminToast("Yêu cầu đã được gửi đến Admin. Vui lòng chờ phê duyệt.",4000);
      try {
        await refreshInboxIndicators();
      } catch (indicatorError) {
        console.error("Không thể cập nhật thông báo:",indicatorError);
      }
    }
  } catch (error) {
    console.error("Lỗi lưu dữ liệu:",error);
    await showNotice("Không thể lưu dữ liệu",error.message || error.code || "Lỗi không xác định.");
  } finally {
    editSubmitButton.disabled = false;
  }
});

editCancelButton?.addEventListener("click",async()=>{
  const confirmed = await showCancelDialog();
  if (!confirmed) return;
  editCancelButton.disabled = true;

  try {
    await loadDatabase();
    editHasChanges = false;
    closeEditSession();
    await showNotice("Đã huỷ","Các thay đổi chưa gửi đã được huỷ.");
  } catch (error) {
    console.error(error);
    await showNotice("Không thể tải lại dữ liệu","Hãy kiểm tra kết nối mạng.");
  } finally {
    editCancelButton.disabled = false;
  }
});

/* Nút vai trò */
relationTypes.forEach(type=>{
  const button = document.createElement("button");
  button.type = "button";
  button.className = "role-choice";

  const dot = document.createElement("span");
  dot.className = "role-dot";
  dot.style.background = `#${type.color.toString(16).padStart(6,"0")}`;

  const label = document.createElement("span");
  label.textContent = type.label;
  button.append(dot,label);

  button.addEventListener("click",()=>{
    editMode = "relation";
    selectedRole = type;
    firstRelationAvatar = null;
    eraserButton?.classList.remove("active");
    roleOptions?.querySelectorAll(".role-choice").forEach(item=>{
      item.classList.remove("selected");
    });
    button.classList.add("selected");
    setInstruction(`Đã chọn "${type.label}". Chạm người A rồi chạm người B.`);
  });

  roleOptions?.appendChild(button);
});

eraserButton?.addEventListener("click",()=>{
  editMode = "erase";
  selectedRole = null;
  firstRelationAvatar = null;
  roleOptions?.querySelectorAll(".role-choice").forEach(button=>{
    button.classList.remove("selected");
  });
  eraserButton.classList.add("active");
  setInstruction("Nhập tên thành viên hoặc tên hai người để tìm mục cần thao tác.");
  runSearchAction("delete");
});

editMemberModeButton?.addEventListener("click",()=>{
  editMode = "edit_couple_name";
  selectedRole = null;
  firstRelationAvatar = null;
  eraserButton?.classList.remove("active");
  editMemberModeButton.classList.add("active");
  roleOptions?.querySelectorAll(".role-choice").forEach(button=>{
    button.classList.remove("selected");
  });
  setInstruction("Nhập tên thành viên hoặc tên hai người để tìm mục cần thao tác.");
  runSearchAction("edit");
});

/* Form thêm thành viên */
let memberEntryCount = 0;

function refreshMemberEntryTitles() {
  [...memberEntries.querySelectorAll(".member-entry")].forEach((entry,index)=>{
    entry.querySelector(".member-entry-title").textContent = `Thành viên ${index+1}`;
    entry.querySelector(".remove-member-row").disabled = memberEntries.children.length<=1;
  });
}

function refreshSeasonOptions() {
  if (!memberSeasonOptions) return;
  const seasons = [...seasonGroups.values()]
    .map(group=>({
      name:group.userData.seasonName || "",
      index:group.userData.seasonIndex ?? 0
    }))
    .filter(item=>item.name.trim())
    .sort((a,b)=>a.index-b.index);
  const unique = new Map();
  for (const season of seasons) {
    const key = normalizeText(season.name);
    if (!unique.has(key)) unique.set(key,season.name);
  }
  memberSeasonOptions.replaceChildren();
  if (!unique.size) {
    const empty = document.createElement("div");
    empty.className = "season-option-empty";
    empty.textContent = "Chưa có mùa nào được tạo";
    memberSeasonOptions.appendChild(empty);
    return;
  }
  for (const name of unique.values()) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "season-option";
    option.textContent = name;
    option.addEventListener("click",()=>{
      const input = $("member-season");
      input.value = name;
      memberSeasonOptions.hidden = true;
      seasonPickerToggle?.setAttribute("aria-expanded","false");
    });
    memberSeasonOptions.appendChild(option);
  }
}

seasonPickerToggle?.addEventListener("click",()=>{
  refreshSeasonOptions();
  const opening = memberSeasonOptions.hidden;
  memberSeasonOptions.hidden = !opening;
  seasonPickerToggle.setAttribute("aria-expanded",String(opening));
});

document.addEventListener("click",event=>{
  if (seasonPicker && !seasonPicker.contains(event.target)) {
    memberSeasonOptions.hidden = true;
    seasonPickerToggle?.setAttribute("aria-expanded","false");
  }
});

function addMemberEntry() {
  memberEntryCount++;
  const entry = document.createElement("section");
  entry.className = "member-entry";

  const heading = document.createElement("div");
  heading.className = "member-entry-heading";

  const title = document.createElement("span");
  title.className = "member-entry-title";

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "remove-member-row";
  remove.textContent = "Xoá thành viên";
  remove.onclick = ()=>{
    if (memberEntries.children.length<=1) return;
    entry.remove();
    refreshMemberEntryTitles();
  };

  heading.append(title,remove);
  entry.appendChild(heading);

  const fields = [
    {key:"image",label:"Ảnh đại diện",type:"file",accept:"image/*"},
    {key:"stageName",label:"Nghệ danh",type:"text",placeholder:"Nhập nghệ danh",required:true},
    {key:"realName",label:"Tên thật",type:"text",placeholder:"Nhập tên thật"},
    {key:"birthDate",label:"Ngày sinh",type:"date"},
    {key:"introduction",label:"Giới thiệu",type:"textarea",placeholder:"Thông tin giới thiệu..."}
  ];

  fields.forEach(field=>{
    const id = `member-${memberEntryCount}-${field.key}`;
    const label = document.createElement("label");
    label.htmlFor = id;
    label.textContent = field.label;
    let input;

    if (field.type==="textarea") {
      input = document.createElement("textarea");
      input.rows = 2;
      input.placeholder = field.placeholder;
    } else {
      input = document.createElement("input");
      input.type = field.type;
      if (field.accept) input.accept = field.accept;
      if (field.placeholder) input.placeholder = field.placeholder;
      if (field.required) input.required = true;
    }

    input.id = id;
    input.dataset.field = field.key;
    entry.append(label,input);
  });

  memberEntries.appendChild(entry);
  refreshMemberEntryTitles();
}

function closeMemberForm() {
  overlay?.classList.remove("is-open");
  overlay?.setAttribute("aria-hidden","true");
  document.body.classList.remove("is-member-form-open");
}

addMemberButton?.addEventListener("click",()=>{
  if (!memberEntries.children.length) addMemberEntry();
  refreshSeasonOptions();
  closeMemberForm();
  overlay.classList.add("is-open");
  overlay.setAttribute("aria-hidden","false");
  document.body.classList.add("is-member-form-open");
});

addMemberRowButton?.addEventListener("click",addMemberEntry);
addNamedGroupButton?.addEventListener("click",()=>{
  if(!groupsDataAvailable){showNotice("Chưa tải được dữ liệu nhóm","Cần cấp quyền đọc bộ sưu tập groups trong Firestore trước khi quản lý nhóm.");return;}
  showGroupDialog();
});
formClose?.addEventListener("click",closeMemberForm);

overlay?.addEventListener("click",event=>{
  if (event.target===overlay) closeMemberForm();
});

memberForm?.addEventListener("submit",async event=>{
  event.preventDefault();
  const seasonName = String(new FormData(memberForm).get("season") || "").trim();
  const entries = [...memberEntries.querySelectorAll(".member-entry")];

  if (!seasonName || !entries.length) {
    await showNotice("Thiếu thông tin","Hãy chọn mùa trước khi thêm thành viên.");
    return;
  }

  const pendingMembers = entries.map(entry=>{
    const get = key=>entry.querySelector(`[data-field="${key}"]`);
    return {
      stageName:get("stageName").value.trim(),
      realName:get("realName").value.trim(),
      birthDate:get("birthDate").value,
      introduction:get("introduction").value.trim(),
      imageFile:get("image").files?.[0] || null
    };
  });

  if (pendingMembers.some(member=>!member.stageName)) {
    await showNotice("Thiếu nghệ danh","Mỗi thành viên cần có nghệ danh trước khi thêm.");
    return;
  }

  const identityValue = value=>String(value || "")
    .normalize("NFC").trim().replace(/\s+/g," ").toLocaleLowerCase("vi");
  const identityKey = member=>{
    const stageName = identityValue(member.stageName);
    const realName = identityValue(member.realName);
    const birthDate = identityValue(member.birthDate);
    if (!stageName || !realName || !birthDate) return "";
    return `${stageName}|${realName}|${birthDate}`;
  };
  const existingIdentities = new Map();
  for (const avatar of allAvatars) {
    const key = identityKey(avatar.userData);
    if (key) existingIdentities.set(key,avatar.userData.stageName || avatar.userData.realName || "Thành viên đã có");
  }
  for (const member of pendingMembers) {
    const key = identityKey(member);
    if (!key) continue;
    if (existingIdentities.has(key)) {
      await showNotice(
        "Nhân vật đã tồn tại",
        `Thông tin tên thật, nghệ danh và ngày sinh của “${member.stageName}” trùng với một thành viên đã có (${existingIdentities.get(key)}). Vui lòng kiểm tra lại.`
      );
      return;
    }
    existingIdentities.set(key,member.stageName);
  }

  const group = getSeasonGroup(seasonName);
  const seasonId = group.userData.seasonId || seasonName;

  for (const data of pendingMembers) {
    const memberId = makeId("member");
    let imageData = "";

    if (data.imageFile) {
      try {
        imageData = await compressMemberImage(data.imageFile);
      } catch (error) {
        await showNotice("Ảnh không hợp lệ",error.message);
        return;
      }
    }

    const avatar = createMemberAvatar(group,{
      memberId,
      stageName:data.stageName,
      realName:data.realName,
      birthDate:data.birthDate,
      introduction:data.introduction,
      imageUrl:imageData,
      imageData,
      seasonName,
      seasonId,
      seasonIndex:group.userData.seasonIndex
    },nextMemberPosition(group));

    avatar.userData.memberId = memberId;
    avatar.userData.seasonId = seasonId;
    avatar.userData.seasonName = seasonName;
    avatar.userData.imageData = imageData;
    allAvatars.push(avatar);
  }

  editHasChanges = true;
  updateFamilyStats();
  const count = pendingMembers.length;
  memberForm.reset();
  memberEntries.replaceChildren();
  addMemberEntry();
  closeMemberForm();
  startEditSession();

  info.textContent = `Đã thêm ${count} thành viên vào ${seasonName}.`;
  if (editStatus) editStatus.textContent = "Đã thêm thành viên vào bản xem trước.";
  setInstruction("Đã thêm thành viên. Có thể tiếp tục chỉnh sửa.");
});

/* Vai trò tuỳ chỉnh */
function showCustomRoleDialog() {
  return new Promise(resolve=>{
    const layer = document.createElement("div");
    Object.assign(layer.style,{
      position:"fixed",inset:"0",zIndex:"7000",display:"flex",
      alignItems:"center",justifyContent:"center",padding:"18px",
      background:"#101722cc"
    });

    const panel = document.createElement("div");
    Object.assign(panel.style,{
      width:"100%",maxWidth:"340px",padding:"19px",
      border:"1px solid #53627a",borderRadius:"14px",
      background:"#29364a",color:"#f4f2ed"
    });

    const title = document.createElement("h3");
    title.textContent = "Thêm vai trò";
    const description = document.createElement("p");
    description.textContent = "Đặt tên cho mối quan hệ này.";
    const label = document.createElement("label");
    label.textContent = "Tên vai trò";

    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = "Ví dụ: Bạn thân...";
    input.maxLength = 40;
    input.style.cssText =
      "width:100%;padding:11px;border:1px solid #53627a;border-radius:8px;background:#202a3a;color:#f4f2ed;box-sizing:border-box;";

    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;gap:9px;margin-top:18px;";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Huỷ";
    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.textContent = "Xác nhận";

    [cancel,confirm].forEach(button=>{
      button.style.cssText = "flex:1;padding:10px;border:0;border-radius:8px;";
    });
    cancel.style.background = "#46546a";
    cancel.style.color = "#fff";
    confirm.style.background = "#c4b3dc";
    confirm.style.color = "#25283a";

    function close(value) {
      layer.remove();
      resolve(value);
    }

    cancel.onclick = ()=>close(null);
    confirm.onclick = ()=>{
      const name = input.value.trim();
      if (!name) {
          return;
      }
      close({name});
    };

    layer.addEventListener("click", event=>{
      event.stopPropagation();
    });
    input.addEventListener("keydown",event=>{
      if (event.key==="Enter") confirm.click();
      if (event.key==="Escape") close(null);
    });

    actions.append(cancel,confirm);
    panel.append(title,description,label,input,actions);
    layer.appendChild(panel);
    document.body.appendChild(layer);
    input.focus();
  });
}

const relationConflictGroups = [
  new Set(["older-brother","older-sister"]),
  new Set(["ambiguous","lover","married","divorced","old-ambiguous","ex-lover"]),
  new Set(["mother","father","adoptive-mother","adoptive-father"])
];

function getConflictingRelation(avatarA,avatarB,selectedRole) {
  const selectedGroup = relationConflictGroups.find(items=>items.has(selectedRole.id));
  if (!selectedGroup) return null;

  return relationPairs.find(relation=>{
    const samePair =
      (relation.avatarA===avatarA && relation.avatarB===avatarB) ||
      (relation.avatarA===avatarB && relation.avatarB===avatarA);
    return samePair && selectedGroup.has(relation.relationType.id);
  }) || null;
}

function isDuplicateRelation(avatarA,avatarB,selectedRole,customLabel="") {
  return relationPairs.some(relation=>{
    if (relation.relationType.id!==selectedRole.id) return false;
    if (
      selectedRole.id==="other" &&
      normalizeText(relation.customLabel)!==normalizeText(customLabel)
    ) return false;

    if (selectedRole.directed) {
      return relation.avatarA===avatarA && relation.avatarB===avatarB;
    }

    return (
      (relation.avatarA===avatarA && relation.avatarB===avatarB) ||
      (relation.avatarA===avatarB && relation.avatarB===avatarA)
    );
  });
}

function getSelectableAvatars() {
  return allAvatars.filter(avatar => {
    if (!avatar.visible) return false;
    let parent = avatar.parent;
    while (parent) {
      if (!parent.visible) return false;
      parent = parent.parent;
    }
    return true;
  });
}

function getAvatarScreenHit(clientX,clientY) {
  const rect=renderer.domElement.getBoundingClientRect();
  const pointer=new THREE.Vector2(
    ((clientX-rect.left)/rect.width)*2-1,
    -((clientY-rect.top)/rect.height)*2+1
  );
  const raycaster=new THREE.Raycaster();
  raycaster.setFromCamera(pointer,camera);
  const avatars=getSelectableAvatars();
  const hits=raycaster.intersectObjects(avatars,false);
  if(hits.length)return {avatar:hits[0].object,distance:hits[0].distance};

  // Nới vùng nhận diện thêm 3px quanh mép avatar để tránh chạm sát ảnh
  // nhưng bị đường quan hệ nằm cạnh đó nhận nhầm.
  const cameraRight=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
  let nearest=null;
  for(const avatar of avatars){
    const center=avatar.getWorldPosition(new THREE.Vector3());
    const edge=center.clone().add(cameraRight.clone().multiplyScalar(avatar.scale.x*0.5));
    const centerScreen=center.clone().project(camera);
    const edgeScreen=edge.project(camera);
    if(centerScreen.z < -1 || centerScreen.z > 1)continue;
    const sx=rect.left+(centerScreen.x+1)*0.5*rect.width;
    const sy=rect.top+(1-centerScreen.y)*0.5*rect.height;
    const ex=rect.left+(edgeScreen.x+1)*0.5*rect.width;
    const ey=rect.top+(1-edgeScreen.y)*0.5*rect.height;
    const radius=Math.hypot(ex-sx,ey-sy)+3;
    const pixelDistance=Math.hypot(clientX-sx,clientY-sy);
    if(pixelDistance<=radius && (!nearest || pixelDistance<nearest.pixelDistance)){
      nearest={avatar,distance:camera.position.distanceTo(center),pixelDistance};
    }
  }
  return nearest;
}

function getAvatarAt(clientX,clientY) {
  return getAvatarScreenHit(clientX,clientY)?.avatar || null;
}

function getAvatarHitDistanceAt(clientX,clientY) {
  return getAvatarScreenHit(clientX,clientY)?.distance ?? Infinity;
}

let editPointerStart = null;
let lastEditDragAt = 0;

renderer.domElement.addEventListener("pointerdown",event=>{
  if (editMode==="off") return;
  editPointerStart = {
    x:event.clientX,y:event.clientY,id:event.pointerId,moved:false
  };
},true);

renderer.domElement.addEventListener("pointermove",event=>{
  if (!editPointerStart || editPointerStart.id!==event.pointerId) return;
  if (Math.hypot(
    event.clientX-editPointerStart.x,
    event.clientY-editPointerStart.y
  )>6) {
    editPointerStart.moved = true;
    lastEditDragAt = Date.now();
  }
},true);

renderer.domElement.addEventListener("pointercancel",event=>{
  if (editPointerStart?.id===event.pointerId) editPointerStart = null;
},true);

renderer.domElement.addEventListener("pointerup",async event=>{
  if (
    editMode==="off" ||
    !editPointerStart ||
    editPointerStart.id!==event.pointerId
  ) return;

  const moved = editPointerStart.moved || Math.hypot(
    event.clientX-editPointerStart.x,
    event.clientY-editPointerStart.y
  )>6;
  editPointerStart = null;
  if (moved || Date.now()-lastEditDragAt<250) return;

  const avatar = getAvatarAt(event.clientX,event.clientY);

  if (editMode==="edit_couple_name") {
    const relationGroup = getRelationAt(camera,renderer,event.clientX,event.clientY);
    if (relationGroup) {
      const relation = relationPairs.find(item=>item.relationId===relationGroup.userData.relationId);
      if (!relation) {
        setInstruction("Không tìm thấy dữ liệu của đường quan hệ này.");
        return;
      }
      const nextName = await showCoupleNameDialog(relation);
      if (nextName===null) return;
      if ((relation.coupleName || "")===nextName) {
        setInstruction("Tên couple không thay đổi.");
        return;
      }
      relation.coupleName = nextName;
      relationGroup.userData.coupleName = nextName;
      editHasChanges = true;
      info.textContent = nextName || "Đã xoá tên couple của quan hệ.";
      editStatus.textContent = "Đã có thay đổi trong bản xem trước.";
      setInstruction(nextName ? `Đã đặt tên couple: ${nextName}` : "Đã xoá tên couple. Có thể chọn đường quan hệ khác.");
      return;
    }
    if (avatar) {
      showEditMemberDialog(avatar);
      return;
    }
    const selectedGroup=getGroupAt(event.clientX,event.clientY);
    if(selectedGroup){showGroupDialog(selectedGroup);return;}
    setInstruction("Chạm avatar để sửa thành viên, vùng nhóm để sửa nhóm hoặc đường quan hệ để sửa tên couple.");
    return;
  }

  if (editMode==="relation") {
    if (!selectedRole) return;
    if (!avatar) {
      setInstruction("Hãy chạm đúng vào avatar.");
      return;
    }
    if (!firstRelationAvatar) {
      firstRelationAvatar = avatar;
      setInstruction(`Đã chọn A: ${avatar.userData.memberName}. Tiếp tục chọn B.`);
      return;
    }
    if (avatar===firstRelationAvatar) {
      setInstruction("A và B phải là hai thành viên khác nhau.");
      return;
    }

    let customLabel = "";
    const relationColor = selectedRole.id==="other" ? 0xFFFFFF : selectedRole.color;

    if (selectedRole.id==="other") {
      const result = await showCustomRoleDialog();
      if (!result) {
        firstRelationAvatar = null;
        setInstruction("Đã huỷ tạo quan hệ.");
        return;
      }
      customLabel = result.name;
    }

    const conflictingRelation = getConflictingRelation(firstRelationAvatar,avatar,selectedRole);
    if (conflictingRelation) {
      await showNotice(
        "Quan hệ không hợp lệ",
        `Hai thành viên đã có quan hệ “${conflictingRelation.relationType.label}”, không thể thêm quan hệ “${selectedRole.label}” cho cùng cặp thành viên.`
      );
      firstRelationAvatar = null;
      setInstruction("Không thể tạo quan hệ xung đột cho cặp thành viên này.");
      return;
    }

    if (isDuplicateRelation(firstRelationAvatar,avatar,selectedRole,customLabel)) {
      await showNotice("Quan hệ đã tồn tại","Không thể tạo quan hệ trùng.");
      firstRelationAvatar = null;
      setInstruction("Hãy chọn cặp thành viên khác.");
      return;
    }

    const relation = {
      relationId:makeId("relation"),
      avatarA:firstRelationAvatar,
      avatarB:avatar,
      relationType:selectedRole,
      customLabel,
      coupleName:"",
      color:relationColor
    };

    relation._renderedLine=addRelation(scene,relation.avatarA,relation.avatarB,relationColor,{
      directed:selectedRole.directed,
      label:customLabel,
      relationType:selectedRole.id,
      relationId:relation.relationId,
      coupleName:relation.coupleName
    });

    relationPairs.push(relation);
    editHasChanges = true;
    updateFamilyStats();
    info.textContent =
      `Đã tạo: ${relation.avatarA.userData.memberName} → ${avatar.userData.memberName} (${customLabel || selectedRole.label}).`;
    editStatus.textContent = "Đã có thay đổi trong bản xem trước.";
    firstRelationAvatar = null;
    setInstruction("Đã tạo quan hệ. Có thể tiếp tục chọn A rồi B.");
    return;
  }

  if (editMode==="erase") {
    const selectedGroup=getGroupAt(event.clientX,event.clientY);
    if(selectedGroup){
      const confirmed=await showConfirmDialog("Xác nhận xoá nhóm",`Bạn có chắc chắn muốn xoá nhóm ${selectedGroup.name}? Thành viên sẽ không bị xoá.`,"Xoá nhóm");
      if(!confirmed)return;
      namedGroups.delete(selectedGroup.id);
      removeGroupHitZone(selectedGroup.id);
      refreshGroupMembershipOnMembers(); markGroupChanged(`Đã xoá nhóm ${selectedGroup.name}.`); info.textContent="Đã xoá nhóm."; return;
    }
    const relationGroup = getRelationAt(camera,renderer,event.clientX,event.clientY);

    if (relationGroup) {
      const confirmed = await showConfirmDialog(
        "Xác nhận xoá quan hệ",
        "Bạn có chắc chắn muốn xoá quan hệ này khỏi gia phả không?",
        "Xoá quan hệ"
      );
      if (!confirmed) return;

      const index = relationPairs.findIndex(
        r=>r.relationId===relationGroup.userData.relationId
      );
      if (index>=0) relationPairs.splice(index,1);
      removeRelation(scene,relationGroup);
      editHasChanges = true;
      updateFamilyStats();
      info.textContent = "Đã xoá quan hệ.";
      editStatus.textContent = "Đã có thay đổi trong bản xem trước.";
      return;
    }

    if (avatar) {
      const name = avatar.userData.memberName || "thành viên này";
      const confirmed = await showConfirmDialog(
        "Xác nhận xoá thành viên",
        `Xoá ${name} và toàn bộ quan hệ liên quan?`,
        "Xoá thành viên"
      );
      if (!confirmed) return;

      removeRelationsForAvatar(scene,avatar);
      for (let i=relationPairs.length-1;i>=0;i--) {
        if (
          relationPairs[i].avatarA===avatar ||
          relationPairs[i].avatarB===avatar
        ) relationPairs.splice(i,1);
      }

      const emptyGroups=[];
      namedGroups.forEach(group=>{
        group.memberIds=group.memberIds.filter(id=>id!==avatar.userData.memberId);
        if(!group.memberIds.length) emptyGroups.push(group.id);
      });
      emptyGroups.forEach(id=>{
        namedGroups.delete(id);
        removeGroupHitZone(id);
      });
      const index = allAvatars.indexOf(avatar);
      if (index>=0) allAvatars.splice(index,1);
      avatar.parent?.remove(avatar);
      avatar.material?.map?.dispose();
      avatar.material?.dispose();

      refreshGroupMembershipOnMembers();
      refreshAllGroupMembranes();
      editHasChanges = true;
      updateFamilyStats();
      info.textContent = `Đã xoá ${name} và các quan hệ liên quan.`;
      editStatus.textContent = "Đã có thay đổi trong bản xem trước.";
      closeMemberDetail();
      return;
    }

    setInstruction("Chạm vào đường quan hệ hoặc avatar muốn xoá.");
  }
},true);

setupAvatarSelection(
  camera,renderer,allAvatars,
  (avatar,isDoubleTap,isLongPress)=>{
    if (editMode!=="off") return;
    const selectedMemberName = avatar.userData.memberName || "Chưa có tên";
    const selectedSeasonName = avatar.userData.seasonName ||
      avatar.parent?.userData?.seasonName || "Chưa phân mùa";
    info.textContent = `${selectedMemberName} · ${selectedSeasonName}`;
    if (isLongPress) openMemberDetail(avatar);
    if (isDoubleTap) focusMemberNetwork(avatar);
  },
  ()=>editMode!=="off"
);

let relationTapStart = null;
let lastGroupTap = null;
let groupHoldTimer = null;
let groupHoldTarget = null;
let groupHoldTriggered = false;

renderer.domElement.addEventListener("pointerdown",event=>{
  if (editMode!=="off") {
    relationTapStart = null;
    return;
  }
  relationTapStart = {x:event.clientX,y:event.clientY,id:event.pointerId,moved:false};
  clearTimeout(groupHoldTimer);
  groupHoldTarget=null;
  groupHoldTriggered=false;

  // Avatar luôn được ưu tiên hơn vùng hit của nhóm. Nếu điểm chạm nằm trên
  // thành viên thì không khởi chạy bộ đếm nhấn giữ của nhóm bên dưới.
  const avatar=getAvatarAt(event.clientX,event.clientY);
  if(avatar)return;

  const group=getGroupAt(event.clientX,event.clientY);
  groupHoldTarget=group;
  if(group){
    groupHoldTimer=setTimeout(()=>{
      if(groupHoldTarget?.id!==group.id)return;
      groupHoldTriggered=true;
      lastGroupTap=null;
      openGroupInfo(group);
    },550);
  }
});
renderer.domElement.addEventListener("pointermove",event=>{
  if (!relationTapStart || relationTapStart.id!==event.pointerId) return;
  if (Math.hypot(event.clientX-relationTapStart.x,event.clientY-relationTapStart.y)>8) {
    relationTapStart.moved = true;
    clearTimeout(groupHoldTimer);
    groupHoldTarget=null;
  }
});
renderer.domElement.addEventListener("pointerup",event=>{
  if (!relationTapStart || relationTapStart.id!==event.pointerId) return;
  const start = relationTapStart;
  relationTapStart = null;
  clearTimeout(groupHoldTimer);
  if(groupHoldTriggered){groupHoldTriggered=false;groupHoldTarget=null;return;}
  groupHoldTarget=null;
  if (editMode!=="off" || start.moved || Math.hypot(event.clientX-start.x,event.clientY-start.y)>8) return;
  const relationGroup = getRelationAt(camera,renderer,event.clientX,event.clientY);
  const avatarHit = getAvatarAt(event.clientX,event.clientY);
  const avatarDistance = avatarHit
    ? getAvatarHitDistanceAt(event.clientX,event.clientY)
    : Infinity;
  const relationDistance = relationGroup?.userData?._lastHitDistance ?? Infinity;
  const relationPriorityMargin = 0.18;
  if (relationGroup && (!avatarHit || relationDistance <= avatarDistance + relationPriorityMargin)) {
    const relation = relationPairs.find(item=>item.relationId===relationGroup.userData.relationId);
    if (!relation) return;
    const coupleName = (relation.coupleName || "").trim();
    const memberAName = relation.avatarA.userData.memberName || "Chưa có tên";
    const memberBName = relation.avatarB.userData.memberName || "Chưa có tên";
    info.textContent = coupleName
      ? `${memberAName} — ${coupleName} — ${memberBName}`
      : "Đường quan hệ này chưa có tên couple.";
    return;
  }
  if (avatarHit) return;
  const selectedGroup=getGroupAt(event.clientX,event.clientY);
  if(selectedGroup){
    const now=Date.now();
    const isDoubleTap=lastGroupTap && lastGroupTap.id===selectedGroup.id &&
      now-lastGroupTap.time<=420 &&
      Math.hypot(event.clientX-lastGroupTap.x,event.clientY-lastGroupTap.y)<=30;
    if(isDoubleTap){
      lastGroupTap=null;
      highlightedGroupIds=new Set([selectedGroup.id]);
      groupHighlightActive=true;
      updateGroupHighlight();
      focusGroupRelations(selectedGroup);
      info.textContent=selectedGroup.name || "Nhóm";
    }else{
      lastGroupTap={id:selectedGroup.id,time:now,x:event.clientX,y:event.clientY};
      info.textContent=selectedGroup.name;
    }
    return;
  }
  lastGroupTap=null;
});
renderer.domElement.addEventListener("pointercancel",event=>{
  if (relationTapStart?.id===event.pointerId) relationTapStart = null;
  clearTimeout(groupHoldTimer);
  groupHoldTarget=null;
  groupHoldTriggered=false;
});

let selectedCoupleRelationId = null;
let couplePanel = null;
let couplePanelList = null;
let couplePanelToggle = null;

function setCoupleSceneHighlight(relation) {
  if (!relation) return;
  // Chọn couple phải xoá hoàn toàn trạng thái nhóm được chọn trước đó.
  // Giữ chế độ làm mờ nhóm để khi camera xoay và đường bao vẽ lại,
  // mọi nhóm vẫn mờ, không bị khôi phục theo trạng thái highlight cũ.
  highlightedGroupIds.clear();
  groupHighlightActive = true;
  const selectedIds = new Set([
    relation.avatarA?.userData?.memberId,
    relation.avatarB?.userData?.memberId
  ]);

  allAvatars.forEach(avatar => {
    if (!avatar.material) return;
    avatar.material.transparent = true;
    avatar.material.opacity = selectedIds.has(avatar.userData.memberId) ? 1 : 0.14;
  });

  relationPairs.forEach(item => {
    const line = item._renderedLine;
    if (!line) return;
    const active = item.relationId === relation.relationId;
    line.traverse(object => {
      if (!object.material || object.name === "relation-hit-area") return;
      const originalColor = object.userData.originalColor ?? line.userData.originalColor;
      const originalOpacity = object.userData.originalOpacity ?? line.userData.originalOpacity ?? 0.9;
      if (originalColor !== undefined) object.material.color.setHex(active ? originalColor : 0x8494aa);
      object.material.transparent = true;
      object.material.opacity = active ? originalOpacity : 0.07;
    });
  });

  // Khi chọn couple, không làm nổi bật bất kỳ nhóm nào.
  // Chỉ giữ sáng đường quan hệ đã chọn và đúng hai thành viên của couple.
  groupOutlines.forEach(outline => {
    if (!outline?.material) return;
    outline.material.opacity = 0.07;
    outline.material.transparent = true;
  });
}

function clearCoupleSceneHighlight() {
  selectedCoupleRelationId = null;
  highlightedGroupIds.clear();
  groupHighlightActive = false;
  resetRelations();
  allAvatars.forEach(avatar => {
    if (!avatar.material) return;
    avatar.material.opacity = 1;
    avatar.material.transparent = true;
  });
  groupOutlines.forEach(outline => {
    if (!outline.material) return;
    outline.material.opacity = 0.92;
    outline.material.transparent = true;
  });
  refreshCouplePanelList();
}

function refreshCouplePanelList() {
  if (!couplePanelList) return;
  couplePanelList.replaceChildren();
  const couples = relationPairs
    .filter(relation => (relation.coupleName || "").trim())
    .sort((a, b) => {
      const nameA = `${a.avatarA?.userData?.memberName || ""} ${a.coupleName || ""} ${a.avatarB?.userData?.memberName || ""}`;
      const nameB = `${b.avatarA?.userData?.memberName || ""} ${b.coupleName || ""} ${b.avatarB?.userData?.memberName || ""}`;
      return nameA.localeCompare(nameB, "vi");
    });

  if (!couples.length) {
    const empty = document.createElement("p");
    empty.textContent = "Chưa có couple nào được đặt tên.";
    empty.style.cssText = "margin:10px 4px;color:#aebbd0;font-size:12px;line-height:1.5;";
    couplePanelList.appendChild(empty);
    return;
  }

  couples.forEach(relation => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.relationId = relation.relationId;
    button.style.cssText = "display:block;width:100%;padding:9px 8px;margin:2px 0;border:0;border-radius:7px;background:transparent;color:#e8edf5;text-align:left;font-size:12px;line-height:1.45;cursor:pointer;";
    const nameA = relation.avatarA?.userData?.memberName || "Chưa có tên";
    const nameB = relation.avatarB?.userData?.memberName || "Chưa có tên";
    button.textContent = `${nameA} — ${relation.coupleName.trim()} — ${nameB}`;
    const active = selectedCoupleRelationId === relation.relationId;
    button.style.background = active ? "#53627a" : "transparent";
    button.style.color = active ? "#ffffff" : selectedCoupleRelationId ? "#78869a" : "#e8edf5";
    button.style.opacity = active || !selectedCoupleRelationId ? "1" : "0.58";
    button.addEventListener("click", () => {
      selectedCoupleRelationId = relation.relationId;
      setCoupleSceneHighlight(relation);
      refreshCouplePanelList();
    });
    couplePanelList.appendChild(button);
  });
}

function createCouplePanel() {
  if (couplePanel) return;
  const host = document.querySelector("main") || document.body;

  couplePanelToggle = document.createElement("button");
  couplePanelToggle.type = "button";
  couplePanelToggle.id = "couple-panel-toggle";
  couplePanelToggle.setAttribute("aria-label", "Mở bảng tên couple");
  couplePanelToggle.setAttribute("aria-expanded", "false");
  couplePanelToggle.style.cssText = "position:absolute;z-index:15;left:0;top:34%;width:16px;height:28px;padding:0;border:0;border-radius:0;background:transparent;transform:none;";
  const toggleStyle = document.createElement("style");
  toggleStyle.textContent = `#couple-panel-toggle::before,#couple-panel-toggle::after{content:"";position:absolute;right:2px;top:50%;width:13px;height:1.5px;border-radius:2px;background:#dce6eccc;transform-origin:right center}#couple-panel-toggle::before{transform:rotate(35deg)}#couple-panel-toggle::after{transform:rotate(-35deg)}body.is-couple-panel-open .edit-tools,body.is-couple-panel-open #legend-toggle,body.is-couple-panel-open #role-legend,body.is-couple-panel-open #public-inbox-button,body.is-couple-panel-open #admin-inbox-button,body.is-couple-panel-open #shoutout-board-button,body.is-legend-open #couple-panel-toggle,body.member-detail-open #couple-panel-toggle{display:none!important}`;
  document.head.appendChild(toggleStyle);

  couplePanel = document.createElement("section");
  couplePanel.id = "couple-panel";
  couplePanel.setAttribute("aria-hidden", "true");
  couplePanel.style.cssText = "position:absolute;z-index:14;top:8px;bottom:100px;left:0;width:min(50vw,270px);min-width:175px;display:flex;flex-direction:column;overflow:hidden;border:1px solid #53627a;border-left:0;border-radius:0 10px 10px 0;background:#202a3af5;box-shadow:5px 5px 18px #0005;transform:translateX(-105%);visibility:hidden;transition:transform 220ms ease,visibility 220ms ease;";

  const header = document.createElement("div");
  header.style.cssText = "flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:6px;padding:7px 9px;border-bottom:1px solid #46546a;";
  const title = document.createElement("h3");
  title.textContent = "Tên couple";
  title.style.cssText = "margin:0;color:#f4f2ed;font-size:14px;";
  const actions = document.createElement("div");
  actions.style.cssText = "display:flex;align-items:center;gap:5px;";
  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.textContent = "×";
  closeButton.setAttribute("aria-label", "Đóng bảng tên couple");
  closeButton.style.cssText = "padding:0 5px;border:0;border-radius:5px;background:#46546a;color:#f4f2ed;font-size:21px;line-height:1.2;";
  closeButton.addEventListener("click", closeCouplePanel);
  actions.append(closeButton);
  header.append(title, actions);

  couplePanelList = document.createElement("div");
  couplePanelList.style.cssText = "overflow-y:auto;overscroll-behavior:contain;padding:5px 7px;";
  couplePanel.append(header, couplePanelList);
  host.append(couplePanelToggle, couplePanel);

  couplePanelToggle.addEventListener("click", openCouplePanel);
}

function openCouplePanel() {
  createCouplePanel();
  refreshCouplePanelList();
  // Tránh các công cụ cố định bị bảng couple che khuất.
  closeLegend();
  document.body.classList.add("is-couple-panel-open");
  couplePanel.classList.add("is-open");
  couplePanel.style.transform = "translateX(0)";
  couplePanel.style.visibility = "visible";
  couplePanel.setAttribute("aria-hidden", "false");
  couplePanelToggle.style.visibility = "hidden";
  couplePanelToggle.setAttribute("aria-expanded", "true");
}

function closeCouplePanel() {
  if (!couplePanel) return;
  document.body.classList.remove("is-couple-panel-open");
  couplePanel.style.transform = "translateX(-105%)";
  couplePanel.style.visibility = "hidden";
  couplePanel.setAttribute("aria-hidden", "true");
  couplePanelToggle.style.visibility = "visible";
  couplePanelToggle.setAttribute("aria-expanded", "false");
}

createCouplePanel();

$("reset-view")?.addEventListener("click",()=>{
  clearCoupleSceneHighlight();
  resetRelations();
  highlightedGroupIds.clear();
  groupHighlightActive=false;
  // Hiện tất cả phải khôi phục độ sáng ban đầu của toàn bộ đường viền nhóm,
  // không để lại trạng thái mờ từ lần chọn nhóm/thành viên trước.
  groupOutlines.forEach(outline=>{
    outline.material.opacity=0.92;
    outline.material.transparent=true;
  });
  info.textContent = "Đã hiện lại màu các quan hệ và nhóm.";
});

/* =========================
   HAI HÒM THƯ
========================= */

function createInboxButtons() {
  const iconStyle = `
    width:32px;
    height:32px;
    display:block;
    overflow:visible;
  `;

  const buttonStyle = `
    position:fixed;
    z-index:1200;
    right:auto;
    left:105px;
    bottom:calc(99px + env(safe-area-inset-bottom));
    width:36px;
    height:40px;
    padding:2px;
    border:0;
    border-radius:0;
    background:transparent;
    color:#f4f2ed;
    box-shadow:none;
    display:flex;
    align-items:center;
    justify-content:center;
  `;

  const envelopeIcon = `
    <svg viewBox="0 0 40 40" style="${iconStyle}"
      fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round"
      stroke-linejoin="round">
      <rect x="4.5" y="9" width="31" height="23"
        rx="2.5"/>
      <path d="M5.5 11L20 23L34.5 11"/>
      <path d="M5.5 30L15 20.5"/>
      <path d="M34.5 30L25 20.5"/>
    </svg>
  `;

  if (!inboxButton) {
    inboxButton = document.createElement("button");
    inboxButton.type = "button";
    inboxButton.id = "public-inbox-button";
    inboxButton.title = "Hòm thư bảng vote";
    inboxButton.innerHTML = envelopeIcon;
    inboxButton.style.cssText = buttonStyle;
    inboxButton.onclick = ()=>openInbox("voting");
    document.body.appendChild(inboxButton);
  }

  if (isAdmin && !adminInboxButton) {
    adminInboxButton = document.createElement("button");
    adminInboxButton.type = "button";
    adminInboxButton.id = "admin-inbox-button";
    adminInboxButton.title = "Hòm thư Admin";

    adminInboxButton.innerHTML = `
      ${envelopeIcon}
      <svg viewBox="0 0 16 16"
        style="position:absolute;width:13px;height:13px;right:-1px;top:0"
        fill="#FFD063" stroke="#202a3a"
        stroke-width=".6" stroke-linejoin="round">
        <path d="M8 0L9.8 5.2L15 6L11.2 9.7L12.1 15L8 12.3L3.9 15L4.8 9.7L1 6L6.2 5.2Z"/>
      </svg>
    `;

    adminInboxButton.style.cssText = buttonStyle;
    adminInboxButton.style.left = "148px";
    adminInboxButton.onclick = ()=>openInbox("admin");
    document.body.appendChild(adminInboxButton);
  }

  if (!isAdmin && adminInboxButton) {
    adminInboxButton.remove();
    adminInboxButton = null;
  }

  if (!shoutoutButton) {
    shoutoutButton = document.createElement("button");
    shoutoutButton.type = "button";
    shoutoutButton.id = "shoutout-board-button";
    shoutoutButton.title = "Bảng xướng tên Gió Em";
    shoutoutButton.setAttribute("aria-label","Mở bảng xướng tên Gió Em");
    shoutoutButton.innerHTML = `
      <svg viewBox="0 0 44 44" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M5.5 9.5c6.5-2.5 12.1-1.3 16.5 2.1v24c-4.4-3.4-10-4.6-16.5-2.1z"/>
        <path d="M38.5 9.5C32 7 26.4 8.2 22 11.6v24c4.4-3.4 10-4.6 16.5-2.1z"/>
        <path d="M11 15c3.2-.7 6.1-.2 8.5 1.1M11 21c3.2-.7 6.1-.2 8.5 1.1M33 15c-3.2-.7-6.1-.2-8.5 1.1M33 21c-3.2-.7-6.1-.2-8.5 1.1"/>
      </svg>`;
    shoutoutButton.style.cssText = `position:fixed;z-index:1200;left:56px;bottom:calc(98px + env(safe-area-inset-bottom));width:40px;height:40px;padding:2px;border:0;border-radius:0;background:transparent;color:#f4f2ed;display:flex;align-items:center;justify-content:center;`;
    shoutoutButton.onclick = openShoutoutBoard;
    document.body.appendChild(shoutoutButton);

    if (!document.getElementById("shoutout-board-button-style")) {
      const style = document.createElement("style");
      style.id = "shoutout-board-button-style";
      style.textContent = `body.member-detail-open #shoutout-board-button,body.is-legend-open #shoutout-board-button,body.is-member-form-open #shoutout-board-button,body.is-couple-panel-open #shoutout-board-button{visibility:hidden!important;pointer-events:none!important}#shoutout-board-button svg{display:block;}`;
      document.head.appendChild(style);
    }
  }
}

function splitShoutoutTokens(value) {
  return String(value || "").match(/\s+|[^\s]+/g) || [];
}

function diffShoutoutText(beforeText,afterText) {
  const before = splitShoutoutTokens(beforeText);
  const after = splitShoutoutTokens(afterText);
  if (before.length * after.length > 1800000) {
    return {additions:afterText && afterText !== beforeText ? [afterText] : [],deletions:beforeText && afterText !== beforeText ? [beforeText] : []};
  }
  const width = after.length + 1;
  const matrix = Array.from({length:before.length + 1},()=>new Uint32Array(width));
  for (let i=before.length-1;i>=0;i--) {
    for (let j=after.length-1;j>=0;j--) {
      matrix[i][j] = before[i] === after[j]
        ? matrix[i+1][j+1] + 1
        : Math.max(matrix[i+1][j],matrix[i][j+1]);
    }
  }
  const additions=[];
  const deletions=[];
  let added="",deleted="";
  const flush=()=>{
    const cleanAdded=added.trim();
    const cleanDeleted=deleted.trim();
    if(cleanAdded) additions.push(cleanAdded);
    if(cleanDeleted) deletions.push(cleanDeleted);
    added="";deleted="";
  };
  let i=0,j=0;
  while(i<before.length && j<after.length){
    if(before[i]===after[j]){flush();i++;j++;}
    else if(matrix[i][j+1]>=matrix[i+1][j]){added+=after[j++];}
    else{deleted+=before[i++];}
  }
  while(i<before.length) deleted+=before[i++];
  while(j<after.length) added+=after[j++];
  flush();
  return {additions,deletions};
}

function createShoutoutModal() {
  const layer=document.createElement("div");
  layer.id="shoutout-board-layer";
  Object.assign(layer.style,{position:"fixed",inset:"0",zIndex:"6500",display:"flex",alignItems:"center",justifyContent:"center",padding:"14px",background:"rgba(5,10,18,.82)",backdropFilter:"blur(5px)"});
  const panel=document.createElement("section");
  Object.assign(panel.style,{position:"relative",width:"100%",maxWidth:"540px",maxHeight:"88vh",overflowY:"auto",boxSizing:"border-box",padding:"13px",border:"1px solid #d9bd83",borderRadius:"18px",background:"linear-gradient(145deg,#4b4050,#252f43 45%,#40384b)",boxShadow:"0 18px 55px #000b"});
  const sheet=document.createElement("div");
  Object.assign(sheet.style,{position:"relative",perspective:"1200px",borderRadius:"12px"});
  const flipInner=document.createElement("div");
  Object.assign(flipInner.style,{position:"relative",transformStyle:"preserve-3d",transition:"transform .65s cubic-bezier(.2,.7,.2,1)"});
  const front=document.createElement("div");
  Object.assign(front.style,{position:"relative",boxSizing:"border-box",padding:"22px 18px 18px",border:"1px solid #d8c28e",borderRadius:"12px",background:"linear-gradient(145deg,#fff7df,#f1e5c6)",color:"#393246",boxShadow:"inset 0 0 28px #c4a86b35",backfaceVisibility:"hidden"});
  const back=document.createElement("div");
  Object.assign(back.style,{position:"absolute",inset:"0",boxSizing:"border-box",padding:"22px 18px 18px",border:"1px solid #d8c28e",borderRadius:"12px",background:"linear-gradient(145deg,#fff7df,#f1e5c6)",color:"#393246",boxShadow:"inset 0 0 28px #c4a86b35",backfaceVisibility:"hidden",transform:"rotateY(180deg)",overflowY:"auto"});
  const makeFlipButton=(label,aria)=>{
    const button=document.createElement("button");button.type="button";button.textContent=label;button.setAttribute("aria-label",aria);button.title=aria;
    button.style.cssText="position:absolute;top:9px;right:9px;z-index:2;width:34px;height:34px;padding:0;border:1px solid #b99a62;border-radius:9px;background:#f7edcf;color:#6b542f;font-size:22px;line-height:1;cursor:pointer;";
    return button;
  };
  const frontFlip=makeFlipButton("↪","Lật bảng sang mặt hướng dẫn");
  const backFlip=makeFlipButton("↩","Lật lại bảng xướng tên");
  const top=document.createElement("div");
  top.textContent="✦  ✧  ✦";
  top.style.cssText="text-align:center;color:#a78348;letter-spacing:9px;font-size:16px;margin-bottom:7px;";
  const title=document.createElement("h2");
  title.textContent="BẢNG XƯỚNG TÊN GIÓ EM";
  title.style.cssText="margin:0 34px;text-align:center;font-family:Georgia,serif;font-size:clamp(19px,5vw,25px);letter-spacing:1.4px;color:#66502e;line-height:1.35;";
  const subtitle=document.createElement("p");
  subtitle.textContent="Ghi danh những Gió Em luôn hết lòng vì các Chị Đẹp";
  subtitle.style.cssText="margin:7px 0 18px;text-align:center;font-family:Georgia,serif;font-style:italic;font-size:12px;color:#9a8056;";
  const divider=document.createElement("div");
  divider.style.cssText="height:1px;background:linear-gradient(90deg,transparent,#b99a62,transparent);margin-bottom:17px;";
  const content=document.createElement("div");
  Object.assign(content.style,{fontFamily:"Georgia,serif",fontSize:"15px",lineHeight:"1.8",textAlign:"justify",whiteSpace:"pre-wrap",overflowWrap:"anywhere",color:"#3f3940",minHeight:"90px"});
  const bottom=document.createElement("div");
  bottom.textContent="✧  HẾT LÒNG GHI NHẬN — KHÔNG CAM KẾT TÍNH XÁC THỰC  ✧";
  bottom.style.cssText="margin-top:20px;padding-top:12px;border-top:1px solid #cbb88e;text-align:center;font-size:9px;letter-spacing:.8px;color:#9a8056;";
  front.append(frontFlip,top,title,subtitle,divider,content,bottom);

  const backTop=document.createElement("div");
  backTop.textContent="CẨM NANG SỬ DỤNG";
  backTop.style.cssText="margin:0 36px 8px;text-align:center;font:700 20px/1.35 Georgia,serif;letter-spacing:1px;color:#66502e;";
  const backSubtitle=document.createElement("p");
  backSubtitle.textContent="Các thao tác và chức năng của Gia phả Chị Đẹp";
  backSubtitle.style.cssText="margin:0 0 14px;text-align:center;font:italic 12px/1.5 Georgia,serif;color:#9a8056;";
  const guide=document.createElement("div");
  Object.assign(guide.style,{font:"13px/1.65 Arial,sans-serif",color:"#403a43",overflowWrap:"anywhere"});
  const guideSections=[
    ["Tìm kiếm, chú giải và tên couple","Nhập tên thật hoặc nghệ danh vào ô tìm kiếm. Chọn kết quả để tập trung vào thành viên đó. Thống kê dưới ô tìm kiếm cho biết số thành viên và quan hệ. Mở bảng chú giải để xem màu sắc của từng loại quan hệ. Mở bảng couple để xem tên couple và chạm vào couple để làm nổi bật."],
    ["Xem thành viên và quan hệ","Chạm avatar để xem tên và mùa. Nhấn giữ avatar để mở phần giới thiệu. Nhấn đúp avatar để làm nổi bật các quan hệ của thành viên. Chạm đường quan hệ để xem tên couple nếu có. Nút Hiện tất cả đưa màu quan hệ về trạng thái ban đầu."],
    ["Hướng dẫn tạo quan hệ có mũi tên","Khi tạo quan hệ, chọn thành viên A trước rồi chọn thành viên B sau, mũi tên đi từ A đến B. Ý nghĩa từng loại:\nCha: A là cha của B.\nCha nuôi: A là cha nuôi của B.\nMẹ: A là mẹ của B.\nMẹ nuôi: A là mẹ nuôi của B.\nAnh: A là anh của B.\nChị: A là chị của B.\nDì: A là dì của B.\nCô: A là cô của B.\nHồng hài nhi: A là Hồng hài nhi của B.\nBạch nguyệt quang: B là bạch nguyệt quang của A.\nCrush: A crush B.\nVai trò khác: A (vai trò khác) B."],
    ["Các quan hệ không thể đồng thời tồn tại","Với cùng một cặp thành viên, chỉ được chọn một quan hệ trong mỗi nhóm sau (không phân biệt thứ tự chọn A và B):\nAnh, Chị.\nMập mờ, Mập mờ cũ, Người yêu, Người yêu cũ, Vợ chồng, Ly hôn.\nCha, Cha nuôi, Mẹ, Mẹ nuôi.\nVí dụ: nếu A và B đã có quan hệ Cha thì không thể thêm Cha nuôi, Mẹ hoặc Mẹ nuôi cho chính cặp đó. Các nhóm quan hệ khác nhau vẫn có thể cùng tồn tại nếu không thuộc các nhóm xung đột trên."],
    ["Nhóm thành viên","Chạm một lần vào vùng viền nhóm để hiện tên nhóm, nhấn đúp vùng nhóm để làm nổi bật nhóm, nhấn giữ vào vùng nhóm để xem thông tin thành viên nhóm."],
    ["Di chuyển không gian 3D","Kéo một ngón trên vùng trống để xoay gia phả. Giữ vùng trống rồi kéo để di chuyển góc nhìn. Chụm hoặc mở hai ngón để thu phóng."],
    ["Công cụ chỉnh sửa","Mở biểu tượng cây bút. Chọn vai trò rồi chọn avatar để tạo quan hệ. Có thể thêm thành viên hoặc nhóm, sửa thông tin và xoá đối tượng theo công cụ đang chọn. Chọn Gửi Admin để gửi đề xuất, có thể xem đề xuất đã gửi ở hòm thư."],
    ["Hòm thư và bảng xướng tên","Hòm thư vote dùng để xem đề xuất và tham gia biểu quyết khi đủ điều kiện. Admin có hòm thư riêng để duyệt đề xuất. Bảng xướng tên Gió Em có thể được xem ở biểu tượng quyển sách."],
    ["Day 2","Dòng dưới cùng hiển thị số ngày chờ concert Chị Đẹp Day 2, tính từ 12/04/2025."]
  ];
  guideSections.forEach(([headingText,bodyText])=>{
    const section=document.createElement("section");section.style.marginBottom="13px";
    const heading=document.createElement("h3");heading.textContent=headingText;heading.style.cssText="margin:0 0 4px;font-size:14px;color:#71582f;";
    const paragraph=document.createElement("p");paragraph.textContent=bodyText;paragraph.style.cssText="margin:0;white-space:pre-line;";
    section.append(heading,paragraph);guide.appendChild(section);
  });
  back.append(backFlip,backTop,backSubtitle,guide);
  flipInner.append(front,back);sheet.appendChild(flipInner);
  let flipped=false;
  const flip=()=>{flipped=!flipped;flipInner.style.transform=flipped?"rotateY(180deg)":"rotateY(0deg)";frontFlip.style.pointerEvents=flipped?"none":"auto";backFlip.style.pointerEvents=flipped?"auto":"none";};
  frontFlip.addEventListener("click",flip);backFlip.addEventListener("click",flip);
  const actions=document.createElement("div");
  actions.style.cssText="display:flex;justify-content:center;gap:9px;flex-wrap:wrap;margin-top:13px;";
  panel.append(sheet,actions);layer.appendChild(panel);document.body.appendChild(layer);
  layer.addEventListener("click",event=>{if(event.target===layer)layer.remove();});
  return {layer,panel,sheet,content,actions};
}

function shoutoutAction(label,onClick,primary=false) {
  const button=document.createElement("button");
  button.type="button";button.textContent=label;
  button.style.cssText=`min-height:40px;padding:9px 17px;border:1px solid ${primary?"#c8a66c":"#7d7180"};border-radius:9px;background:${primary?"#d8bd83":"#39465a"};color:${primary?"#302b34":"#fff8e8"};font-size:13px;font-weight:600;`;
  button.onclick=onClick;return button;
}

async function readShoutoutText() {
  const snapshot=await getDoc(doc(db,SHOUTOUT_COLLECTION,SHOUTOUT_DOCUMENT));
  return snapshot.exists()?String(snapshot.data().text || ""):DEFAULT_SHOUTOUT_TEXT;
}

async function openShoutoutBoard() {
  const ui=createShoutoutModal();
  ui.content.textContent="Đang tải nội dung bảng...";
  try {
    const originalText=await readShoutoutText();
    if(!ui.layer.isConnected)return;
    ui.content.textContent=originalText;
    ui.actions.appendChild(shoutoutAction("Đóng",()=>ui.layer.remove()));
    ui.actions.appendChild(shoutoutAction(isAdmin?"Chỉnh sửa bảng":"Đề xuất chỉnh sửa",()=>openShoutoutEditor(ui,originalText),true));
  } catch(error) {
    console.error("Không tải được bảng xướng tên:",error);
    ui.content.textContent="Không thể tải bảng xướng tên. Hãy kiểm tra quyền đọc publicContent trong Firestore Rules.";
    ui.actions.appendChild(shoutoutAction("Đóng",()=>ui.layer.remove()));
  }
}

async function openShoutoutEditor(ui,originalText) {
  ui.actions.replaceChildren();
  ui.content.replaceChildren();
  const hint=document.createElement("p");
  hint.textContent="Chỉnh sửa trực tiếp đoạn văn bên dưới. Khi gửi, Admin chỉ nhận phần được thêm và phần bị xoá.";
  hint.style.cssText="margin:0 0 10px;font:12px/1.5 Arial,sans-serif;color:#806c4b;text-align:left;";
  const editor=document.createElement("textarea");
  editor.value=originalText;
  editor.placeholder="Nhập đoạn xướng tên của Gió Em...";
  editor.rows=11;
  editor.maxLength=12000;
  editor.style.cssText="display:block;width:100%;min-height:220px;box-sizing:border-box;resize:vertical;padding:13px;border:1px solid #b9a477;border-radius:9px;background:#fffdf5;color:#393246;font:14px/1.7 Georgia,serif;outline:none;";
  ui.content.append(hint,editor);
  ui.actions.appendChild(shoutoutAction("Huỷ",()=>{ui.layer.remove();openShoutoutBoard();}));
  const saveButton=shoutoutAction(isAdmin?"Lưu bảng":"Gửi Admin",async()=>{
    const nextText=editor.value.trim();
    if(nextText===originalText.trim()){
      await showNotice("Chưa có thay đổi","Nội dung bảng vẫn giống như trước.");return;
    }
    if(!nextText){
      const allowEmpty=await showConfirmDialog("Xoá toàn bộ nội dung?","Bảng xướng tên sẽ được lưu thành nội dung trống.","Tiếp tục");
      if(!allowEmpty)return;
    }
    saveButton.disabled=true;
    try{
      if(isAdmin){
        const confirmed=await showConfirmDialog("Lưu bảng xướng tên","Áp dụng trực tiếp nội dung mới cho tất cả người xem?","Lưu bảng");
        if(!confirmed)return;
        await setDoc(doc(db,SHOUTOUT_COLLECTION,SHOUTOUT_DOCUMENT),{text:nextText,updatedAt:serverTimestamp()},{merge:true});
        ui.layer.remove();
        await showNotice("Đã cập nhật","Bảng xướng tên Gió Em đã được cập nhật.");
      }else{
        const diff=diffShoutoutText(originalText,nextText);
        const operation={action:"update_shoutout_board",id:"main",beforeText:originalText,afterText:nextText,additions:diff.additions,deletions:diff.deletions};
        const confirmed=await showConfirmDialog("Gửi đề xuất đến Admin","Admin sẽ chỉ thấy những phần nội dung được thêm hoặc xoá.","Gửi Admin");
        if(!confirmed)return;
        if(!auth.currentUser)throw new Error("Chưa đăng nhập Firebase.");
        const proposal={type:"change",title:"Chỉnh sửa bảng xướng tên Gió Em",data:{operations:[operation]},createdBy:auth.currentUser.uid,createdAt:serverTimestamp(),status:"pending"};
        await addDoc(collection(db,"proposals"),proposal);
        ui.layer.remove();
        showAdminToast("Đề xuất đã được gửi đến Admin.",4000);
        await refreshInboxIndicators();
      }
    }catch(error){
      console.error("Không thể lưu đề xuất bảng xướng tên:",error);
      await showNotice("Không thể lưu thay đổi",error.message || error.code || "Lỗi không xác định.");
    }finally{saveButton.disabled=false;}
  },true);
  ui.actions.appendChild(saveButton);
}

function setUnreadDot(button,unread) {
  if (!button) return;

  let dot = button.querySelector(".inbox-unread-dot");

  if (unread && !dot) {
    dot = document.createElement("span");
    dot.className = "inbox-unread-dot";
    button.appendChild(dot);
  }

  if (!unread && dot) dot.remove();
}

/* Lưu trạng thái đã xem theo UID trên Firestore */
async function getInboxReadData() {
  const uid = auth.currentUser?.uid;
  if (!uid) return {};

  const snapshot = await getDoc(doc(db,"inboxReads",uid));
  return snapshot.exists() ? snapshot.data() : {};
}

async function markInboxRead(type,proposals) {
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  const ref = doc(db,"inboxReads",uid);
  const oldData = await getInboxReadData();
  const field = type==="admin" ? "adminSeenIds" : "votingSeenIds";
  const oldIds = Array.isArray(oldData[field]) ? oldData[field] : [];
  const newIds = [...new Set([...oldIds,...proposals.map(item=>item.id)])];

  await setDoc(ref,{
    [field]:newIds,
    updatedAt:serverTimestamp()
  },{merge:true});
}

async function refreshInboxIndicators() {
  if (!auth.currentUser) return;
  createInboxButtons();

  try {
    const uid = auth.currentUser.uid;
    const readData = await getInboxReadData();

    const [votingSnapshot,pendingSnapshot] = await Promise.all([
      getDocs(query(collection(db,"proposals"),where("status","==","voting"))),
      getDocs(query(collection(db,"proposals"),where("status","==","pending")))
    ]);

    const votingIds = [
      ...votingSnapshot.docs.map(item=>item.id),
      ...pendingSnapshot.docs.map(item=>item.id)
    ];
    const votingSeen = new Set(readData.votingSeenIds || []);

    setUnreadDot(
      inboxButton,
      votingIds.some(id=>!votingSeen.has(id))
    );

    if (isAdmin) {
      const [adminPendingSnapshot,adminVotingSnapshot] = await Promise.all([
        getDocs(query(
          collection(db,"proposals"),
          where("status","==","pending")
        )),
        getDocs(query(
          collection(db,"proposals"),
          where("status","==","voting")
        ))
      ]);

      const adminIds = [
        ...adminPendingSnapshot.docs.map(item=>item.id),
        ...adminVotingSnapshot.docs.map(item=>item.id)
      ];
      const adminSeen = new Set(readData.adminSeenIds || []);

      setUnreadDot(
        adminInboxButton,
        adminIds.some(id=>!adminSeen.has(id))
      );
    }
  } catch (error) {
    console.error("Không cập nhật được hòm thư:",error);
  }
}
function closeInbox() {
  inboxLayer?.remove();
  inboxLayer = null;
  inboxContent = null;
}

function createInboxModal(titleText) {
  closeInbox();
  inboxLayer = document.createElement("div");

  Object.assign(inboxLayer.style,{
    position:"fixed",inset:"0",zIndex:"6000",display:"flex",
    alignItems:"center",justifyContent:"center",padding:"15px",
    background:"rgba(0,0,0,.75)"
  });

  const panel = document.createElement("div");
  Object.assign(panel.style,{
    width:"100%",maxWidth:"480px",maxHeight:"85vh",overflowY:"auto",
    padding:"18px",border:"1px solid #53627a",borderRadius:"15px",
    background:"#29364a",color:"#f4f2ed",boxSizing:"border-box"
  });

  const heading = document.createElement("div");
  Object.assign(heading.style,{
    display:"flex",justifyContent:"space-between",
    alignItems:"center",gap:"12px",marginBottom:"16px"
  });

  const title = document.createElement("h3");
  title.textContent = titleText;
  title.style.margin = "0";

  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "✕";
  close.style.cssText =
    "border:0;border-radius:8px;padding:8px 11px;background:#46546a;color:white;";
  close.onclick = closeInbox;

  inboxContent = document.createElement("div");
  inboxContent.textContent = "Đang tải dữ liệu...";

  heading.append(title,close);
  panel.append(heading,inboxContent);
  inboxLayer.appendChild(panel);
  document.body.appendChild(inboxLayer);

  inboxLayer.addEventListener("click",event=>{
    if (event.target===inboxLayer) closeInbox();
  });

  return inboxContent;
}

function inboxMessage(container,message) {
  if (!container) return;

  container.replaceChildren();

  const text = document.createElement("p");
  text.textContent = message;
  text.style.cssText =
    "padding:15px;text-align:center;color:#b8c5d8;font-size:14px;";

  container.appendChild(text);
}

function createInboxCard(titleText,description) {
  const card = document.createElement("section");

  Object.assign(card.style,{
    padding:"14px",marginBottom:"12px",border:"1px solid #53627a",
    borderRadius:"11px",background:"#202a3a"
  });

  const title = document.createElement("h4");
  title.textContent = titleText;
  title.style.cssText = "margin:0 0 8px;font-size:15px;";

  const body = document.createElement("p");
  body.textContent = description;
  body.style.cssText =
    "margin:0 0 12px;font-size:13px;line-height:1.5;color:#cbd5e1;white-space:pre-line;";

  card.append(title,body);
  return card;
}

function appendProposalImages(card,proposalData) {
  const images = new Map();
  const members = proposalData?.memberDetails || {};

  for (const [memberId,member] of Object.entries(members)) {
    const src = member?.imageData || member?.imageUrl;
    if (src && typeof src==="string") {
      images.set(memberId,{
        src,
        label:member.stageName || member.realName || "Thành viên"
      });
    }
  }

  for (const operation of proposalData?.operations || []) {
    const data = operation.data || {};
    const changes = operation.changes || {};
    const before = operation.before || {};
    const src = data.imageData || data.imageUrl ||
      changes.imageData || changes.imageUrl ||
      before.imageData || before.imageUrl;
    if (src && typeof src==="string") {
      images.set(operation.id,{
        src,
        label:data.stageName || data.realName ||
          before.stageName || before.realName || operation.id || "Thành viên"
      });
    }
  }

  if (!images.size) return;

  const section = document.createElement("div");
  section.style.cssText =
    "display:flex;flex-wrap:wrap;gap:10px;margin:4px 0 12px;";

  for (const item of images.values()) {
    const figure = document.createElement("figure");
    figure.style.cssText = "width:88px;margin:0;text-align:center;";
    const image = document.createElement("img");
    image.src = item.src;
    image.alt = `Ảnh đại diện ${item.label}`;
    image.loading = "lazy";
    image.style.cssText =
      "display:block;width:88px;height:88px;object-fit:cover;border-radius:10px;border:1px solid #53627a;background:#29364a;";
    const caption = document.createElement("figcaption");
    caption.textContent = item.label;
    caption.style.cssText =
      "margin-top:5px;font-size:11px;line-height:1.3;color:#cbd5e1;overflow-wrap:anywhere;";
    figure.append(image,caption);
    section.appendChild(figure);
  }

  card.appendChild(section);
}

/* Đổi tên hàm để không trùng biến inboxButton */
function createInboxActionButton(label,action,color="#536782") {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.style.cssText =
    `padding:9px 12px;border:0;border-radius:8px;background:${color};color:white;font-size:13px;`;
  button.addEventListener("click",action);
  return button;
}

function inboxActions(card,buttons) {
  const row = document.createElement("div");
  row.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;";

  buttons.forEach(button=>row.appendChild(button));
  card.appendChild(row);
}

function proposalMemberName(memberId,memberDetails) {
  const member = memberDetails?.[memberId];
  return member?.stageName || member?.realName || memberId || "Chưa rõ";
}

function formatProposalTitle(data) {
  if (!Array.isArray(data?.operations)) return "Đề xuất cập nhật gia phả";
  const operations = data.operations;
  if (operations.length===1) {
    const op = operations[0];
    const details = data.memberDetails || {};
    if (op.action==="add_member") return `Thêm thành viên: ${op.data?.stageName || op.data?.realName || op.id}`;
    if (op.action==="update_member") {
      const member = details[op.id] || op.before || {};
      return `Sửa thông tin: ${member.stageName || member.realName || op.id}`;
    }
    if (op.action==="delete_member") return `Xoá thành viên: ${proposalMemberName(op.id,details)}`;
    if (op.action==="add_relation" || op.action==="delete_relation" || op.action==="update_relation") {
      const relation = op.data || op.before || {};
      const a = proposalMemberName(relation.memberA,details);
      const b = proposalMemberName(relation.memberB,details);
      const role = relation.customLabel || relationTypeLabel(relation.relationType);
      return `${op.action==="add_relation" ? "Thêm" : op.action==="delete_relation" ? "Xoá" : "Đổi tên"} quan hệ: ${a} – ${role} – ${b}`;
    }
    if (op.action==="add_season") return `Thêm mùa: ${op.data?.name || op.id}`;
    if (op.action==="update_shoutout_board") return "Chỉnh sửa bảng xướng tên Gió Em";
    if (op.action==="add_group") return `Thêm nhóm: ${op.data?.name || op.id}`;
    if (op.action==="update_group") return `Sửa nhóm: ${op.before?.name || op.id}`;
    if (op.action==="delete_group") return `Xoá nhóm: ${op.before?.name || op.id}`;
  }
  return `Đề xuất gồm ${operations.length} thay đổi`;
}

function relationTypeLabel(type) {
  return relationTypes.find(item=>item.id===type)?.label || type || "Chưa rõ vai trò";
}

function proposalValue(value,key,emptyLabel="Chưa cập nhật") {
  if (key==="imageData" || key==="imageUrl") return value ? "Có ảnh đại diện" : "Không có ảnh";
  if (key==="positionX" || key==="positionY" || key==="positionZ") return null;
  if (value===undefined || value===null) return "Chưa cập nhật";
  if (value==="") return emptyLabel;
  if (typeof value==="object") return JSON.stringify(value);
  return String(value);
}

function formatProposalData(data) {
  if (!data || !Array.isArray(data.operations)) {
    return "Đề xuất không đúng định dạng hoặc không có nội dung.";
  }

  const members = data.memberDetails || {};
  return data.operations.map((operation,index)=>{
    const d = operation.data || {};
    switch (operation.action) {
      case "update_shoutout_board": {
        const additions = Array.isArray(operation.additions) ? operation.additions : [];
        const deletions = Array.isArray(operation.deletions) ? operation.deletions : [];
        const sections = [];
        if (additions.length) sections.push(`NỘI DUNG ĐƯỢC THÊM\n${additions.map(value=>`+ ${value}`).join("\n")}`);
        if (deletions.length) sections.push(`NỘI DUNG BỊ XOÁ\n${deletions.map(value=>`− ${value}`).join("\n")}`);
        return sections.join("\n\n") || "Không xác định được phần nội dung thay đổi.";
      }

      case "add_season":
        return `THÊM MÙA\nTên mùa: ${d.name || operation.id}\nThứ tự: ${d.order ?? d.index ?? "Chưa xác định"}`;

      case "add_group":
        return `THÊM NHÓM: ${d.name || operation.id}\nMàu đường bao: ${d.color || GROUP_OUTLINE_COLORS[0]}\nThành viên: ${(d.memberIds || []).map(id=>proposalMemberName(id,members)).join(", ")}`;
      case "update_group": {
        const before=operation.before || {}; const changes=operation.changes || {};
        return `SỬA NHÓM: ${before.name || operation.id}\nTên: ${before.name || ""} → ${changes.name ?? before.name}\nMàu đường bao: ${before.color || GROUP_OUTLINE_COLORS[0]} → ${changes.color ?? before.color ?? GROUP_OUTLINE_COLORS[0]}\nThành viên: ${(changes.memberIds || before.memberIds || []).map(id=>proposalMemberName(id,members)).join(", ")}`;
      }
      case "delete_group":
        return `XOÁ NHÓM: ${operation.before?.name || operation.id}\nThành viên: ${(operation.before?.memberIds || []).map(id=>proposalMemberName(id,members)).join(", ")}`;

      case "add_member":
        return [
          `THÊM THÀNH VIÊN: ${d.stageName || d.realName || operation.id}`,
          `Nghệ danh: ${d.stageName || "Chưa cập nhật"}`,
          `Tên thật: ${d.realName || "Chưa cập nhật"}`,
          `Ngày sinh: ${d.birthDate || "Chưa cập nhật"}`,
          `Giới thiệu: ${d.introduction || "Chưa có giới thiệu"}`,
          `Mùa/nhóm: ${d.seasonName || "Chưa xác định"}`,
          `Ảnh đại diện: ${d.imageData || d.imageUrl ? "Có ảnh đính kèm" : "Không có ảnh"}`
        ].join("\n");

      case "update_member": {
        const before = operation.before || {};
        const changes = operation.changes || {};
        const name = proposalMemberName(operation.id,{
          ...members,[operation.id]:before
        });
        const lines = [`SỬA THÔNG TIN THÀNH VIÊN: ${name}`];
        for (const [key,value] of Object.entries(changes)) {
          if (["positionX","positionY","positionZ"].includes(key)) continue;
          const labels = {stageName:"Nghệ danh",realName:"Tên thật",birthDate:"Ngày sinh",introduction:"Giới thiệu",seasonName:"Mùa/nhóm",imageData:"Ảnh đại diện",imageUrl:"Ảnh đại diện"};
          const label = labels[key] || key;
          const afterEmptyLabel = value==="" ? "Đã xoá nội dung" : "Chưa cập nhật";
          lines.push(`${label}\n  Trước: ${proposalValue(before[key],key)}\n  Sau: ${proposalValue(value,key,afterEmptyLabel)}`);
        }
        return lines.join("\n");
      }

      case "delete_member": {
        const member = members[operation.id] || {};
        return `XOÁ THÀNH VIÊN: ${proposalMemberName(operation.id,members)}\nNghệ danh: ${member.stageName || "Chưa cập nhật"}\nTên thật: ${member.realName || "Chưa cập nhật"}\nNgày sinh: ${member.birthDate || "Chưa cập nhật"}\nGiới thiệu: ${member.introduction || "Chưa có giới thiệu"}\nMùa/nhóm: ${member.seasonName || "Chưa xác định"}`;
      }

      case "update_relation": {
        const beforeName = operation.before?.coupleName || "Chưa đặt tên";
        const afterName = operation.changes?.coupleName ?? beforeName;
        const a = proposalMemberName(operation.before?.memberA,members);
        const b = proposalMemberName(operation.before?.memberB,members);
        return `ĐỔI TÊN COUPLE\nCặp thành viên: ${a} × ${b}\nTên trước: ${beforeName}\nTên sau: ${afterName || "Đã xoá tên couple"}\nLoại quan hệ: ${relationTypeLabel(operation.before?.relationType)}`;
      }

      case "add_relation":
      case "delete_relation": {
        const a = proposalMemberName(d.memberA,members);
        const b = proposalMemberName(d.memberB,members);
        const role = d.customLabel || relationTypeLabel(d.relationType);
        const description = d.directed || d.relationType==="other"
          ? `${a} là ${role} của ${b}`
          : `${a} và ${b} có quan hệ ${role}`;
        return `${operation.action==="add_relation" ? "THÊM QUAN HỆ" : "XOÁ QUAN HỆ"}\n${description}\nThành viên A: ${a}\nThành viên B: ${b}\nVai trò: ${role}\nTên couple: ${d.coupleName || "Chưa đặt tên"}\nLoại quan hệ: ${relationTypeLabel(d.relationType)}`;
      }

      default:
        return `Thay đổi ${index+1}: ${operation.action || "Không xác định"}`;
    }
  }).join("\n\n────────────────\n\n");
}
/* Truy vấn theo status để phù hợp Firestore Rules */
async function getProposalList(status) {
  const snapshot = await getDocs(query(
    collection(db,"proposals"),
    where("status","==",status)
  ));

  return snapshot.docs
    .map(item=>({id:item.id,...item.data()}))
    .sort((a,b)=>(b.createdAt?.seconds || 0)-(a.createdAt?.seconds || 0));
}

async function openInbox(type) {
  if (type==="admin" && !isAdmin) return;

  const content = createInboxModal(
    type==="admin" ? "Hòm thư Admin" : "Hòm thư bảng vote"
  );

  if (type==="admin") await showAdminInbox(content);
  else await showPublicInbox(content);
}

async function showPublicInbox(content) {
  try {
    const [votingProposals,pendingProposals] = await Promise.all([
      getProposalList("voting"),
      getProposalList("pending")
    ]);
    if (!content || !inboxLayer) return;

    await markInboxRead("voting",[...votingProposals,...pendingProposals]);
    setUnreadDot(inboxButton,false);
    content.replaceChildren();

    const addSectionHeading = (label)=>{
      const heading=document.createElement("h4");
      heading.textContent=label;
      heading.style.cssText="margin:4px 0 12px;font-size:15px;color:#f4f2ed;";
      content.appendChild(heading);
    };
    const addDivider = ()=>{
      const divider=document.createElement("hr");
      divider.style.cssText="border:0;border-top:1px solid #718096;margin:20px 0;";
      content.appendChild(divider);
    };

    addSectionHeading("BẢNG VOTE ĐANG MỞ");
    if (!votingProposals.length) {
      const empty=document.createElement("p");
      empty.textContent="Hiện chưa có đề xuất nào được Admin đưa ra bảng vote.";
      empty.style.cssText="font-size:13px;color:#b8c5d8;margin:0 0 12px;";
      content.appendChild(empty);
    }

    for (const proposal of votingProposals) {
      if (!inboxLayer) return;
      const votesSnapshot=await getDocs(
        collection(db,"proposals",proposal.id,"votes")
      );
      const votes=votesSnapshot.docs.map(item=>item.data());
      const yesCount=votes.filter(vote=>vote.choice==="yes").length;
      const noCount=votes.filter(vote=>vote.choice==="no").length;
      const myVote=votes.some(vote=>vote.voterUid===auth.currentUser?.uid);
      const card=createInboxCard(
        proposal.title || "Đề xuất gia phả",
        formatProposalData(proposal.data)
      );
      appendProposalImages(card,proposal.data);
      const creator=document.createElement("p");
      creator.textContent=`Người gửi: ${proposal.createdBy===auth.currentUser?.uid ? "Bạn" : "Thành viên khác"}`;
      creator.style.cssText="font-size:12px;color:#aebbd0;";
      card.appendChild(creator);
      const count=document.createElement("p");
      count.textContent=`Đồng ý: ${yesCount} · Không đồng ý: ${noCount}`;
      count.style.cssText="font-size:13px;color:#78EFFF;";
      card.appendChild(count);

      if (proposal.createdBy===auth.currentUser?.uid) {
        const note=document.createElement("p");
        note.textContent="Bạn đã gửi đề xuất này nên không thể tự bỏ phiếu.";
        note.style.cssText="font-size:12px;color:#d6bd86;";
        card.appendChild(note);
      } else if (myVote) {
        const note=document.createElement("p");
        note.textContent="Bạn đã bỏ phiếu. Không thể thay đổi lựa chọn.";
        note.style.cssText="font-size:12px;color:#aebbd0;";
        card.appendChild(note);
      } else {
        inboxActions(card,[
          createInboxActionButton("Đồng ý",()=>castVote(proposal.id,"yes"),"#247c68"),
          createInboxActionButton("Không đồng ý",()=>castVote(proposal.id,"no"),"#9a4b59")
        ]);
      }
      content.appendChild(card);
    }

    addDivider();
    addSectionHeading("ĐỀ XUẤT ĐÃ GỬI ADMIN · CHỜ DUYỆT");
    if (!pendingProposals.length) {
      const empty=document.createElement("p");
      empty.textContent="Hiện không có đề xuất nào đang chờ Admin duyệt.";
      empty.style.cssText="font-size:13px;color:#b8c5d8;margin:0;";
      content.appendChild(empty);
    }
    for (const proposal of pendingProposals) {
      const card=createInboxCard(
        proposal.title || "Đề xuất gia phả",
        formatProposalData(proposal.data)
      );
      appendProposalImages(card,proposal.data);
      const creator=document.createElement("p");
      creator.textContent=`Người gửi: ${proposal.createdBy===auth.currentUser?.uid ? "Bạn" : "Thành viên khác"}`;
      creator.style.cssText="font-size:12px;color:#aebbd0;margin-bottom:6px;";
      card.appendChild(creator);
      const status=document.createElement("p");
      status.textContent="Trạng thái: Đã gửi Admin · Đang chờ xem xét";
      status.style.cssText="font-size:12px;color:#d6c3ed;margin:0;";
      card.appendChild(status);
      content.appendChild(card);
    }

    await refreshInboxIndicators();
  } catch (error) {
    console.error(error);
    inboxMessage(content,"Không thể tải hòm thư. Hãy kiểm tra kết nối và quyền truy cập.");
  }
}
async function castVote(proposalId,choice) {
  const confirmed = await showConfirmDialog(
    "Xác nhận bỏ phiếu",
    "Mỗi tài khoản chỉ được bỏ phiếu một lần và không thể thay đổi lựa chọn.",
    "Bỏ phiếu"
  );

  if (!confirmed) return;

  try {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error("Chưa đăng nhập.");

    const proposalRef = doc(db,"proposals",proposalId);
    const proposalSnapshot = await getDoc(proposalRef);

    if (!proposalSnapshot.exists()) {
      throw new Error("Đề xuất không còn tồn tại.");
    }

    const proposal = proposalSnapshot.data();

    if (proposal.status!=="voting") {
      throw new Error("Đề xuất này không còn nhận phiếu.");
    }

    if (proposal.createdBy===uid) {
      throw new Error("Người gửi không được tự bỏ phiếu.");
    }

    const voteRef = doc(db,"proposals",proposalId,"votes",uid);
    const existingVote = await getDoc(voteRef);

    if (existingVote.exists()) {
      throw new Error("Tài khoản này đã bỏ phiếu rồi.");
    }

    await setDoc(voteRef,{
      choice,
      voterUid:uid,
      createdAt:serverTimestamp()
    });

    await showNotice(
      "Đã ghi nhận",
      "Phiếu của bạn đã được ghi nhận và không thể thay đổi."
    );

    if (inboxLayer) await openInbox("voting");
    await refreshInboxIndicators();

  } catch (error) {
    console.error(error);

    await showNotice(
      "Không thể bỏ phiếu",
      error.message || error.code || "Có lỗi xảy ra."
    );
  }
}

async function showAdminInbox(content) {
  if (!isAdmin) return;

  try {
    const [pendingProposals,votingProposals] = await Promise.all([
      getProposalList("pending"),
      getProposalList("voting")
    ]);
    const proposals = [...pendingProposals,...votingProposals]
      .sort((a,b)=>(b.createdAt?.seconds || 0)-(a.createdAt?.seconds || 0));

    if (!content || !inboxLayer) return;

    await markInboxRead("admin",proposals);
    setUnreadDot(adminInboxButton,false);

    if (!proposals.length) {
      inboxMessage(content,"Hiện không có đề xuất nào chờ Admin duyệt.");
      await refreshInboxIndicators();
      return;
    }

    content.replaceChildren();

    for (const proposal of proposals) {
      const isVoting = proposal.status==="voting";
      const card = createInboxCard(
        proposal.title || "Đề xuất gia phả",
        formatProposalData(proposal.data)
      );
      appendProposalImages(card,proposal.data);

      const status = document.createElement("p");
      status.textContent = isVoting
        ? "Trạng thái: Đang mở bảng vote · Chờ Admin quyết định cuối cùng"
        : "Trạng thái: Chờ Admin xem xét";
      status.style.cssText = "font-size:12px;color:#d6c3ed;";
      card.appendChild(status);

      const creator = document.createElement("p");
      creator.textContent = `Mã người gửi: ${proposal.createdBy || "Không rõ"}`;
      creator.style.cssText = "font-size:11px;color:#aebbd0;";
      card.appendChild(creator);

      if (isVoting) {
        const votesSnapshot = await getDocs(
          collection(db,"proposals",proposal.id,"votes")
        );
        const votes = votesSnapshot.docs.map(item=>item.data());
        const yesCount = votes.filter(vote=>vote.choice==="yes").length;
        const noCount = votes.filter(vote=>vote.choice==="no").length;

        const count = document.createElement("p");
        count.textContent = `Kết quả hiện tại — Đồng ý: ${yesCount} · Không đồng ý: ${noCount}`;
        count.style.cssText = "font-size:13px;color:#78EFFF;";
        card.appendChild(count);
      }

      const actions = isVoting
        ? [
            createInboxActionButton(
              "Đồng ý",
              ()=>handleAdminProposal(proposal,"approve"),
              "#247c68"
            ),
            createInboxActionButton(
              "Không đồng ý",
              ()=>handleAdminProposal(proposal,"reject"),
              "#9a4b59"
            )
          ]
        : [
            createInboxActionButton(
              "Đồng ý",
              ()=>handleAdminProposal(proposal,"approve"),
              "#247c68"
            ),
            createInboxActionButton(
              "Không đồng ý",
              ()=>handleAdminProposal(proposal,"reject"),
              "#9a4b59"
            ),
            createInboxActionButton(
              "Gửi bảng vote",
              ()=>handleAdminProposal(proposal,"vote"),
              "#536782"
            )
          ];

      inboxActions(card,actions);
      content.appendChild(card);
    }

    await refreshInboxIndicators();

  } catch (error) {
    console.error(error);
    inboxMessage(content,"Không thể tải hòm thư Admin.");
  }
}

async function handleAdminProposal(proposal,action) {
  if (!isAdmin) return;

  const labels = {
    approve:"Đồng ý",
    reject:"Không đồng ý",
    vote:"Gửi bảng vote"
  };

  const messages = {
    approve:"Bạn có chắc chắn muốn duyệt và áp dụng các thay đổi trong đề xuất này không?",
    reject:"Bạn có chắc chắn muốn từ chối đề xuất này không?",
    vote:"Bạn có muốn chuyển đề xuất này sang bảng bình chọn công khai không?"
  };

  const confirmed = await showConfirmDialog(
    labels[action],
    messages[action],
    "Xác nhận"
  );

  if (!confirmed) return;

  try {
    const proposalRef = doc(db,"proposals",proposal.id);
    const latest = await getDoc(proposalRef);

    if (!latest.exists()) {
      throw new Error("Đề xuất không còn tồn tại.");
    }

    const currentStatus = latest.data().status;
    const canFinalize = action==="approve" || action==="reject";

    if (
      (action==="vote" && currentStatus!=="pending") ||
      (canFinalize && !["pending","voting"].includes(currentStatus))
    ) {
      throw new Error("Đề xuất này đã được xử lý hoặc không còn hợp lệ.");
    }

    if (action==="approve") {
      const operations = latest.data().data?.operations;

      if (!Array.isArray(operations)) {
        throw new Error("Đề xuất không có danh sách thay đổi hợp lệ.");
      }

      await applyOperations(operations);

      await setDoc(
        proposalRef,
        {status:"approved"},
        {merge:true}
      );

      await loadDatabase();

    } else if (action==="reject") {
      await setDoc(
        proposalRef,
        {status:"rejected"},
        {merge:true}
      );

    } else if (action==="vote") {
      await setDoc(
        proposalRef,
        {status:"voting"},
        {merge:true}
      );
    }

    await showNotice(
      "Hoàn tất",
      action==="approve"
        ? "Đã duyệt và áp dụng đề xuất."
        : action==="reject"
          ? "Đã từ chối đề xuất."
          : "Đã chuyển đề xuất sang bảng vote."
    );

    await refreshInboxIndicators();

    if (inboxLayer) await openInbox("admin");

  } catch (error) {
    console.error(error);

    await showNotice(
      "Không thể xử lý",
      error.message || error.code || "Có lỗi xảy ra."
    );
  }
}
createInboxButtons();
updateAdminUI(auth.currentUser);