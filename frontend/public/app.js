const ROLE_CONFIG = {
  super_admin: {
    badgeClass: "badge-purple",
    defaultView: "superadmin",
    tabs: [
      { id: "superadmin", label: "多租戶總覽" },
      { id: "hoteladmin", label: "客房模擬冰箱" },
      { id: "frontdesk", label: "櫃台帳務" },
      { id: "housekeeping", label: "房務補貨" },
      { id: "inventory", label: "庫存效期" }
    ]
  },
  hotel_admin: {
    badgeClass: "",
    defaultView: "hoteladmin",
    tabs: [
      { id: "hoteladmin", label: "客房模擬冰箱" },
      { id: "frontdesk", label: "櫃台帳務" },
      { id: "housekeeping", label: "房務補貨" },
      { id: "inventory", label: "庫存效期" }
    ]
  },
  front_desk: {
    badgeClass: "badge-emerald",
    defaultView: "frontdesk",
    tabs: [
      { id: "frontdesk", label: "櫃台帳務" },
      { id: "hoteladmin", label: "客房模擬冰箱" }
    ]
  },
  housekeeping: {
    badgeClass: "badge-amber",
    defaultView: "housekeeping",
    tabs: [{ id: "housekeeping", label: "房務補貨" }]
  },
  inventory_staff: {
    badgeClass: "badge-amber",
    defaultView: "inventory",
    tabs: [{ id: "inventory", label: "庫存效期" }]
  },
  guest: {
    badgeClass: "badge-emerald",
    defaultView: "guest",
    tabs: [{ id: "guest", label: "房客自助服務" }]
  }
};

const ALL_PREF_TAGS = ["無糖低卡", "台灣精釀", "精品黑巧", "晨間提神", "在地茶韻", "氣泡飲品", "堅果小食"];

let appState = {
  demoPassword: "Password123!",
  staffAccounts: [],
  guestAccounts: [],
  selectedAccountId: null,
  authMode: "staff",
  user: null,
  activeView: "hoteladmin",
  selectedRoom: null,
  tenants: [],
  rooms: [],
  events: [],
  products: [],
  restock_tasks: [],
  guest_profile: null,
  ai_recommendations: []
};

async function checkHealth() {
  const pill = document.getElementById("api-status");
  try {
    const res = await fetch("/health");
    const data = await res.json();
    if (res.ok && data.status === "ok") {
      pill.classList.add("ok");
      pill.innerHTML = `<span class="dot"></span><span>API 連線正常</span>`;
    }
  } catch {
    pill.innerHTML = `<span class="dot"></span><span>API 離線</span>`;
  }
}

async function loadDemoAccounts() {
  const res = await fetch("/api/v1/auth/demo-accounts");
  const data = await res.json();
  appState.demoPassword = data.demo_password || "Password123!";
  appState.staffAccounts = data.staff_accounts || [];
  appState.guestAccounts = data.guest_accounts || [];
  renderDemoAccountsGrid();
}

function setAuthMode(mode) {
  appState.authMode = mode;
  document.getElementById("tab-staff-login").classList.toggle("active", mode === "staff");
  document.getElementById("tab-guest-login").classList.toggle("active", mode === "guest");
  document.getElementById("staff-login-form").classList.toggle("hidden", mode !== "staff");
  document.getElementById("guest-login-form").classList.toggle("hidden", mode !== "guest");
  document.getElementById("login-error").classList.add("hidden");
}

function showFillFeedback(message) {
  const el = document.getElementById("fill-feedback");
  el.textContent = message;
  el.classList.remove("hidden");
}

function showLoginError(message) {
  const el = document.getElementById("login-error");
  el.textContent = message;
  el.classList.remove("hidden");
}

function fillAccountIntoForm(account, autoSubmit = false) {
  appState.selectedAccountId = account.id;
  document.getElementById("login-error").classList.add("hidden");

  if (account.role === "guest") {
    setAuthMode("guest");
    document.getElementById("guest-booking-ref").value = account.booking_reference;
    document.getElementById("guest-code").value = account.verification_code;
    showFillFeedback(`已帶入：${account.role_label} (${account.booking_reference} / ${account.verification_code})`);
    renderDemoAccountsGrid();
    if (autoSubmit) {
      submitGuestLogin(account.booking_reference, account.verification_code);
    }
  } else {
    setAuthMode("staff");
    document.getElementById("login-identifier").value = account.username;
    document.getElementById("login-password").value = appState.demoPassword;
    showFillFeedback(`已帶入：${account.role_label} (${account.username} / ${appState.demoPassword})`);
    renderDemoAccountsGrid();
    if (autoSubmit) {
      submitStaffLogin(account.username, appState.demoPassword);
    }
  }
}

