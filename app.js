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
let selectedCardId = null;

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
        val: Number(rank.val),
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

function toArraySafe(val) {
  if (Array.isArray(val)) return val.filter(Boolean);
  if (val && typeof val === "object") return Object.values(val).filter(Boolean);
  return [];
}

function normalizeState(raw) {
  if (!raw) return null;
  const playersObj = raw.players && typeof raw.players === "object" ? raw.players : {};
  const rawOrder = toArraySafe(raw.playerOrder);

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
      order.push(uid);
    }
  });

  const players = order.map(uid => {
    const p = playersObj[uid] || {};
    const history = toArraySafe(p.history);
    const foldCount = history.filter(h => h.kind === "FOLD").length;
    const hand = toArraySafe(p.hand).map(c => ({
      ...c,
      id: c.id || `${c.label}${c.suit}`,
      val: Number(c.val || 0)
    }));
    return {
      ...p,
      uid,
      name: p.name || "Người Chơi",
      hand,
      history,
      tungCards: toArraySafe(p.tungCards),
      foldCount,
      score: Number(p.score || 0),
      tung: Number(p.tung || 0),
      isDead: Boolean(p.isDead)
    };
  });

  const rawTurn = Number(raw.turnIdx);
  const safeTurnIdx = players.length
    ? (Number.isFinite(rawTurn) && rawTurn >= 0 ? rawTurn % players.length : 0)
    : 0;

  return {
    ...raw,
    players,
    playerOrder: order,
    round: Number(raw.round || 0),
    handNumber: Number(raw.handNumber || 0),
    targetScore: Number(raw.targetScore || 30),
    maxPlayers: Number(raw.maxPlayers || 8),
    turnIdx: safeTurnIdx,
    highestIdx: raw.highestIdx === null || raw.highestIdx === undefined ? null : Number(raw.highestIdx),
    chungIdx: raw.chungIdx === null || raw.chungIdx === undefined ? null : Number(raw.chungIdx),
    tablePlays: toArraySafe(raw.tablePlays)
  };
}

// =========================================================================
// 3. TẠO PHÒNG / VÀO PHÒNG REAL-TIME
// =========================================================================
async function handleLobbySubmit() {
  const errEl = document.getElementById("lobby-error");
  const roomCode = (document.getElementById("room-code").value || "").trim().toUpperCase();
  const myName = (myNameInput.value || "").trim();

  if (!db) {
    errEl.textContent = "Chưa kết nối được Firebase Realtime Database.";
    return;
  }
  if (!roomCode) {
    errEl.textContent = "Vui lòng nhập mã phòng.";
    return;
  }
  if (!myName) {
    errEl.textContent = "Vui lòng nhập tên hiển thị.";
    return;
  }

  errEl.textContent = "Đang kết nối phòng...";
  roomRef = db.ref(`catte_v2_rooms/${roomCode}`);

  try {
    const snap = await roomRef.once("value");
    const existing = snap.val();

    if (lobbyMode === "CREATE") {
      const maxPlayers = Math.min(8, Math.max(2, Number(document.getElementById("max-players").value) || 4));
      const targetScore = Math.max(5, Number(document.getElementById("target-score").value) || 30);

      const hostData = {
        uid: myUid,
        name: myName,
        isHost: true,
        score: 0,
        hand: [],
        history: [],
        tungCards: [],
        tung: 0,
        isDead: false
      };

      const meRef = roomRef.child(`players/${myUid}`);
      await meRef.set(hostData);
      await meRef.onDisconnect().remove();

      await roomRef.set({
        roomCode,
        hostUid: myUid,
        maxPlayers,
        targetScore,
        handNumber: 0,
        round: 0,
        phase: "WAITING",
        turnIdx: 0,
        leadSuit: null,
        highestCard: null,
        highestIdx: null,
        chungIdx: null,
        tablePlays: [],
        playerOrder: [myUid],
        players: { [myUid]: hostData },
        banner: `Phòng ${roomCode} đã tạo! Chờ bạn bè vào (tối đa ${maxPlayers} người) rồi bấm Chia Bài.`
      });
    } else {
      if (!existing) {
        errEl.textContent = `Không tìm thấy phòng "${roomCode}". Hãy kiểm tra mã hoặc bấm Tạo Phòng Mới.`;
        return;
      }
      const curPlayers = existing.players || {};
      const curCount = Object.keys(curPlayers).length;
      const limit = Number(existing.maxPlayers || 8);

      if (curCount >= limit && !curPlayers[myUid]) {
        errEl.textContent = `Phòng đã đủ ${limit} người chơi.`;
        return;
      }

      const memberData = {
        uid: myUid,
        name: myName,
        isHost: existing.hostUid === myUid,
        score: 0,
        hand: [],
        history: [],
        tungCards: [],
        tung: 0,
        isDead: false
      };

      const meRef = roomRef.child(`players/${myUid}`);
      await meRef.set(memberData);
      await meRef.onDisconnect().remove();

      const rawOrder = toArraySafe(existing.playerOrder);
      const baseOrder = rawOrder.length ? rawOrder : Object.keys(curPlayers);
      const nextOrder = [...baseOrder];
      if (!nextOrder.includes(myUid)) nextOrder.push(myUid);

      await roomRef.update({
        playerOrder: nextOrder,
        banner: `${myName} đã vào phòng ${roomCode}!`
      });
    }

    errEl.textContent = "";
    selectedCardId = null;
    showScreen("table-screen");

    roomRef.off("value");
    roomRef.on("value", (s) => {
      const val = s.val();
      if (!val) return;
      roomState = normalizeState(val);
      if (roomState && selectedCardId) {
        const me = roomState.players.find(p => p.uid === myUid);
        if (!me || !me.hand.some(c => c.id === selectedCardId)) {
          selectedCardId = null;
        }
      }
      render();
    });
  } catch (e) {
    errEl.textContent = "Lỗi kết nối Firebase: " + e.message;
  }
}

async function leaveRoom() {
  document.getElementById("win-modal").classList.add("hidden");
  if (roomRef) {
    try {
      await roomRef.child(`players/${myUid}`).remove();
      roomRef.off("value");
    } catch (_) {}
    roomRef = null;
  }
  roomState = null;
  selectedCardId = null;
  showScreen("lobby-screen");
}

// =========================================================================
// 4. LUỒNG CHIA BÀI & ĐÁNH BÀI REAL-TIME
// =========================================================================
async function startHand() {
  if (!roomRef || !roomState) return;
  const isHost = roomState.
