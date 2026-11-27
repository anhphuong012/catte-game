// =========================================================================
// 1. CẤU HÌNH FIREBASE REALTIME DATABASE (MIỄN PHÍ)
// =========================================================================
const firebaseConfig = {
  apiKey: "AIzaSyBkwL4jlOhOLhfzWF94kUen8a4VKh8tLV0",
  authDomain: "project-507e62c2-d307-43c2-93e.firebaseapp.com",
  databaseURL:
    "https://project-507e62c2-d307-43c2-93e-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "project-507e62c2-d307-43c2-93e",
  storageBucket: "project-507e62c2-d307-43c2-93e.firebasestorage.app",
  messagingSenderId: "231588778767",
  appId: "1:231588778767:web:bfacda8274d6746c6ae47a",
  measurementId: "G-YKHJZ1FYZS",
}; //[cite: 1]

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
  { label: "2", val: 2 },
  { label: "3", val: 3 },
  { label: "4", val: 4 },
  { label: "5", val: 5 },
  { label: "6", val: 6 },
  { label: "7", val: 7 },
  { label: "8", val: 8 },
  { label: "9", val: 9 },
  { label: "10", val: 10 },
  { label: "J", val: 11 },
  { label: "Q", val: 12 },
  { label: "K", val: 13 },
  { label: "A", val: 14 },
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
  btnSubmitLobby.textContent = isCreate
    ? "Tạo Phòng Real-time"
    : "Vào Phòng Ngay";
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
document
  .getElementById("btn-play-card")
  .addEventListener("click", () => act("PLAY"));
document
  .getElementById("btn-fold-card")
  .addEventListener("click", () => act("FOLD"));
document
  .getElementById("btn-restart-zero")
  .addEventListener("click", restartFromZero);
document.getElementById("btn-open-rank").addEventListener("click", () => {
  document.getElementById("rank-sidebar").classList.toggle("hide-mobile");
});

function showScreen(id) {
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));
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
        color: suit === "♥" || suit === "♦" ? "red" : "black",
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
  if (!hand || !hand.length) return null;
  const rCount = {};
  const sCount = {};
  let smallCount = 0;
  hand.forEach((c) => {
    rCount[c.val] = (rCount[c.val] || 0) + 1;
    sCount[c.suit] = (sCount[c.suit] || 0) + 1;
    if (c.val < 6) smallCount++;
  });
  if (Object.values(rCount).includes(4)) return "Tứ Quý";
  if (Object.values(sCount).includes(6)) return "Đồng Hoa (6 lá cùng chất)";
  if (smallCount >= 5) return "5 lá nhỏ hơn 6";
  return null;
}

function normalizeState(raw) {
  if (!raw) return null;
  const playersObj = raw.players || {};
  const order = Array.isArray(raw.playerOrder)
    ? raw.playerOrder.filter((uid) => playersObj[uid])
    : Object.keys(playersObj);

  const players = order.map((uid) => ({
    ...playersObj[uid],
    uid,
    hand: Array.isArray(playersObj[uid].hand) ? playersObj[uid].hand : [],
    score: Number(playersObj[uid].score || 0),
    tung: Number(playersObj[uid].tung || 0),
    isDead: Boolean(playersObj[uid].isDead),
  }));

  return {
    ...raw,
    players,
    playerOrder: order,
    tablePlays: Array.isArray(raw.tablePlays) ? raw.tablePlays : [],
  };
}