function renderDemoAccountsGrid() {
  const grid = document.getElementById("demo-accounts-grid");
  const allAccounts = [...appState.staffAccounts, ...appState.guestAccounts];

  grid.innerHTML = "";
  for (const acc of allAccounts) {
    const cfg = ROLE_CONFIG[acc.role] || { badgeClass: "" };
    const isSelected = appState.selectedAccountId === acc.id;
    const credText =
      acc.role === "guest"
        ? `訂房：<code>${acc.booking_reference}</code> · 房號：<code>${acc.verification_code}</code>`
        : `帳號：<code>${acc.username}</code> · ${acc.tenant_name}`;

    const card = document.createElement("div");
    card.className = `demo-account-card ${isSelected ? "selected" : ""}`;
    card.setAttribute("data-account-id", acc.id);
    card.innerHTML = `
      <div class="demo-card-top">
        <span class="badge ${cfg.badgeClass}">${acc.role_label}</span>
        <button class="btn btn-accent btn-sm" type="button" data-quick-login="${acc.id}">登入</button>
      </div>
      <div class="demo-card-name">${acc.full_name}</div>
      <div class="demo-card-creds">${credText}</div>
    `;

    card.addEventListener("click", (e) => {
      if (e.target.closest("[data-quick-login]")) return;
      fillAccountIntoForm(acc, false);
    });
    card.querySelector("[data-quick-login]").addEventListener("click", (e) => {
      e.stopPropagation();
      fillAccountIntoForm(acc, true);
    });
    grid.appendChild(card);
  }
}

async function submitStaffLogin(identifier, password) {
  const res = await fetch("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, password })
  });
  const data = await res.json();
  if (!res.ok) {
    showLoginError(data.detail || "登入失敗，請檢查帳號密碼");
    return;
  }
  await enterWorkspace(data.user);
}

async function submitGuestLogin(bookingRef, code) {
  const res = await fetch("/api/v1/auth/guest-login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ booking_reference: bookingRef, verification_code: code })
  });
  const data = await res.json();
  if (!res.ok) {
    showLoginError(data.detail || "房客登入驗證失敗");
    return;
  }
  await enterWorkspace(data.user);
}

async function enterWorkspace(user) {
  appState.user = user;
  const roleCfg = ROLE_CONFIG[user.role] || ROLE_CONFIG.hotel_admin;
  appState.activeView = roleCfg.defaultView;
  appState.selectedRoom = user.room_number || null;

  document.getElementById("login-screen").classList.add("hidden");
  document.getElementById("app-shell").classList.remove("hidden");
  document.getElementById("header-user-pill").classList.remove("hidden");
  document.getElementById("btn-switch-account").classList.remove("hidden");

  await loadState();
}

function returnToLogin() {
  appState.user = null;
  document.getElementById("app-shell").classList.add("hidden");
  document.getElementById("login-screen").classList.remove("hidden");
  document.getElementById("header-user-pill").classList.add("hidden");
  document.getElementById("btn-switch-account").classList.add("hidden");
  document.getElementById("header-tenant-pill").textContent = "Hotel 11 Smart Hospitality";
}

async function loadState() {
  if (!appState.user) return;
  const params = new URLSearchParams({
    tenant_slug: appState.user.tenant_slug || "platform",
    role: appState.user.role,
    guest_id: appState.user.role === "guest" ? appState.user.id : ""
  });
  const res = await fetch(`/api/v1/minibar/state?${params.toString()}`);
  const data = await res.json();
  applyStatePayload(data);
}

function applyStatePayload(data) {
  appState.tenants = data.tenants || [];
  appState.rooms = data.rooms || [];
  appState.events = data.events || [];
  appState.products = data.products || [];
  appState.restock_tasks = data.restock_tasks || [];
  appState.guest_profile = data.guest_profile || null;
  appState.ai_recommendations = data.ai_recommendations || [];

  if (!appState.selectedRoom || !appState.rooms.some((r) => r.room_number === appState.selectedRoom)) {
    appState.selectedRoom = appState.rooms[0]?.room_number || null;
  }
  renderWorkspace();
}

