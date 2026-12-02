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
    const hand = deck.slice(idx * 6, (idx + 1) * 6).sort((a, b) => a.val - b.val);
    updates[`players/${p.uid}/hand`] = hand;
    updates[`players/${p.uid}/history`] = [];
    updates[`players/${p.uid}/tungCards`] = [];
    updates[`players/${p.uid}/tung`] = 0;
    updates[`players/${p.uid}/isDead`] = false;

    const winType = getInstantWin(hand);
    if (winType && instantWinnerIdx === null) {
      instantWinnerIdx = idx;
      instantReason = winType;
    }
  });

  selectedCardId = null;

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
      updates["banner"] = `🏆 ${winPlayer.name} thắng trắng & đạt ${newScore}/${roomState.targetScore} điểm — VÔ ĐỊCH!`;
    } else {
      updates["phase"] = "HAND_DONE";
      updates["banner"] = `${winPlayer.name} thắng trắng (+10đ) — ${instantReason}!`;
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
    banner: `Ván ${nextHand} • Vòng 1: Lượt của ${roomState.players[starterIdx].name}`
  });
}

// Tìm người chơi kế tiếp còn bài chưa thao tác trong vòng hiện tại
function findNextPlayerInRound(st, fromIdx, playedUidsSet, nextHandMap = {}) {
  const total = st.players.length;
  for (let offset = 1; offset <= total; offset++) {
    const idx = (fromIdx + offset) % total;
    const p = st.players[idx];
    const handLen = Object.prototype.hasOwnProperty.call(nextHandMap, p.uid)
      ? nextHandMap[p.uid].length
      : (p.hand ? p.hand.length : 0);
    // Từ vòng 5 trở đi nếu người chơi bị chết tùng (0 tùng sau vòng 4) thì bỏ qua lượt chưng/hạ
    const eligibleInLateRound = st.round < 5 || !p.isDead;
    if (!playedUidsSet.has(p.uid) && handLen > 0 && eligibleInLateRound) {
      return idx;
    }
  }
  return -1;
}