// =========================================================================
// 3. TẠO PHÒNG / VÀO PHÒNG REAL-TIME
// =========================================================================
async function handleLobbySubmit() {
  const errEl = document.getElementById("lobby-error");
  const roomCode = (document.getElementById("room-code").value || "")
    .trim()
    .toUpperCase();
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
      const maxPlayers = Math.min(
        8,
        Math.max(2, Number(document.getElementById("max-players").value) || 4),
      );
      const targetScore = Math.max(
        5,
        Number(document.getElementById("target-score").value) || 30,
      );

      const hostData = {
        uid: myUid,
        name: myName,
        isHost: true,
        score: 0,
        hand: [],
        tung: 0,
        isDead: false,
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
        banner: `Phòng ${roomCode} đã tạo! Chờ bạn bè vào (tối đa ${maxPlayers} người) rồi bấm Chia Bài.`,
      });
    } else {
      if (!existing) {
        errEl.textContent = `Không tìm thấy phòng "${roomCode}". Hãy kiểm tra mã hoặc bấm Tạo Phòng Mới.`;
        return;
      }
      const curPlayers = existing.players || {};
      const curCount = Object.keys(curPlayers).length;
      const limit = existing.maxPlayers || 8;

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
        tung: 0,
        isDead: false,
      };

      const meRef = roomRef.child(`players/${myUid}`);
      await meRef.set(memberData);
      await meRef.onDisconnect().remove();

      const nextOrder = Array.isArray(existing.playerOrder)
        ? [...existing.playerOrder]
        : Object.keys(curPlayers);
      if (!nextOrder.includes(myUid)) nextOrder.push(myUid);

      await roomRef.update({
        playerOrder: nextOrder,
        banner: `${myName} đã vào phòng ${roomCode}!`,
      });
    }

    errEl.textContent = "";
    selectedIndex = null;
    showScreen("table-screen");

    roomRef.off("value");
    roomRef.on("value", (s) => {
      const val = s.val();
      if (!val) return;
      roomState = normalizeState(val);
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
  selectedIndex = null;
  showScreen("lobby-screen");
}

// =========================================================================
// 4. LUỒNG CHIA BÀI & ĐÁNH BÀI REAL-TIME
// =========================================================================
async function startHand() {
  if (!roomRef || !roomState) return;
  const isHost = roomState.hostUid === myUid;
  if (!isHost) {
    alert("Chỉ Chủ phòng mới có quyền chia bài!");
    return;
  }
  if (roomState.players.length < 2) {
    alert("Cần ít nhất 2 người chơi trong phòng để chia bài!");
    return;
  }

  const deck = makeDeck();
  const nextHand = roomState.handNumber + 1;
  const starterIdx = (nextHand - 1) % roomState.players.length;
  const updates = {};

  let instantWinnerIdx = null;
  let instantReason = "";

  roomState.players.forEach((p, idx) => {
    const hand = deck
      .slice(idx * 6, (idx + 1) * 6)
      .sort((a, b) => a.val - b.val);
    updates[`players/${p.uid}/hand`] = hand;
    updates[`players/${p.uid}/tung`] = 0;
    updates[`players/${p.uid}/isDead`] = false;

    const winType = getInstantWin(hand);
    if (winType && instantWinnerIdx === null) {
      instantWinnerIdx = idx;
      instantReason = winType;
    }
  });

  selectedIndex = null;

  if (instantWinnerIdx !== null) {
    const winPlayer = roomState.players[instantWinnerIdx];
    const newScore = winPlayer.score + 10;
    updates[`players/${winPlayer.uid}/score`] = newScore;
    updates["handNumber"] = nextHand;
    updates["round"] = 1;
    updates["tablePlays"] = [];
    updates["leadSuit"] = null;
    updates["highestCard"] = null;
    updates["highestIdx"] = null;
    updates["chungIdx"] = null;

    if (newScore >= roomState.targetScore) {
      updates["phase"] = "CHAMPION";
      updates["banner"] =
        `🏆 ${winPlayer.name} thắng trắng & đạt ${newScore}/${roomState.targetScore} điểm — VÔ ĐỊCH!`;
    } else {
      updates["phase"] = "HAND_DONE";
      updates["banner"] =
        `${winPlayer.name} thắng trắng (+10đ) — ${instantReason}!`;
    }
    await roomRef.update(updates);
    return;
  }

  await roomRef.update({
    ...updates,
    handNumber: nextHand,
    round: 1,
    phase: "PLAYING",
    turnIdx: starterIdx,
    leadSuit: null,
    highestCard: null,
    highestIdx: null,
    chungIdx: null,
    tablePlays: [],
    banner: `Ván ${nextHand} • Vòng 1: Lượt của ${roomState.players[starterIdx].name}`,
  });
}

function getAliveIndices(st) {
  return st.players
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => st.round <= 4 || !p.isDead)
    .map(({ idx }) => idx);
}