function stateBodyExtras() {
  return {
    tenant_slug: appState.user?.tenant_slug || "platform",
    role: appState.user?.role || "",
    guest_id: appState.user?.role === "guest" ? appState.user.id : ""
  };
}

async function consumeSlot(roomNumber, slotLabel) {
  const res = await fetch("/api/v1/minibar/consume", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room_number: roomNumber, slot_label: slotLabel, ...stateBodyExtras() })
  });
  const data = await res.json();
  if (!res.ok) {
    alert(data.detail || "無法執行取用");
    return;
  }
  applyStatePayload(data);
}

async function restockSlot(roomNumber, slotLabel) {
  const res = await fetch("/api/v1/minibar/restock", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room_number: roomNumber, slot_label: slotLabel, ...stateBodyExtras() })
  });
  const data = await res.json();
  if (res.ok) applyStatePayload(data);
}

async function replenishSku(sku) {
  const res = await fetch("/api/v1/inventory/replenish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sku, quantity: 24, ...stateBodyExtras() })
  });
  const data = await res.json();
  if (res.ok) applyStatePayload(data);
}

async function checkoutRoom(roomNumber) {
  const res = await fetch("/api/v1/frontdesk/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room_number: roomNumber, ...stateBodyExtras() })
  });
  const data = await res.json();
  if (res.ok) applyStatePayload(data);
}

async function toggleGuestPreference(tag) {
  if (!appState.guest_profile) return;
  const current = new Set(appState.guest_profile.preferences || []);
  if (current.has(tag)) {
    current.delete(tag);
  } else {
    current.add(tag);
  }
  const res = await fetch("/api/v1/guest/preferences", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ guest_id: appState.guest_profile.id, preferences: [...current] })
  });
  const data = await res.json();
  if (res.ok) applyStatePayload(data);
}

function renderWorkspace() {
  const user = appState.user;
  if (!user) return;

  const cfg = ROLE_CONFIG[user.role] || ROLE_CONFIG.hotel_admin;
  document.getElementById("header-tenant-pill").textContent = user.tenant_name;
  document.getElementById("header-user-label").textContent = `${user.role_label}`;

  const roleBadge = document.getElementById("current-role-badge");
  roleBadge.className = `badge ${cfg.badgeClass}`;
  roleBadge.textContent = user.role_label;

  document.getElementById("workspace-greeting").textContent = user.full_name;
  document.getElementById("current-tenant-label").textContent = `· ${user.tenant_name}`;

  // Clean dropdown role switcher
  const select = document.getElementById("quick-role-select");
  const allAccounts = [...appState.staffAccounts, ...appState.guestAccounts];
  select.innerHTML = allAccounts
    .map((acc) => `<option value="${acc.id}" ${acc.id === user.id ? "selected" : ""}>${acc.role_label} — ${acc.full_name}</option>`)
    .join("");
  select.onchange = () => {
    const found = allAccounts.find((a) => a.id === select.value);
    if (found) enterWorkspace(found);
  };

  // Workspace view tabs
  const tabsEl = document.getElementById("workspace-tabs");
  tabsEl.innerHTML = "";
  for (const tab of cfg.tabs) {
    const btn = document.createElement("button");
    btn.className = `workspace-tab ${appState.activeView === tab.id ? "active" : ""}`;
    btn.textContent = tab.label;
    btn.onclick = () => {
      appState.activeView = tab.id;
      renderWorkspace();
    };
    tabsEl.appendChild(btn);
  }

  const allViews = ["superadmin", "hoteladmin", "frontdesk", "housekeeping", "inventory", "guest"];
  for (const v of allViews) {
    document.getElementById(`view-${v}`).classList.toggle("hidden", appState.activeView !== v);
  }

  if (appState.activeView === "superadmin") renderSuperAdminView();
  if (appState.activeView === "hoteladmin") renderHotelAdminView();
  if (appState.activeView === "frontdesk") renderFrontDeskView();
  if (appState.activeView === "housekeeping") renderHousekeepingView();
  if (appState.activeView === "inventory") renderInventoryView();
  if (appState.activeView === "guest") renderGuestView();
}