async function act(type) {
  if (!roomRef || !roomState || roomState.phase !== "PLAYING") return;

  const curPlayer = roomState.players[roomState.turnIdx];
  if (!curPlayer || curPlayer.uid !== myUid || !curPlayer.hand.length) {
    alert("Chưa tới lượt của bạn!");
    return;
  }

  const isLead = !roomState.leadSuit || !roomState.highestCard;

  if (type === "FOLD") {
    if (isLead || roomState.round === 5) {
      alert("Không thể úp bài khi đi tiên hoặc ở vòng Chưng (Vòng 5)!");
      return;
    }
  }

  // Ở vòng 5 (Chưng Bài), cho phép bấm "Chưng Bài" dù chưa kịp chọn lá (tự lấy lá đầu tiên) hoặc dùng đúng lá đã chọn
  let cardIdx = selectedCardId
    ? curPlayer.hand.findIndex(c => c && c.id === selectedCardId)
    : -1;

  if (cardIdx === -1) {
    if (type === "FOLD" || roomState.round === 5) {
      cardIdx = 0;
    } else {
      alert("Vui lòng chọn 1 lá bài trên tay trước khi đánh!");
      return;
    }
  }

  const card = curPlayer.hand[cardIdx];
  if (!card) return;

  if (type === "PLAY" && roomState.round !== 5) {
    if (!isLead && roomState.round <= 4) {
      if (card.suit !== roomState.leadSuit || Number(card.val) <= Number(roomState.highestCard.val)) {
        alert(`Vòng 1–4: Phải đánh cùng chất (${roomState.leadSuit}) và lớn hơn ${roomState.highestCard.id}! Hoặc bấm Úp Bài để tự úp 1 lá trên tay.`);
        return;
      }
    }
    if (roomState.round === 6 && !isLead) {
      if (card.suit !== roomState.leadSuit) {
        alert(`Vòng 6: Phải đánh cùng chất (${roomState.leadSuit}) hoặc bấm Úp Bài!`);
        return;
      }
    }
  }

  const nextHand = curPlayer.hand.filter((_, i) => i !== cardIdx);
  const playedTurnIdx = roomState.turnIdx;
  selectedCardId = null;

  const moveKind = roomState.round === 5 ? "CHUNG" : type;
  const cardCode = card.id || `${card.label}${card.suit}`;
  const nextHistory = [
    ...(curPlayer.history || []),
    {
      round: roomState.round,
      kind: moveKind,
      cardId: cardCode
    }
  ];

  const nextPlays = [...roomState.tablePlays, {
    uid: curPlayer.uid,
    playerIdx: playedTurnIdx,
    playerName: curPlayer.name,
    round: roomState.round,
    kind: moveKind,
    card
  }];

  let nextLeadSuit = roomState.leadSuit;
  let nextHighestCard = roomState.highestCard;
  let nextHighestIdx = roomState.highestIdx;

  if (type === "PLAY" && roomState.round !== 5) {
    if (isLead) {
      nextLeadSuit = card.suit;
      nextHighestCard = card;
      nextHighestIdx = playedTurnIdx;
    } else if (roomState.round <= 4 || roomState.round === 6) {
      if (card.suit === nextLeadSuit && Number(card.val) > Number(nextHighestCard.val)) {
        nextHighestCard = card;
        nextHighestIdx = playedTurnIdx;
      }
    }
  }

  const playedUidsSet = new Set(nextPlays.map(item => item.uid));
  const nextTurnIdx = findNextPlayerInRound(roomState, playedTurnIdx, playedUidsSet, {
    [myUid]: nextHand
  });

  const updates = {
    [`players/${myUid}/hand`]: nextHand,
    [`players/${myUid}/history`]: nextHistory,
    tablePlays: nextPlays,
    leadSuit: nextLeadSuit,
    highestCard: nextHighestCard,
    highestIdx: nextHighestIdx
  };

  try {
    // Còn người chơi khác chưa thao tác trong vòng này -> chuyển lượt ngay và hiển thị rõ từng người
    if (nextTurnIdx !== -1) {
      const nextP = roomState.players[nextTurnIdx] || curPlayer;
      updates["turnIdx"] = nextTurnIdx;
      updates["banner"] = roomState.round === 5
        ? `Vòng 5 (Chưng Bài): ${curPlayer.name} đã chưng ${cardCode} • Tới lượt ${nextP.name} chưng bài!`
        : `Ván ${roomState.handNumber} • Vòng ${roomState.round}: Lượt của ${nextP.name}`;
      await roomRef.update(updates);
      return;
    }

    // Đã hết người thao tác trong vòng hiện tại -> chuyển vòng hoặc kết thúc ván
    const winIdx = nextHighestIdx !== null ? nextHighestIdx : playedTurnIdx;
    const winP = roomState.players[winIdx] || curPlayer;
    const winCardObj = nextHighestCard || card;
    const winCardCode = winCardObj.id || `${winCardObj.label}${winCardObj.suit}`;

    if (roomState.round < 4) {
      const nextTungCards = [
        ...(winP.tungCards || []),
        { round: roomState.round, cardId: winCardCode }
      ];
      updates[`players/${winP.uid}/tung`] = (winP.tung || 0) + 1;
      updates[`players/${winP.uid}/tungCards`] = nextTungCards;
      updates["round"] = roomState.round + 1;
      updates["turnIdx"] = winIdx;
      updates["leadSuit"] = null;
      updates["highestCard"] = null;
      updates["highestIdx"] = null;
      updates["tablePlays"] = [];
      updates["banner"] = `${winP.name} ăn Tùng bằng cây ${winCardCode}! Lượt của ${winP.name} mở Vòng ${roomState.round + 1}`;
    } else if (roomState.round === 4) {
      const nextTung = (winP.tung || 0) + 1;
      const nextTungCards = [
        ...(winP.tungCards || []),
        { round: 4, cardId: winCardCode }
      ];
      updates[`players/${winP.uid}/tung`] = nextTung;
      updates[`players/${winP.uid}/tungCards`] = nextTungCards;

      let firstEligibleRound5Idx = null;
      roomState.players.forEach((pl, idx) => {
        const pTung = idx === winIdx ? nextTung : (pl.tung || 0);
        const dead = pTung === 0;
        updates[`players/${pl.uid}/isDead`] = dead;
        if (!dead && pl.hand.length > 0 && firstEligibleRound5Idx === null) {
          firstEligibleRound5Idx = idx;
        }
      });

      const startRound5Idx = firstEligibleRound5Idx !== null ? firstEligibleRound5Idx : winIdx;
      const startRound5P = roomState.players[startRound5Idx] || winP;

      updates["round"] = 5;
      updates["chungIdx"] = startRound5Idx;
      updates["turnIdx"] = startRound5Idx;
      updates["leadSuit"] = null;
      updates["highestCard"] = null;
      updates["highestIdx"] = null;
      updates["tablePlays"] = [];
      updates["banner"] = `Vòng 5 (Chưng Bài): Lượt của ${startRound5P.name} chưng bài (mở ngửa theo từng người)!`;
    } else if (roomState.round === 5) {
      // Sau khi mọi người đều đã chưng bài ở Vòng 5: giữ nguyên các lá chưng mở ngửa trên bàn,
      // đặt người chưng đầu làm người dẫn dắt Vòng 6 (Hạ Bài) để từng người tự đánh/úp lá cuối
      const chungIdx = roomState.chungIdx !== null && roomState.chungIdx < roomState.players.length
        ? roomState.chungIdx
        : playedTurnIdx;
      const chungLeader = roomState.players[chungIdx] || curPlayer;
      const chungPlay = nextPlays.find(
        item => (chungLeader && item.uid === chungLeader.uid) || Number(item.playerIdx) === Number(chungIdx)
      ) || nextPlays[0];
      const leadChungCard = (chungPlay && chungPlay.card) || card || {
        id: "A♠",
        label: "A",
        val: 14,
        suit: "♠",
        color: "black"
      };

      const startRound6Idx = (!chungLeader.isDead && chungLeader.hand.length > 0)
        ? chungIdx
        : playedTurnIdx;
      const startRound6P = roomState.players[startRound6Idx] || chungLeader;

      updates["round"] = 6;
      updates["turnIdx"] = startRound6Idx;
      updates["leadSuit"] = leadChungCard.suit;
      updates["highestCard"] = leadChungCard;
      updates["highestIdx"] = startRound6Idx;
      updates["tablePlays"] = nextPlays.map(item => ({
        ...item,
        round: 6,
        kind: item.kind === "FOLD" ? "FOLD" : "PLAY"
      }));
      updates["banner"] = `Vòng 6 (Hạ Bài): ${chungLeader.name} chưng ${leadChungCard.id || (leadChungCard.label + leadChungCard.suit)} • Lượt của ${startRound6P.name} hạ bài!`;
    } else if (roomState.round === 6) {
      const finalIdx = nextHighestIdx !== null
        ? nextHighestIdx
        : (roomState.chungIdx !== null ? roomState.chungIdx : playedTurnIdx);
      applyHandWinner(updates, finalIdx, "Thắng Vòng 6 Hạ Bài");
    }

    await roomRef.update(updates);
  } catch (err) {
    console.error("Lỗi khi cập nhật lượt đánh:", err);
    alert("Không thể đồng bộ lượt đánh lên Firebase. Kiểm tra lại mạng hoặc Rules.");
  }
}