async function act(type) {
  if (
    !roomRef ||
    !roomState ||
    roomState.phase !== "PLAYING" ||
    selectedIndex === null
  )
    return;

  const curPlayer = roomState.players[roomState.turnIdx];
  if (!curPlayer || curPlayer.uid !== myUid) return;

  const card = curPlayer.hand[selectedIndex];
  const isLead = roomState.leadSuit === null;

  if (type === "PLAY") {
    if (!isLead && roomState.round <= 4) {
      if (
        card.suit !== roomState.leadSuit ||
        card.val <= roomState.highestCard.val
      ) {
        alert(
          `Vòng 1–4: Phải đánh cùng chất (${roomState.leadSuit}) và lớn hơn ${roomState.highestCard.id}!`,
        );
        return;
      }
    }
    if (roomState.round === 6 && !isLead) {
      if (card.suit !== roomState.leadSuit) {
        alert(
          `Vòng 6: Phải đánh cùng chất (${roomState.leadSuit}) hoặc bấm Úp Bài!`,
        );
        return;
      }
    }
  } else if (type === "FOLD") {
    if (isLead || roomState.round === 5) {
      alert("Không thể úp bài khi đi tiên hoặc ở vòng Chưng (Vòng 5)!");
      return;
    }
  }

  const nextHand = curPlayer.hand.filter((_, i) => i !== selectedIndex);
  selectedIndex = null;

  const nextPlays = [
    ...roomState.tablePlays,
    {
      playerIdx: roomState.turnIdx,
      playerName: curPlayer.name,
      kind: roomState.round === 5 ? "CHUNG" : type,
      card,
    },
  ];

  let nextLeadSuit = roomState.leadSuit;
  let nextHighestCard = roomState.highestCard;
  let nextHighestIdx = roomState.highestIdx;

  if (type === "PLAY") {
    if (isLead) {
      nextLeadSuit = card.suit;
      nextHighestCard = card;
      nextHighestIdx = roomState.turnIdx;
    } else if (roomState.round <= 4 || roomState.round === 6) {
      if (card.suit === nextLeadSuit && card.val > nextHighestCard.val) {
        nextHighestCard = card;
        nextHighestIdx = roomState.turnIdx;
      }
    }
  }

  const alive = getAliveIndices(roomState);
  const pos = alive.indexOf(roomState.turnIdx);
  const updates = {
    [`players/${myUid}/hand`]: nextHand,
    tablePlays: nextPlays,
    leadSuit: nextLeadSuit,
    highestCard: nextHighestCard,
    highestIdx: nextHighestIdx,
  };

  if (pos < alive.length - 1) {
    const nextTurnIdx = alive[pos + 1];
    updates["turnIdx"] = nextTurnIdx;
    updates["banner"] =
      `Ván ${roomState.handNumber} • Vòng ${roomState.round}: Lượt của ${roomState.players[nextTurnIdx].name}`;
    await roomRef.update(updates);
    return;
  }

  if (roomState.round < 4) {
    const winIdx = nextHighestIdx;
    const winP = roomState.players[winIdx];
    updates[`players/${winP.uid}/tung`] = winP.tung + 1;
    updates["round"] = roomState.round + 1;
    updates["turnIdx"] = winIdx;
    updates["leadSuit"] = null;
    updates["highestCard"] = null;
    updates["highestIdx"] = null;
    updates["tablePlays"] = [];
    updates["banner"] = `${winP.name} ăn Tùng! Mở Vòng ${roomState.round + 1}`;
  } else if (roomState.round === 4) {
    const winIdx = nextHighestIdx;
    const winP = roomState.players[winIdx];
    const nextTung = winP.tung + 1;
    updates[`players/${winP.uid}/tung`] = nextTung;

    const survivors = [];
    roomState.players.forEach((pl, idx) => {
      const pTung = idx === winIdx ? nextTung : pl.tung;
      const dead = pTung === 0;
      updates[`players/${pl.uid}/isDead`] = dead;
      if (!dead) survivors.push(idx);
    });

    if (survivors.length === 1) {
      applyHandWinner(updates, survivors[0], "Thắng Tùng");
      await roomRef.update(updates);
      return;
    }

    updates["round"] = 5;
    updates["chungIdx"] = winIdx;
    updates["turnIdx"] = winIdx;
    updates["leadSuit"] = null;
    updates["highestCard"] = null;
    updates["highestIdx"] = null;
    updates["tablePlays"] = [];
    updates["banner"] = `Vòng 5 (Chưng Bài): ${winP.name} chưng trước!`;
  } else if (roomState.round === 5) {
    const chungIdx = roomState.chungIdx;
    const chungPlay = nextPlays.find((item) => item.playerIdx === chungIdx);
    const chungCard = chungPlay.card;

    updates["round"] = 6;
    updates["turnIdx"] = chungIdx;
    updates["leadSuit"] = chungCard.suit;
    updates["highestCard"] = chungCard;
    updates["highestIdx"] = chungIdx;
    updates["tablePlays"] = [
      {
        playerIdx: chungIdx,
        playerName: roomState.players[chungIdx].name,
        kind: "PLAY",
        card: chungCard,
      },
    ];
    updates["banner"] =
      `Vòng 6 (Hạ Bài): ${roomState.players[chungIdx].name} lật ${chungCard.id}!`;
  } else if (roomState.round === 6) {
    const finalIdx =
      nextHighestIdx !== null ? nextHighestIdx : roomState.chungIdx;
    applyHandWinner(updates, finalIdx, "Thắng Vòng 6 Hạ Bài");
  }

  await roomRef.update(updates);
}