function renderSuperAdminView() {
  const totalMrr = appState.tenants.reduce((s, t) => s + t.mrr_twd, 0);
  const totalTrays = appState.tenants.reduce((s, t) => s + t.iot_online_trays, 0);
  const totalContracted = appState.tenants.reduce((s, t) => s + t.rooms_contracted, 0);
  const totalGmv = appState.tenants.reduce((s, t) => s + t.monthly_gmv_twd, 0);

  document.getElementById("superadmin-stats").innerHTML = `
    <div class="stat-card">
      <span class="stat-label">合作飯店數</span>
      <strong class="stat-value primary">${appState.tenants.length} 家</strong>
    </div>
    <div class="stat-card">
      <span class="stat-label">SaaS 月經常性收入 (MRR)</span>
      <strong class="stat-value accent">NT$ ${totalMrr.toLocaleString()}</strong>
    </div>
    <div class="stat-card">
      <span class="stat-label">全平台月消費總額 (GMV)</span>
      <strong class="stat-value">NT$ ${totalGmv.toLocaleString()}</strong>
    </div>
    <div class="stat-card">
      <span class="stat-label">IoT 設備在線率</span>
      <strong class="stat-value accent">${((totalTrays / totalContracted) * 100).toFixed(1)}%</strong>
    </div>
  `;

  document.getElementById("tenants-table").innerHTML = `
    <thead>
      <tr>
        <th>飯店租戶</th>
        <th>所在地</th>
        <th>訂閱方案</th>
        <th>月費 (MRR)</th>
        <th>在線托盤</th>
        <th>本月 GMV</th>
        <th>AI 採用率</th>
        <th>狀態</th>
      </tr>
    </thead>
    <tbody>
      ${appState.tenants
        .map(
          (t) => `
        <tr>
          <td><strong>${t.name}</strong></td>
          <td>${t.city}</td>
          <td><span class="badge">${t.plan}</span></td>
          <td>NT$ ${t.mrr_twd.toLocaleString()}</td>
          <td>${t.iot_online_trays} / ${t.rooms_contracted}</td>
          <td><strong>NT$ ${t.monthly_gmv_twd.toLocaleString()}</strong></td>
          <td><span class="badge badge-emerald">${t.ai_adoption_rate}%</span></td>
          <td><span class="badge badge-emerald">ACTIVE</span></td>
        </tr>`
        )
        .join("")}
    </tbody>
  `;
}