function applyHandWinner(updates, winnerIdx, reason) {
  const winner = roomState.players[winnerIdx] || roomState.players[0];
  if (!winner) return;
  const updatedScore = (winner.score || 0) + 10;
  updates[`players/${winner.uid}/score`] = updatedScore;

  const champ = [...roomState.players]
    .map(p => p.uid === winner.uid ? { ...p, score: updatedScore } : p)
    .sort((a, b) => b.score - a.score)
    .find(p => p.score >= roomState.targetScore);

  if (champ) {
    updates["phase"] = "CHAMPION";
    updates["banner"] = `🏆 ${champ.name} đạt ${champ.score}/${roomState.targetScore} điểm và VÔ ĐỊCH!`;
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
    banner: "Đã đặt lại điểm về 0! Bấm Bắt Đầu Chia Bài để chơi ván mới."
  };
  roomState.players.forEach(p => {
    updates[`players/${p.uid}/score`] = 0;
    updates[`players/${p.uid}/tung`] = 0;
    updates[`players/${p.uid}/isDead`] = false;
    updates[`players/${p.uid}/hand`] = [];
    updates[`players/${p.uid}/history`] = [];
    updates[`players/${p.uid}/tungCards`] = [];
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
  const label = card.label || "";
  const suit = card.suit || "";
  return `
    <div class="c-corner">${label}<br>${suit}</div>
    <div class="c-suit">${suit}</div>
    <div class="c-corner bot">${label}<br>${suit}</div>
  `;
}

function renderPlayerBadgesHTML(p) {
  const tungCards = Array.isArray(p.tungCards) ? p.tungCards : [];
  const chungItems = Array.isArray(p.history)
    ? p.history.filter(h => h && h.kind === "CHUNG")
    : [];
  const foldCount = Number(p.foldCount || 0);

  const tungHTML = tungCards.length
    ? `<div class="p-tung-list">${tungCards.map(t =>
        `<span class="tung-chip">Tùng V${t.round}: ${t.cardId}</span>`
      ).join("")}</div>`
    : "";

  const chungHTML = chungItems.length
    ? `<div class="p-tung-list">${chungItems.map(c =>
        `<span class="tung-chip">Chưng V${c.round || 5}: ${c.cardId}</span>`
      ).join("")}</div>`
    : "";

  const foldHTML = foldCount > 0
    ? `<div class="p-tung-list"><span class="fold-chip">Đã úp: ${foldCount} lá</span></div>`
    : "";

  return tungHTML + chungHTML + foldHTML;
}

function render() {
  if (!roomState) return;
  const st = roomState;
  const isHost = st.hostUid === myUid;
  const me = st.players.find(p => p.uid === myUid) || st.players[0];
  if (!me) return;

  document.getElementById("ui-room-code").textContent = st.roomCode || "-";
  document.getElementById("ui-seat-count").textContent = `${st.players.length}/${st.maxPlayers || 8}`;
  document.getElementById("ui-hand-num").textContent = st.handNumber || 0;
  document.getElementById("ui-round").textContent = st.round > 0 ? `${st.round}/6` : "Chờ chia bài";
  document.getElementById("ui-target").textContent = st.targetScore;
  document.getElementById("ui-rank-goal").textContent = `${st.targetScore}đ`;
  document.getElementById("ui-banner").textContent = st.banner || "";

  const startBtn = document.getElementById("btn-start-hand");
  const canStart = isHost && (st.phase === "WAITING" || st.phase === "HAND_DONE");
  startBtn.classList.toggle("hidden", !canStart);
  startBtn.textContent = st.phase === "HAND_DONE" ? "Chia Ván Tiếp Theo" : "Bắt Đầu Chia Bài";

  document.getElementById("ui-players-bar").innerHTML = st.players.map((p, idx) => {
    const active = st.phase === "PLAYING" && idx === st.turnIdx;
    const isMeTag = p.uid === myUid ? " (Bạn)" : "";
    return `
      <div class="p-box ${active ? "active-turn" : ""} ${p.isDead ? "is-dead" : ""}">
        <div class="p-name">${p.uid === st.hostUid ? "👑 " : ""}${p.name}${isMeTag}</div>
        <div class="p-sub">${p.score}đ • ${p.hand.length} lá • Tùng: ${p.tung} • Úp: ${p.foldCount || 0}${p.isDead ? " • ❌" : ""}</div>
        ${renderPlayerBadgesHTML(p)}
      </div>
    `;
  }).join("");

  document.getElementById("ui-center-cards").innerHTML = st.tablePlays.map(item => {
    // Chỉ úp khi là lá Úp (FOLD); lá Chưng (CHUNG) mở ngửa để mọi người cùng thấy theo từng người
    const faceDown = item.kind === "FOLD";
    const isTop = item.kind === "PLAY" && Number(item.playerIdx) === Number(st.highestIdx);
    const roundTag = item.round ? `V${item.round} • ` : "";
    const tagText = item.kind === "FOLD" ? "Úp" : item.kind === "CHUNG" ? "Chưng" : "Đánh";
    const hasCard = item && item.card;
    return `
      <div class="played-card-wrap">
        <div class="card ${(faceDown || !hasCard) ? "facedown" : `${item.card.color || "black"} ${isTop ? "top-card" : ""}`}">
          ${(faceDown || !hasCard) ? "" : renderCardHTML(item.card)}
        </div>
        <span>${item.playerName || "Người chơi"} (${roundTag}${tagText})</span>
      </div>
    `;
  }).join("");

  const curTurnPlayer = st.players[st.turnIdx];
  const isMyTurn = st.phase === "PLAYING" && curTurnPlayer && curTurnPlayer.uid === myUid && me.hand.length > 0;

  document.getElementById("ui-turn-label").textContent =
    st.phase === "PLAYING"
      ? (isMyTurn ? `Lượt của bạn (${me.name})` : `Đang chờ: ${curTurnPlayer ? curTurnPlayer.name : "..."}`)
      : `${me.name}`;
  document.getElementById("ui-player-meta").textContent = `Điểm: ${me.score}/${st.targetScore} • Tùng: ${me.tung} • Úp: ${me.foldCount || 0}`;
  document.getElementById("ui-dead-label").textContent = me.isDead ? "Đã bị chết tùng" : "";

  const handEl = document.getElementById("ui-hand-cards");
  handEl.innerHTML = "";
  me.hand.forEach((card) => {
    if (!card) return;
    const isSelected = selectedCardId === card.id;
    const div = document.createElement("div");
    div.className = `card ${card.color || "black"} ${isSelected ? "selected" : ""}`;
    div.innerHTML = renderCardHTML(card);
    div.addEventListener("click", () => {
      if (!isMyTurn) return;
      selectedCardId = isSelected ? null : card.id;
      render();
    });
    handEl.appendChild(div);
  });

  const hasSel = Boolean(selectedCardId && me.hand.some(c => c && c.id === selectedCardId));
  const isLead = !st.leadSuit;
  const btnPlay = document.getElementById("btn-play-card");
  const btnFold = document.getElementById("btn-fold-card");

  // Ở Vòng 5 (Chưng Bài), tới lượt là bấm Chưng Bài được ngay (chọn lá thì chưng lá đó, không chọn thì tự chưng lá đầu)
  btnPlay.disabled = !(isMyTurn && (hasSel || st.round === 5));
  btnFold.disabled = !(isMyTurn && !isLead && st.round !== 5 && me.hand.length > 0);
  btnPlay.textContent = st.round === 5 ? "Chưng Bài" : "Đánh Bài";

  const ranked = getRanked();
  document.getElementById
