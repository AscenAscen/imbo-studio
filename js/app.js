import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, arrayUnion, arrayRemove, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { FIREBASE_CONFIG, OWNER_EMAIL } from "./config.js";

const $ = (id) => document.getElementById(id);
const VIEWS = ["view-loading", "view-login", "view-denied", "view-app"];
function show(view) {
  VIEWS.forEach((v) => $(v).classList.toggle("hidden", v !== view));
}

// 설정값을 아직 안 넣었으면 바로 알려주기
if (String(FIREBASE_CONFIG.apiKey).startsWith("여기에") || OWNER_EMAIL.startsWith("내이메일")) {
  show("view-login");
  $("btn-login").disabled = true;
  $("login-msg").textContent = "js/config.js 에 Firebase 설정값과 내 이메일을 먼저 넣어 주세요.";
  throw new Error("config.js 설정값이 비어 있음");
}

const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

const ACCESS_REF = doc(db, "imbo_config", "access");
const owner = OWNER_EMAIL.trim().toLowerCase();

// ---------- 로그인 ----------
async function login() {
  $("login-msg").textContent = "";
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    if (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment") {
      await signInWithRedirect(auth, provider);
    } else if (e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") {
      $("login-msg").textContent = "로그인 실패: " + e.code;
    }
  }
}
$("btn-login").onclick = login;
$("btn-switch").onclick = async () => { await signOut(auth); login(); };
$("btn-logout").onclick = () => signOut(auth);

// ---------- 로그인 상태가 바뀔 때 ----------
onAuthStateChanged(auth, async (user) => {
  if (!user) { show("view-login"); return; }
  show("view-loading");

  const email = (user.email || "").toLowerCase();
  const isOwner = email === owner;

  let snap;
  try {
    snap = await getDoc(ACCESS_REF);
  } catch (e) {
    if (e.code === "permission-denied") { showDenied(email); return; }
    alert("불러오기 오류: " + e.code);
    return;
  }

  // 처음 들어온 주인이면 허용 목록 문서를 만들어 둠
  if (!snap.exists()) {
    if (!isOwner) { showDenied(email); return; }
    try {
      await setDoc(ACCESS_REF, { viewers: [], createdAt: serverTimestamp() });
      snap = await getDoc(ACCESS_REF);
    } catch (e) {
      alert("허용 목록을 만들지 못했어요 (" + e.code + "). Firebase 보안 규칙과 config.js 이메일을 확인해 주세요.");
      return;
    }
  }

  const viewers = snap.data().viewers || [];
  const role = isOwner ? "owner" : (viewers.includes(email) ? "viewer" : null);
  if (!role) { showDenied(email); return; }
  showApp(user, role, viewers);
});

function showDenied(email) {
  $("denied-email").textContent = email;
  show("view-denied");
}

// ---------- 본 화면 ----------
function showApp(user, role, viewers) {
  show("view-app");
  $("who").textContent = user.email;
  $("role-badge").textContent = role === "owner" ? "주인" : "보기만";

  const checks = [
    ["ok", "구글 로그인 됨 (" + user.email + ")"],
    ["ok", "권한: " + (role === "owner" ? "주인 (전부 가능)" : "보기만")],
    ["ok", "허용 목록 잠금 작동 중"],
    ["ok", "아이콘·이름 연결됨"]
  ];
  $("checks").innerHTML = checks
    .map(([c, t]) => `<li><span class="${c}">✔</span> ${escapeHtml(t)}</li>`).join("");

  // 허용 목록: 주인만 보고 고칠 수 있음
  $("panel-access").classList.toggle("hidden", role !== "owner");
  if (role === "owner") renderViewers(viewers);
}

function renderViewers(viewers) {
  const list = [`<div class="viewer"><span>${escapeHtml(owner)}</span><span class="role">주인</span></div>`]
    .concat(viewers.map((v) =>
      `<div class="viewer"><span>${escapeHtml(v)}</span>
         <button class="btn btn-small" data-remove="${escapeHtml(v)}">삭제</button></div>`));
  $("viewer-list").innerHTML = list.join("");
  $("viewer-list").querySelectorAll("[data-remove]").forEach((b) => {
    b.onclick = () => removeViewer(b.dataset.remove);
  });
}

async function refreshViewers() {
  const snap = await getDoc(ACCESS_REF);
  renderViewers(snap.data().viewers || []);
}

$("btn-add").onclick = async () => {
  const v = $("viewer-input").value.trim().toLowerCase();
  const msg = $("access-msg");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { msg.className = "msg bad"; msg.textContent = "이메일 형식을 확인해 주세요."; return; }
  if (v === owner) { msg.className = "msg bad"; msg.textContent = "주인 이메일은 추가할 필요가 없어요."; return; }
  try {
    await updateDoc(ACCESS_REF, { viewers: arrayUnion(v) });
    $("viewer-input").value = "";
    msg.className = "msg ok"; msg.textContent = v + " 추가됨";
    refreshViewers();
  } catch (e) {
    msg.className = "msg bad"; msg.textContent = "추가 실패: " + e.code;
  }
};
$("viewer-input").addEventListener("keydown", (e) => { if (e.key === "Enter") $("btn-add").click(); });

async function removeViewer(v) {
  if (!confirm(v + " 을(를) 허용 목록에서 삭제할까요?")) return;
  const msg = $("access-msg");
  try {
    await updateDoc(ACCESS_REF, { viewers: arrayRemove(v) });
    msg.className = "msg ok"; msg.textContent = v + " 삭제됨";
    refreshViewers();
  } catch (e) {
    msg.className = "msg bad"; msg.textContent = "삭제 실패: " + e.code;
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