function getSlotItemSvg(category) {
  const cat = (category || "").toLowerCase();
  if (cat.includes("beer")) {
    return `<svg viewBox="0 0 28 38" width="22" height="30" aria-hidden="true">
      <rect x="11" y="2" width="6" height="5" rx="1.5" fill="#d97706"/>
      <path d="M10 7h8l2 7v20a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2V14l2-7z" fill="#b45309" stroke="#f59e0b" stroke-width="1.2"/>
      <rect x="9.5" y="18" width="9" height="10" rx="1.5" fill="#fef3c7"/>
    </svg>`;
  }
  if (cat.includes("wine")) {
    return `<svg viewBox="0 0 28 38" width="22" height="30" aria-hidden="true">
      <rect x="11.5" y="2" width="5" height="6" rx="1" fill="#eab308"/>
      <path d="M11 8h6l2.5 8v18a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V16L11 8z" fill="#065f46" stroke="#10b981" stroke-width="1.1"/>
      <rect x="9.5" y="20" width="9" height="8" rx="1" fill="#fef9c3"/>
    </svg>`;
  }
  if (cat.includes("snack")) {
    return `<svg viewBox="0 0 28 38" width="22" height="30" aria-hidden="true">
      <rect x="5" y="7" width="18" height="24" rx="3" fill="#7c2d12" stroke="#fb923c" stroke-width="1.2"/>
      <rect x="7.5" y="11" width="13" height="10" rx="1.5" fill="#f97316"/>
    </svg>`;
  }
  if (cat.includes("coffee") || cat.includes("tea")) {
    return `<svg viewBox="0 0 28 38" width="22" height="30" aria-hidden="true">
      <rect x="10" y="3" width="8" height="4" rx="1" fill="#0284c7"/>
      <rect x="7" y="7" width="14" height="27" rx="3.5" fill="#334155" stroke="#38bdf8" stroke-width="1.2"/>
      <rect x="8.5" y="14" width="11" height="12" rx="1.5" fill="#0ea5e9"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 28 38" width="22" height="30" aria-hidden="true">
    <rect x="7" y="5" width="14" height="29" rx="3.5" fill="#0284c7" stroke="#7dd3fc" stroke-width="1.2"/>
    <rect x="9" y="13" width="10" height="13" rx="2" fill="#10b981"/>
  </svg>`;
}

function renderFridgeSimulator(containerEl, room, { isGuest = false } = {}) {
  containerEl.className = "fridge-simulator-wrap";
  if (!room) {
    containerEl.innerHTML = "";
    return;
  }

  const slotCardsHtml = room.slots
    .map((slot) => {
      const stockClass =
        slot.current_quantity <= 0
          ? "empty-stock"
          : slot.current_quantity < slot.target_quantity
            ? "low-stock"
            : "";

      let iconsHtml = "";
      for (let i = 0; i < slot.target_quantity; i++) {
        const isEmpty = i >= slot.current_quantity;
        iconsHtml += `<span class="tray-item-icon ${isEmpty ? "empty-ghost" : ""}">${getSlotItemSvg(slot.category)}</span>`;
      }

      return `
        <div class="fridge-slot-overlay fridge-slot-${slot.slot_label} ${stockClass}">
          <div class="fridge-slot-head">
            <span class="fridge-slot-label">
              <span class="sensor-led"></span>
              槽位 ${slot.slot_label} · ${slot.category}
            </span>
            <span class="fridge-qty-pill">${slot.current_quantity} / ${slot.target_quantity}</span>
          </div>
          <div class="fridge-visual-row">
            <div class="fridge-items-tray">${iconsHtml}</div>
            <div class="fridge-item-meta">
              <div class="fridge-item-name" title="${slot.name}">${slot.name}</div>
              <div class="fridge-item-price">
                <span>NT$ ${slot.price}</span>
                <span>${slot.ai_tag}</span>
              </div>
            </div>
          </div>
          <div class="fridge-slot-btns">
            <button class="btn btn-primary" ${slot.current_quantity <= 0 ? "disabled" : ""} data-fridge-consume="${slot.slot_label}">
              ${isGuest ? "模擬拿取" : "模擬取用"}
            </button>
            ${
              isGuest
                ? ""
                : `<button class="btn btn-accent" ${slot.current_quantity >= slot.target_quantity ? "disabled" : ""} data-fridge-restock="${slot.slot_label}">補貨</button>`
            }
          </div>
        </div>
      `;
    })
    .join("");

  containerEl.innerHTML = `
    <div class="fridge-stage">
      <img class="fridge-bg-img" src="/images/minibar-fridge.jpg" alt="智慧模擬冰箱" />
      <span class="fridge-zone-badge interior">冷藏層架 (A1 / A2)</span>
      <span class="fridge-zone-badge door">門邊置物架 (B1 / B2)</span>
      ${slotCardsHtml}
      <div class="fridge-bottom-hud">
        <span><strong>智慧模擬冰箱</strong> · 設備 <code>${room.device_uid}</code> (${room.voltage}V)</span>
        <span>🟢 滿倉 &nbsp; 🟡 待補 &nbsp; 🔴 空槽</span>
      </div>
    </div>
  `;

  containerEl.querySelectorAll("[data-fridge-consume]").forEach((btn) => {
    btn.onclick = () => consumeSlot(room.room_number, btn.getAttribute("data-fridge-consume"));
  });
  containerEl.querySelectorAll("[data-fridge-restock]").forEach((btn) => {
    btn.onclick = () => restockSlot(room.room_number, btn.getAttribute("data-fridge-restock"));
  });
}

function renderHotelAdminView() {
  const onlineCount = appState.rooms.filter((r) => r.is_online).length;
  const revenue = appState.events.reduce((sum, e) => sum + Number(e.amount || 0), 0);

  document.getElementById("hotel-stats-grid").innerHTML = `
    <div class="stat-card">
      <span class="stat-label">線上 IoT 托盤</span>
      <strong class="stat-value accent">${onlineCount} / ${appState.rooms.length}</strong>
    </div>
    <div class="stat-card">
      <span class="stat-label">待補貨槽位</span>
      <strong class="stat-value warning">${appState.restock_tasks.length} 項</strong>
    </div>
    <div class="stat-card">
      <span class="stat-label">感測事件數</span>
      <strong class="stat-value primary">${appState.events.length} 筆</strong>
    </div>
    <div class="stat-card">
      <span class="stat-label">累計消費金額</span>
      <strong class="stat-value accent">NT$ ${revenue.toLocaleString()}</strong>
    </div>
  `;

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
      renderHotelAdminView();
    };
    tabsEl.appendChild(btn);
  }

  const current = appState.rooms.find((r) => r.room_number === appState.selectedRoom) || appState.rooms[0];
  if (current) {
    metaEl.innerHTML = `
      <span>房型：<strong>${current.room_type}</strong></span>
      <span>住客：<strong>${current.guest_name || "待入住"}</strong></span>
      <span>設備：<code>${current.device_uid}</code> · ${current.voltage}V</span>
    `;
    renderFridgeSimulator(slotsEl, current, { isGuest: false });
  }

  const barsEl = document.getElementById("sku-analytics-bars");
  const topProducts = [...appState.products].slice(0, 5);
  const maxMargin = Math.max(...topProducts.map((p) => p.price - p.cost), 1);
  barsEl.innerHTML = topProducts
    .map((p) => {
      const margin = p.price - p.cost;
      const pct = Math.round((margin / maxMargin) * 100);
      return `
        <div class="bar-row">
          <div class="bar-label-row">
            <span>${p.name}</span>
            <strong>NT$ ${margin} (${Math.round((margin / p.price) * 100)}%)</strong>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        </div>
      `;
    })
    .join("");

  const eventsEl = document.getElementById("events-list");
  eventsEl.innerHTML = appState.events
    .map(
      (e) => `
      <li class="event-item">
        <div>
          <strong>Room ${e.room_number} · ${e.product_name}</strong>
          <small>${e.event_type} · ${new Date(e.timestamp).toLocaleTimeString()}</small>
        </div>
        <span style="color:var(--accent);font-weight:700;">+NT$ ${e.amount}</span>
      </li>`
    )
    .join("");
}

