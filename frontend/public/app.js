let appState = {
  rooms: [],
  events: [],
  restock_tasks: [],
  selectedRoom: "1101",
  user: null
};

async function checkHealth() {
  const pill = document.getElementById("api-status");
  try {
    const res = await fetch("/health");
    const data = await res.json();
    if (res.ok && data.status === "ok") {
      pill.classList.add("ok");
      pill.innerHTML = `<span class="dot"></span><span>Worker API Online (${data.version})</span>`;
    }
  } catch {
    pill.innerHTML = `<span class="dot"></span><span>API Offline</span>`;
  }
}

async function loadState() {
  const res = await fetch("/api/v1/minibar/state");
  const data = await res.json();
  appState.rooms = data.rooms || [];
  appState.events = data.events || [];
  appState.restock_tasks = data.restock_tasks || [];
  renderAll();
}

async function loginStaff(username) {
  const res = await fetch("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier: username, password: "Password123!" })
  });
  const data = await res.json();
  if (res.ok) {
    appState.user = data.user;
    renderSession();
  }
}

async function loginGuest(bookingRef, code) {
  const res = await fetch("/api/v1/auth/guest-login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ booking_reference: bookingRef, verification_code: code })
  });
  const data = await res.json();
  if (res.ok) {
    appState.user = data.user;
    appState.selectedRoom = data.user.room_number;
    renderAll();
  }
}

async function consumeSlot(roomNumber, slotLabel) {
  const res = await fetch("/api/v1/minibar/consume", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room_number: roomNumber, slot_label: slotLabel })
  });
  const data = await res.json();
  if (!res.ok) {
    alert(data.detail || "無法執行取用");
    return;
  }
  appState.rooms = data.rooms;
  appState.events = data.events;
  appState.restock_tasks = data.restock_tasks;
  renderAll();
}

async function restockSlot(roomNumber, slotLabel) {
  const res = await fetch("/api/v1/minibar/restock", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room_number: roomNumber, slot_label: slotLabel })
  });
  const data = await res.json();
  if (res.ok) {
    appState.rooms = data.rooms;
    appState.events = data.events;
    appState.restock_tasks = data.restock_tasks;
    renderAll();
  }
}

function renderSession() {
  const badge = document.getElementById("current-role-badge");
  const info = document.getElementById("session-info");
  if (!appState.user) {
    badge.textContent = "未登入 (訪客預覽)";
    return;
  }
  badge.textContent = `${appState.user.role.toUpperCase()} · ${appState.user.full_name}`;
  info.innerHTML = `
    <strong>已登入：</strong>${appState.user.full_name} (<code>${appState.user.username}</code>)<br/>
    <span>所屬飯店：${appState.user.tenant_name}</span>
  `;
}

function renderStats() {
  const onlineCount = appState.rooms.filter((r) => r.is_online).length;
  const revenue = appState.events.reduce((sum, e) => sum + Number(e.amount || 0), 0);

  document.getElementById("stat-devices").textContent = `${onlineCount} / ${appState.rooms.length}`;
  document.getElementById("stat-restock").textContent = appState.restock_tasks.length;
  document.getElementById("stat-events").textContent = appState.events.length;
  document.getElementById("stat-revenue").textContent = `NT$ ${revenue.toLocaleString()}`;
}

function renderRooms() {
  const tabsEl = document.getElementById("room-tabs");
  const metaEl = document.getElementById("room-meta");
  const slotsEl = document.getElementById("slots-grid");

  tabsEl.innerHTML = "";
  for (const room of appState.rooms) {
    const btn = document.createElement("button");
    btn.className = `room-tab ${room.room_number === appState.selectedRoom ? "active" : ""}`;
    btn.textContent = `Room ${room.room_number}`;
    btn.onclick = () => {
      appState.selectedRoom = room.room_number;
      renderRooms();
    };
    tabsEl.appendChild(btn);
  }

  const current = appState.rooms.find((r) => r.room_number === appState.selectedRoom) || appState.rooms[0];
  if (!current) return;

  metaEl.innerHTML = `
    <span>房型：<strong>${current.room_type}</strong> (${current.occupancy_status})</span>
    <span>住客：<strong>${current.guest_name || "待入住"}</strong></span>
    <span>IoT 設備：<code>${current.device_uid}</code> (${current.voltage}V)</span>
  `;

  slotsEl.innerHTML = "";
  for (const slot of current.slots) {
    const card = document.createElement("div");
    card.className = "slot-card";
    card.innerHTML = `
      <div class="slot-top">
        <span class="slot-code">槽位 ${slot.slot_label} · ${slot.category}</span>
        <span class="ai-tag">${slot.ai_tag}</span>
      </div>
      <div class="slot-name">${slot.name}</div>
      <div class="slot-details">
        <span>NT$ ${slot.price}</span>
        <span>庫存：<strong>${slot.current_quantity} / ${slot.target_quantity}</strong></span>
      </div>
      <div class="slot-actions">
        <button class="btn btn-primary" ${slot.current_quantity <= 0 ? "disabled" : ""} data-consume="${slot.slot_label}">
          模擬取用 (IoT)
        </button>
        <button class="btn btn-accent" ${slot.current_quantity >= slot.target_quantity ? "disabled" : ""} data-restock="${slot.slot_label}">
          補貨
        </button>
      </div>
    `;
    card.querySelector("[data-consume]").onclick = () => consumeSlot(current.room_number, slot.slot_label);
    card.querySelector("[data-restock]").onclick = () => restockSlot(current.room_number, slot.slot_label);
    slotsEl.appendChild(card);
  }
}

function renderLists() {
  const restockEl = document.getElementById("restock-list");
  if (appState.restock_tasks.length === 0) {
    restockEl.innerHTML = `<li class="event-item"><span>所有客房 Minibar 皆為滿倉狀態</span></li>`;
  } else {
    restockEl.innerHTML = appState.restock_tasks
      .map(
        (t) => `
        <li class="event-item">
          <div>
            <strong>Room ${t.room_number} · 槽位 ${t.slot_label}</strong>
            <small>${t.product_name} (缺 ${t.missing_qty} 件)</small>
          </div>
          <button class="btn btn-accent" onclick="restockSlot('${t.room_number}', '${t.slot_label}')">完成補貨</button>
        </li>`
      )
      .join("");
  }

  const eventsEl = document.getElementById("events-list");
  eventsEl.innerHTML = appState.events
    .map(
      (e) => `
      <li class="event-item">
        <div>
          <strong>Room ${e.room_number} · ${e.product_name}</strong>
          <small>${e.event_type} · ${new Date(e.timestamp).toLocaleTimeString()}</small>
        </div>
        <span>+NT$ ${e.amount}</span>
      </li>`
    )
    .join("");
}

function renderAll() {
  renderSession();
  renderStats();
  renderRooms();
  renderLists();
}

document.querySelectorAll("[data-staff]").forEach((btn) => {
  btn.addEventListener("click", () => loginStaff(btn.dataset.staff));
});
document.querySelectorAll("[data-guest]").forEach((btn) => {
  btn.addEventListener("click", () => loginGuest(btn.dataset.guest, btn.dataset.code));
});

checkHealth();
loadState();