function applyHandWinner(updates, winnerIdx, reason) {
  const winner = roomState.players[winnerIdx];
  const updatedScore = winner.score + 10;
  updates[`players/${winner.uid}/score`] = updatedScore;

  const champ = [...roomState.players]
    .map((p) => (p.uid === winner.uid ? { ...p, score: updatedScore } : p))
    .sort((a, b) => b.score - a.score)
    .find((p) => p.score >= roomState.targetScore);

  if (champ) {
    updates["phase"] = "CHAMPION";
    updates["banner"] =
      `🏆 ${champ.name} đạt ${champ.score}/${roomState.targetScore} điểm và VÔ ĐỊCH!`;
  } else {
    updates["phase"] = "HAND_DONE";
    updates["banner"] = `${winner.name} thắng ván (+10đ) — ${reason}.`;
  }
}

async function restartFromZero() {
  if (!roomRef || !roomState || roomState.hostUid !== myUid) return;
  document.getElementById("win-modal").classList.add("hidden");
  const updates = {
    handNumber: 0,
    round: 0,
    phase: "WAITING",
    tablePlays: [],
    leadSuit: null,
    highestCard: null,
    highestIdx: null,
    chungIdx: null,
    banner: "Đã đặt lại điểm về 0! Bấm Bắt Đầu Chia Bài để chơi ván mới.",
  };
  roomState.players.forEach((p) => {
    updates[`players/${p.uid}/score`] = 0;
    updates[`players/${p.uid}/tung`] = 0;
    updates[`players/${p.uid}/isDead`] = false;
    updates[`players/${p.uid}/hand`] = [];
  });
  await roomRef.update(updates);
}

// =========================================================================
// 5. HIỂN THỊ GIAO DIỆN & BẢNG XẾP HẠNG
// =========================================================================
function getRanked() {
  if (!roomState) return [];
  return [...roomState.players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.tung - a.tung;
  });
}

function renderCardHTML(card) {
  return `
    <div class="c-corner">${card.label}<br>${card.suit}</div>
    <div class="c-suit">${card.suit}</div>
    <div class="c-corner bot">${card.label}<br>${card.suit}</div>
  `;
}