function renderFrontDeskView() {
  const occupied = appState.rooms.filter((r) => r.occupancy_status === "occupied");
  const totalBilling = appState.events.reduce((s, e) => s + Number(e.amount || 0), 0);
  const unsettled = appState.events.filter((e) => e.billing_status !== "settled").length;

  document.getElementById("frontdesk-stats").innerHTML = `
    <div class="stat-card">
      <span class="stat-label">入住中客房</span>
      <strong class="stat-value primary">${occupied.length} / ${appState.rooms.length}</strong>
    </div>
    <div class="stat-card">
      <span class="stat-label">待結算明細</span>
      <strong class="stat-value warning">${unsettled} 筆</strong>
    </div>
    <div class="stat-card">
      <span class="stat-label">應收總額</span>
      <strong class="stat-value accent">NT$ ${totalBilling.toLocaleString()}</strong>
    </div>
    <div class="stat-card">
      <span class="stat-label">平均核帳耗時</span>
      <strong class="stat-value accent">0.8 秒</strong>
    </div>
  `;

  const folioGrid = document.getElementById("frontdesk-folio-grid");
  folioGrid.innerHTML = appState.rooms
    .map((room) => {
      const roomEvents = appState.events.filter((e) => e.room_number === room.room_number);
      const roomTotal = roomEvents.reduce((s, e) => s + Number(e.amount || 0), 0);
      const isSettled = room.payment_status.includes("Settled");
      return `
        <div class="folio-card">
          <div class="folio-header">
            <div>
              <strong>Room ${room.room_number} · ${room.room_type}</strong>
              <div class="muted">${room.guest_name ? `${room.guest_name} (${room.booking_reference})` : "空房"}</div>
            </div>
            <span class="badge ${isSettled ? "badge-emerald" : ""}">${room.payment_status}</span>
          </div>
          <ul class="folio-items">
            ${
              roomEvents.length === 0
                ? `<li class="muted"><span>無消費紀錄</span><span>NT$ 0</span></li>`
                : roomEvents
                    .map(
                      (ev) => `
                  <li>
                    <span>${ev.product_name} (${ev.slot_label})</span>
                    <strong>NT$ ${ev.amount}</strong>
                  </li>`
                    )
                    .join("")
            }
          </ul>
          <div class="folio-footer">
            <div>
              <span class="muted">合計：</span>
              <strong style="font-size:1.05rem;color:var(--accent);">NT$ ${roomTotal.toLocaleString()}</strong>
            </div>
            <button
              class="btn btn-primary btn-sm"
              ${!room.guest_name || isSettled ? "disabled" : ""}
              onclick="checkoutRoom('${room.room_number}')"
            >
              ${isSettled ? "已結清" : "一鍵結算"}
            </button>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderHousekeepingView() {
  const pendingCount = appState.restock_tasks.length;
  const highPriority = appState.restock_tasks.filter((t) => t.priority === "high").length;

  document.getElementById("housekeeping-stats").innerHTML = `
    <div class="stat-card">
      <span class="stat-label">待補貨槽位</span>
      <strong class="stat-value warning">${pendingCount} 項</strong>
    </div>
    <div class="stat-card">
      <span class="stat-label">急補任務</span>
      <strong class="stat-value" style="color:var(--danger);">${highPriority} 項</strong>
    </div>
    <div class="stat-card">
      <span class="stat-label">已滿倉客房</span>
      <strong class="stat-value accent">${appState.rooms.length - new Set(appState.restock_tasks.map((t) => t.room_number)).size} / ${appState.rooms.length}</strong>
    </div>
    <div class="stat-card">
      <span class="stat-label">節省巡房工時</span>
      <strong class="stat-value primary">68%</strong>
    </div>
  `;

  const listEl = document.getElementById("housekeeping-task-list");
  if (pendingCount === 0) {
    listEl.innerHTML = `<li class="event-item"><span>所有客房皆已滿倉</span><span class="badge badge-emerald">完成</span></li>`;
  } else {
    listEl.innerHTML = appState.restock_tasks
      .map(
        (t) => `
        <li class="event-item">
          <div>
            <strong>${t.floor_number}F · Room ${t.room_number} · 槽位 ${t.slot_label}</strong>
            <small>${t.product_name} (缺 ${t.missing_qty} 件)</small>
          </div>
          <div style="display:flex;align-items:center;gap:0.45rem;">
            <span class="badge ${t.priority === "high" ? "badge-danger" : "badge-amber"}">${t.priority === "high" ? "急件" : "一般"}</span>
            <button class="btn btn-accent btn-sm" onclick="restockSlot('${t.room_number}', '${t.slot_label}')">完成補貨</button>
          </div>
        </li>`
      )
      .join("");
  }

  const readyEl = document.getElementById("housekeeping-room-status");
  readyEl.innerHTML = appState.rooms
    .map((r) => {
      const missingInRoom = appState.restock_tasks.filter((t) => t.room_number === r.room_number).length;
      return `
        <div class="readiness-item">
          <div>
            <strong>Room ${r.room_number}</strong> <span class="muted">(${r.room_type})</span>
          </div>
          <span class="badge ${missingInRoom > 0 ? "badge-amber" : "badge-emerald"}">
            ${missingInRoom > 0 ? `需補 ${missingInRoom} 項` : "滿倉"}
          </span>
        </div>
      `;
    })
    .join("");
}

function renderInventoryView() {
  const lowStock = appState.products.filter((p) => p.warehouse_stock <= p.min_threshold).length;
  const nearExpiry = appState.products.filter((p) => p.expiry_days <= 21).length;
  const avgMargin = Math.round(
    appState.products.reduce((s, p) => s + ((p.price - p.cost) / p.price) * 100, 0) / Math.max(appState.products.length, 1)
  );

  document.getElementById("inventory-stats").innerHTML = `
    <div class="stat-card">
      <span class="stat-label">SKU 品項數</span>
      <strong class="stat-value primary">${appState.products.length} 項</strong>
    </div>
    <div class="stat-card">
      <span class="stat-label">低於安全庫存</span>
      <strong class="stat-value warning">${lowStock} 項</strong>
    </div>
    <div class="stat-card">
      <span class="stat-label">即期品 (≤ 21 天)</span>
      <strong class="stat-value" style="color:var(--danger);">${nearExpiry} 項</strong>
    </div>
    <div class="stat-card">
      <span class="stat-label">平均毛利率</span>
      <strong class="stat-value accent">${avgMargin}%</strong>
    </div>
  `;

  document.getElementById("inventory-table").innerHTML = `
    <thead>
      <tr>
        <th>SKU</th>
        <th>商品名稱</th>
        <th>分類</th>
        <th>售價 (毛利)</th>
        <th>倉儲庫存</th>
        <th>效期</th>
        <th>操作</th>
      </tr>
    </thead>
    <tbody>
      ${appState.products
        .map((p) => {
          const marginPct = Math.round(((p.price - p.cost) / p.price) * 100);
          const isLow = p.warehouse_stock <= p.min_threshold;
          const expiryClass = p.expiry_days <= 21 ? "badge-danger" : p.expiry_days <= 45 ? "badge-amber" : "badge-emerald";
          return `
            <tr>
              <td><code>${p.sku}</code></td>
              <td><strong>${p.name}</strong></td>
              <td>${p.category}</td>
              <td>NT$ ${p.price} <span class="badge badge-emerald">${marginPct}%</span></td>
              <td>
                <strong style="color:${isLow ? "var(--warning)" : "var(--text)"};">${p.warehouse_stock}</strong>
                <span class="muted">/ ${p.min_threshold}</span>
              </td>
              <td><span class="badge ${expiryClass}">剩 ${p.expiry_days} 天</span></td>
              <td><button class="btn btn-accent btn-sm" onclick="replenishSku('${p.sku}')">補庫 +24</button></td>
            </tr>
          `;
        })
        .join("")}
    </tbody>
  `;
}

function renderGuestView() {
  const guest = appState.guest_profile || appState.user;
  const room = appState.rooms.find((r) => r.room_number === guest.room_number) || appState.rooms[0];
  const guestEvents = appState.events.filter((e) => e.room_number === guest.room_number);
  const total = guestEvents.reduce((s, e) => s + Number(e.amount || 0), 0);

  document.getElementById("guest-welcome-card").innerHTML = `
    <div>
      <div class="role-line">
        <span class="badge badge-emerald">Room ${guest.room_number}</span>
        <code>${guest.booking_reference}</code>
      </div>
      <strong style="font-size:1.1rem;">${guest.full_name} · ${guest.tenant_name}</strong>
    </div>
    <div style="text-align:right;">
      <div class="muted">${guest.payment_method || "Visa •••• 4242"}</div>
      <span class="badge badge-emerald">退房自動結算</span>
    </div>
  `;

  const prefsEl = document.getElementById("guest-pref-chips");
  const activePrefs = new Set(guest.preferences || []);
  prefsEl.innerHTML = "";
  for (const tag of ALL_PREF_TAGS) {
    const btn = document.createElement("button");
    btn.className = `pref-chip ${activePrefs.has(tag) ? "active" : ""}`;
    btn.textContent = `${activePrefs.has(tag) ? "✓ " : "+ "}${tag}`;
    btn.onclick = () => toggleGuestPreference(tag);
    prefsEl.appendChild(btn);
  }

  document.getElementById("guest-ai-recs").innerHTML = appState.ai_recommendations
    .map(
      (rec) => `
      <div class="ai-rec-card">
        <div class="ai-rec-top">
          <span class="badge">${rec.category}</span>
          <span class="match-score">${rec.match_score}% 契合</span>
        </div>
        <div class="slot-name">${rec.name}</div>
        <div class="ai-reason">${rec.reason}</div>
        <div class="slot-details">
          <span>NT$ ${rec.price}</span>
        </div>
      </div>
    `
    )
    .join("");

  const guestSlotsEl = document.getElementById("guest-slots-grid");
  renderFridgeSimulator(guestSlotsEl, room, { isGuest: true });

  document.getElementById("guest-folio-total").innerHTML = `
    <span class="muted">目前累計 (${guestEvents.length} 筆)</span>
    <strong style="font-size:1.35rem;color:var(--accent);">NT$ ${total.toLocaleString()}</strong>
  `;

  document.getElementById("guest-folio-list").innerHTML =
    guestEvents.length === 0
      ? `<li class="event-item"><span>尚無消費紀錄</span><span>NT$ 0</span></li>`
      : guestEvents
          .map(
            (e) => `
          <li class="event-item">
            <div>
              <strong>${e.product_name}</strong>
              <small>槽位 ${e.slot_label} · ${new Date(e.timestamp).toLocaleTimeString()}</small>
            </div>
            <span style="color:var(--accent);font-weight:700;">NT$ ${e.amount}</span>
          </li>`
          )
          .join("");
}

// Event Listeners
document.getElementById("tab-staff-login").addEventListener("click", () => setAuthMode("staff"));
document.getElementById("tab-guest-login").addEventListener("click", () => setAuthMode("guest"));

document.getElementById("toggle-password").addEventListener("click", () => {
  const pwInput = document.getElementById("login-password");
  const btn = document.getElementById("toggle-password");
  if (pwInput.type === "password") {
    pwInput.type = "text";
    btn.textContent = "隱藏";
  } else {
    pwInput.type = "password";
    btn.textContent = "顯示";
  }
});

document.getElementById("staff-login-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const id = document.getElementById("login-identifier").value.trim();
  const pw = document.getElementById("login-password").value;
  submitStaffLogin(id, pw);
});

document.getElementById("guest-login-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const ref = document.getElementById("guest-booking-ref").value.trim();
  const code = document.getElementById("guest-code").value.trim();
  submitGuestLogin(ref, code);
});

document.getElementById("btn-switch-account").addEventListener("click", returnToLogin);

// Init
checkHealth();
loadDemoAccounts();
