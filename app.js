// =========================================================================
// 1. CẤU HÌNH FIREBASE REALTIME DATABASE (MIỄN PHÍ)
// =========================================================================
const firebaseConfig = {
  apiKey: "AIzaSyBkwL4jlOhOLhfzWF94kUen8a4VKh8tLV0",
  authDomain: "project-507e62c2-d307-43c2-93e.firebaseapp.com",
  databaseURL: "https://project-507e62c2-d307-43c2-93e-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "project-507e62c2-d307-43c2-93e",
  storageBucket: "project-507e62c2-d307-43c2-93e.firebasestorage.app",
  messagingSenderId: "231588778767",
  appId: "1:231588778767:web:bfacda8274d6746c6ae47a",
  measurementId: "G-YKHJZ1FYZS"
};

let db = null;
try {
  if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
  }
  db = firebase.database();
} catch (err) {
  console.warn("Lỗi khởi tạo Firebase:", err);
}

// =========================================================================
// 2. BỘ BÀI & LUẬT CATTE
// =========================================================================
const SUITS = ["♠", "♣", "♦", "♥"];
const RANKS = [
  { label: "2", val: 2 }, { label: "3", val: 3 }, { label: "4", val: 4 },
  { label: "5", val: 5 }, { label: "6", val: 6 }, { label: "7", val: 7 },
  { label: "8", val: 8 }, { label: "9", val: 9 }, { label: "10", val: 10 },
  { label: "J", val: 11 }, { label: "Q", val: 12 }, { label: "K", val: 13 },
  { label: "A", val: 14 }
];

let lobbyMode = "CREATE"; // "CREATE" | "JOIN"
let myUid = "u_" + Math.random().toString(36).slice(2, 9);
let roomRef = null;
let roomState = null;
let selectedIndex = null;

// --- CHUYỂN TAB TẠO PHÒNG / VÀO PHÒNG ---
const tabCreate = document.getElementById("tab-create");
const tabJoin = document.getElementById("tab-join");
const createOnlyFields = document.getElementById("create-only-fields");
const btnSubmitLobby = document.getElementById("btn-submit-lobby");
const myNameInput = document.getElementById("my-name");

function setLobbyMode(mode) {
  lobbyMode = mode;
  const isCreate = mode === "CREATE";
  tabCreate.classList.toggle("btn-gold", isCreate);
  tabCreate.classList.toggle("btn-dark", !isCreate);
  tabJoin.classList.toggle("btn-gold", !isCreate);
  tabJoin.classList.toggle("btn-dark", isCreate);
  createOnlyFields.classList.toggle("hidden", !isCreate);
  btnSubmitLobby.textContent = isCreate ? "Tạo Phòng Real-time" : "Vào Phòng Ngay";
  if (!isCreate && myNameInput.value === "Chủ Phòng") {
    myNameInput.value = "Người Chơi";
  }
}

tabCreate.addEventListener("click", () => setLobbyMode("CREATE"));
tabJoin.addEventListener("click", () => setLobbyMode("JOIN"));

// --- SỰ KIỆN NÚT TRÊN BÀN ---
btnSubmitLobby.addEventListener("click", handleLobbySubmit);
document.getElementById("btn-leave-room").addEventListener("click", leaveRoom);
document.getElementById("btn-modal-leave").addEventListener("click", leaveRoom);
document.getElementById("btn-start-hand").addEventListener("click", startHand);
document.getElementById("btn-play-card").addEventListener("click", () => act("PLAY"));
document.getElementById("btn-fold-card").addEventListener("click", () => act("FOLD"));
document.getElementById("btn-restart-zero").addEventListener("click", restartFromZero);
document.getElementById("btn-open-rank").addEventListener("click", () => {
  document.getElementById("rank-sidebar").classList.toggle("hide-mobile");
});

function showScreen(id) {
  document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
  document.getElementById(id).classList.add("active");
}

function makeDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${rank.label}${suit}`,
        label: rank.label,
        val: rank.val,
        suit,
        color: (suit === "♥" || suit === "♦") ? "red" : "black"
      });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function getInstantWin(hand) {
  if (!Array.isArray(hand) || !hand.length) return null;
  const rCount = {};
  const sCount = {};
  let smallCount = 0;
  hand.forEach(c => {
    if (!c) return;
    rCount[c.val] = (rCount[c.val] || 0) + 1;
    sCount[c.suit] = (sCount[c.suit] || 0) + 1;
    if (Number(c.val) < 6) smallCount++;
  });
  if (Object.values(rCount).includes(4)) return "Tứ Quý";
  if (Object.values(sCount).includes(6)) return "Đồng Hoa (6 lá cùng chất)";
  if (smallCount >= 5) return "5 lá nhỏ hơn 6";
  return null;
}

function normalizeState(raw) {
  if (!raw) return null;
  const playersObj = raw.players && typeof raw.players === "object" ? raw.players : {};
  const rawOrder = Array.isArray(raw.playerOrder)
    ? raw.playerOrder
    : (raw.playerOrder && typeof raw.playerOrder === "object"
      ? Object.values(raw.playerOrder)
      : Object.keys(playersObj));

  const seen = new Set();
  const order = [];
  rawOrder.forEach(uid => {
    if (uid && playersObj[uid] && !seen.has(uid)) {
      seen.add(uid);
      order.push(uid);
    }
  });
  Object.keys(playersObj).forEach(uid => {
    if (!seen.has(uid)) {
      seen.add(uid);