function render() {
  if (!roomState) return;
  const st = roomState;
  const isHost = st.hostUid === myUid;
  const me = st.players.find((p) => p.uid === myUid) || st.players[0];

  document.getElementById("ui-room-code").textContent = st.roomCode;
  document.getElementById("ui-seat-count").textContent =
    `${st.players.length}/${st.maxPlayers || 8}`;
  document.getElementById("ui-hand-num").textContent = st.handNumber || 0;
  document.getElementById("ui-round").textContent =
    st.round > 0 ? `${st.round}/6` : "Chờ chia bài";
  document.getElementById("ui-target").textContent = st.targetScore;
  document.getElementById("ui-rank-goal").textContent = `${st.targetScore}đ`;
  document.getElementById("ui-banner").textContent = st.banner || "";

  const startBtn = document.getElementById("btn-start-hand");
  const canStart =
    isHost && (st.phase === "WAITING" || st.phase === "HAND_DONE");
  startBtn.classList.toggle("hidden", !canStart);
  startBtn.textContent =
    st.phase === "HAND_DONE" ? "Chia Ván Tiếp Theo" : "Bắt Đầu Chia Bài";

  document.getElementById("ui-players-bar").innerHTML = st.players
    .map((p, idx) => {
      const active = st.phase === "PLAYING" && idx === st.turnIdx;
      const isMeTag = p.uid === myUid ? " (Bạn)" : "";
      return `
      <div class="p-box ${active ? "active-turn" : ""} ${p.isDead ? "is-dead" : ""}">
        <div class="p-name">${p.uid === st.hostUid ? "👑 " : ""}${p.name}${isMeTag}</div>
        <div class="p-sub">${p.score}đ • ${p.hand.length} lá • Tùng: ${p.tung}${p.isDead ? " • ❌" : ""}</div>
      </div>
    `;
    })
    .join("");

  document.getElementById("ui-center-cards").innerHTML = st.tablePlays
    .map((item) => {
      const faceDown = item.kind === "FOLD" || item.kind === "CHUNG";
      const isTop = item.kind === "PLAY" && item.playerIdx === st.highestIdx;
      const tagText =
        item.kind === "FOLD" ? "Úp" : item.kind === "CHUNG" ? "Chưng" : "Đánh";
      return `
      <div class="played-card-wrap">
        <div class="card ${faceDown ? "facedown" : `${item.card.color} ${isTop ? "top-card" : ""}`}">
          ${faceDown ? "" : renderCardHTML(item.card)}
        </div>
        <span>${item.playerName} (${tagText})</span>
      </div>
    `;
    })
    .join("");

  const curTurnPlayer = st.players[st.turnIdx];
  const isMyTurn =
    st.phase === "PLAYING" &&
    curTurnPlayer &&
    curTurnPlayer.uid === myUid &&
    !me.isDead;

  document.getElementById("ui-turn-label").textContent =
    st.phase === "PLAYING"
      ? isMyTurn
        ? `Lượt của bạn (${me.name})`
        : `Đang chờ: ${curTurnPlayer ? curTurnPlayer.name : "..."}`
      : `${me.name}`;
  document.getElementById("ui-player-meta").textContent =
    `Điểm: ${me.score}/${st.targetScore} • Tùng: ${me.tung}`;
  document.getElementById("ui-dead-label").textContent = me.isDead
    ? "Đã bị chết tùng"
    : "";

  const handEl = document.getElementById("ui-hand-cards");
  handEl.innerHTML = "";
  me.hand.forEach((card, idx) => {
    const div = document.createElement("div");
    div.className = `card ${card.color} ${selectedIndex === idx ? "selected" : ""}`;
    div.innerHTML = renderCardHTML(card);
    div.addEventListener("click", () => {
      if (!isMyTurn) return;
      selectedIndex = selectedIndex === idx ? null : idx;
      render();
    });
    handEl.appendChild(div);
  });

  const hasSel = selectedIndex !== null;
  const isLead = st.leadSuit === null;
  const btnPlay = document.getElementById("btn-play-card");
  const btnFold = document.getElementById("btn-fold-card");

  btnPlay.disabled = !(isMyTurn && hasSel);
  btnFold.disabled = !(isMyTurn && hasSel && !isLead && st.round !== 5);
  btnPlay.textContent = st.round === 5 ? "Chưng Bài" : "Đánh Bài";

  const ranked = getRanked();
  document.getElementById("ui-rank-list").innerHTML = ranked
    .map((p, idx) => {
      const icon =
        idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
      return `
      <div class="rank-row r${idx + 1}">
        <span>${icon} ${p.name}</span>
        <span class="rank-pts">${p.score}đ</span>
      </div>
    `;
    })
    .join("");

  const modal = document.getElementById("win-modal");
  if (st.phase === "CHAMPION") {
    const champ = ranked[0];
    document.getElementById("ui-winner-title").textContent =
      `🏆 ${champ.name} VÔ ĐỊCH!`;
    document.getElementById("ui-winner-sub").textContent =
      `Đạt ${champ.score} / ${st.targetScore} điểm sau ${st.handNumber} ván.`;
    document.getElementById("ui-final-rank").innerHTML = ranked
      .map(
        (p, i) => `
      <div class="rank-row r${i + 1}">
        <span>#${i + 1} ${p.name}</span>
        <span class="rank-pts">${p.score}đ</span>
      </div>
    `,
      )
      .join("");
    document
      .getElementById("btn-restart-zero")
      .classList.toggle("hidden", !isHost);
    modal.classList.remove("hidden");
  } else {
    modal.classList.add("hidden");
  }
}
