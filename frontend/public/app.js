const ROLE_CONFIG = {
  super_admin: {
    badgeClass: "badge-purple",
    defaultView: "superadmin",
    tabs: [
      { id: "superadmin", label: "多租戶 SaaS 營運中心" },
      { id: "hoteladmin", label: "全域客房 IoT 監控" },
      { id: "frontdesk", label: "櫃台帳務預覽" },
      { id: "housekeeping", label: "房務補貨檢視" },
      { id: "inventory", label: "全平台庫存主檔" }
    ]
  },
  hotel_admin: {
    badgeClass: "",
    defaultView: "hoteladmin",
    tabs: [
      { id: "hoteladmin", label: "飯店營運與 IoT 監控" },
      { id: "frontdesk", label: "櫃台入住與帳務" },
      { id: "housekeeping", label: "房務智慧補貨" },
      { id: "inventory", label: "庫存與 FEFO 效期" }
    ]
  },
  front_desk: {
    badgeClass: "badge-emerald",
    defaultView: "frontdesk",
    tabs: [
      { id: "frontdesk", label: "櫃台住客與帳務核對" },
      { id: "hoteladmin", label: "客房即時狀態" }
    ]
  },
  housekeeping: {
    badgeClass: "badge-amber",
    defaultView: "housekeeping",
    tabs: [{ id: "housekeeping", label: "房務智慧補貨任務" }]
  },
  inventory_staff: {
    badgeClass: "badge-amber",
    defaultView: "inventory",
    tabs: [{ id: "inventory", label: "SKU 庫存與效期管理" }]
  },
  guest: {
    badgeClass: "badge-emerald",
    defaultView: "guest",
    tabs: [{ id: "guest", label: "房客 AI 禮賓與帳單" }]
  }
};

const ALL_PREF_TAGS = ["無糖低卡", "台灣精釀", "精品黑巧", "晨間提神", "在地茶韻", "氣泡飲品", "堅果小食", "VIP 精選"];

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
      pill.innerHTML = `<span class="dot"></span><span>Worker API Online (${data.version})</span>`;
    }
  } catch {
    pill.innerHTML = `<span class="dot"></span><span>API Offline</span>`;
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
    showFillFeedback(`已帶入房客測試帳號：【${account.role_label}】訂房代號 ${account.booking_reference} / 房號驗證碼 ${account.verification_code}`);
    renderDemoAccountsGrid();
    if (autoSubmit) {
      submitGuestLogin(account.booking_reference, account.verification_code);
    }
  } else {
    setAuthMode("staff");
    document.getElementById("login-identifier").value = account.username;
    document.getElementById("login-password").value = appState.demoPassword;
    showFillFeedback(`已帶入測試帳號：【${account.role_label}】帳號 ${account.username} (${account.email}) / 密碼 ${appState.demoPassword}`);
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
        ? `訂房代號: <code>${acc.booking_reference}</code> · 驗證碼: <code>${acc.verification_code}</code>`
        : `帳號: <code>${acc.username}</code> · 密碼: <code>${appState.demoPassword}</code>`;

    const card = document.createElement("div");
    card.className = `demo-account-card ${isSelected ? "selected" : ""}`;
    card.setAttribute("data-account-id", acc.id);
    card.innerHTML = `
      <div class="demo-card-top">
        <span class="badge ${cfg.badgeClass}">${acc.role_label}</span>
        <button class="btn btn-accent btn-sm" type="button" data-quick-login="${acc.id}">一鍵登入</button>
      </div>
      <div class="demo-card-name">${acc.full_name}</div>
      <div class="demo-card-creds">${credText}</div>
      <div class="demo-card-desc">${acc.description}</div>
      <div class="demo-card-footer">
        <span class="demo-card-tenant">${acc.tenant_name}</span>
        <span class="muted" style="font-size:0.72rem;">${isSelected ? "✓ 已帶入表單" : "點選帶入帳號"}</span>
      </div>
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
  document.getElementById("header-tenant-pill").textContent = "Multi-Tenant AIoT SaaS";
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
  document.getElementById("header-user-label").textContent = `${user.role_label} · ${user.full_name}`;

  const roleBadge = document.getElementById("current-role-badge");
  roleBadge.className = `badge ${cfg.badgeClass}`;
  roleBadge.textContent = `${user.role.toUpperCase()} · ${user.role_label}`;

  document.getElementById("current-tenant-label").textContent = `所屬租戶：${user.tenant_name}`;
  document.getElementById("workspace-greeting").textContent = `${user.full_name} 的專屬營運視角`;
  document.getElementById("workspace-perms").textContent = user.description;

  // Quick switch mini pills
  const miniPills = document.getElementById("mini-role-pills");
  const allAccounts = [...appState.staffAccounts, ...appState.guestAccounts];
  miniPills.innerHTML = "";
  for (const acc of allAccounts) {
    const btn = document.createElement("button");
    btn.className = `btn btn-sm ${acc.id === user.id ? "btn-primary" : ""}`;
    btn.textContent = acc.role_label.replace(" · Room ", " ");
    btn.onclick = () => enterWorkspace(acc);
    miniPills.appendChild(btn);
  }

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

  // Toggle views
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
      <span class="stat-label">合作飯店租戶數 (Active Tenants)</span>
      <strong class="stat-value primary">${appState.tenants.length} 家飯店</strong>
      <span class="stat-sub">合約導入總房數 ${totalContracted} 間</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">平台 SaaS 月經常性收入 (MRR)</span>
      <strong class="stat-value accent">NT$ ${totalMrr.toLocaleString()}</strong>
      <span class="stat-sub">ARR 年化訂閱約 NT$ ${(totalMrr * 12).toLocaleString()}</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">全平台月消費總額 (Monthly GMV)</span>
      <strong class="stat-value">NT$ ${totalGmv.toLocaleString()}</strong>
      <span class="stat-sub">含交易抽成與選品增值營收</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">IoT 智慧托盤全網在線率</span>
      <strong class="stat-value accent">${((totalTrays / totalContracted) * 100).toFixed(1)}%</strong>
      <span class="stat-sub">${totalTrays} / ${totalContracted} 台 ESP32 設備上線</span>
    </div>
  `;

  document.getElementById("tenants-table").innerHTML = `
    <thead>
      <tr>
        <th>飯店租戶名稱</th>
        <th>所在地</th>
        <th>訂閱方案</th>
        <th>月費 (MRR)</th>
        <th>在線托盤 / 房數</th>
        <th>本月 Minibar GMV</th>
        <th>AI 推薦採用率</th>
        <th>退房權限策略</th>
        <th>狀態</th>
      </tr>
    </thead>
    <tbody>
      ${appState.tenants
        .map(
          (t) => `
        <tr>
          <td><strong>${t.name}</strong><br/><small class="muted"><code>${t.slug}</code></small></td>
          <td>${t.city}</td>
          <td><span class="badge">${t.plan}</span></td>
          <td>NT$ ${t.mrr_twd.toLocaleString()}</td>
          <td>${t.iot_online_trays} / ${t.rooms_contracted}</td>
          <td><strong>NT$ ${t.monthly_gmv_twd.toLocaleString()}</strong></td>
          <td><span class="badge badge-emerald">${t.ai_adoption_rate}%</span></td>
          <td><code>${t.checkout_policy}</code></td>
          <td><span class="badge badge-emerald">${t.status.toUpperCase()}</span></td>
        </tr>`
        )
        .join("")}
    </tbody>
  `;

  document.getElementById("platform-health-grid").innerHTML = `
    <div class="health-box">
      <h4>IoT MQTT Telemetry Bus</h4>
      <p class="muted">ESP32 + Load Cell + RFID 雙模感測，平均入帳延遲 <strong>0.85s</strong>，斷線自動緩存重傳零漏單。</p>
    </div>
    <div class="health-box">
      <h4>Explainable AI Engine (LightFM)</h4>
      <p class="muted">依據房客標籤、入住房型與即期商品動態推薦，平均提升 <strong>+34.2%</strong> 客房轉化率。</p>
    </div>
    <div class="health-box">
      <h4>Multi-Tenant RBAC &amp; Security</h4>
      <p class="muted">6 種角色權限隔離、JWT + MFA + 預授權 Token 支付合規，100% 阻斷跨飯店資料越權存取。</p>
    </div>
  `;
}

function getSlotItemSvg(category) {
  const cat = (category || "").toLowerCase();
  if (cat.includes("beer")) {
    return `<svg viewBox="0 0 28 38" width="24" height="34" aria-hidden="true">
      <rect x="11" y="2" width="6" height="5" rx="1.5" fill="#fbbf24"/>
      <path d="M10 7h8l2 7v20a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2V14l2-7z" fill="#b45309" stroke="#fcd34d" stroke-width="1.2"/>
      <rect x="9.5" y="18" width="9" height="10" rx="1.5" fill="#fef3c7"/>
      <circle cx="14" cy="23" r="2.2" fill="#d97706"/>
    </svg>`;
  }
  if (cat.includes("wine")) {
    return `<svg viewBox="0 0 28 38" width="24" height="34" aria-hidden="true">
      <rect x="11.5" y="2" width="5" height="6" rx="1" fill="#fde047"/>
      <path d="M11 8h6l2.5 8v18a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V16L11 8z" fill="#065f46" stroke="#a7f3d0" stroke-width="1.1"/>
      <rect x="9.5" y="20" width="9" height="8" rx="1" fill="#fef9c3"/>
    </svg>`;
  }
  if (cat.includes("snack")) {
    return `<svg viewBox="0 0 28 38" width="24" height="34" aria-hidden="true">
      <rect x="5" y="7" width="18" height="24" rx="3" fill="#7c2d12" stroke="#fdba74" stroke-width="1.2"/>
      <rect x="7.5" y="11" width="13" height="10" rx="1.5" fill="#fb923c"/>
      <line x1="8" y1="25" x2="20" y2="25" stroke="#fed7aa" stroke-width="1.5"/>
    </svg>`;
  }
  if (cat.includes("coffee") || cat.includes("tea")) {
    return `<svg viewBox="0 0 28 38" width="24" height="34" aria-hidden="true">
      <rect x="10" y="3" width="8" height="4" rx="1" fill="#38bdf8"/>
      <rect x="7" y="7" width="14" height="27" rx="3.5" fill="#334155" stroke="#7dd3fc" stroke-width="1.2"/>
      <rect x="8.5" y="14" width="11" height="12" rx="1.5" fill="#0ea5e9" opacity="0.85"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 28 38" width="24" height="34" aria-hidden="true">
    <rect x="7" y="5" width="14" height="29" rx="3.5" fill="#0284c7" stroke="#bae6fd" stroke-width="1.2"/>
    <rect x="9" y="13" width="10" height="13" rx="2" fill="#34d399" opacity="0.9"/>
    <circle cx="14" cy="19.5" r="2.5" fill="#fef08a"/>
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
        iconsHtml += `<span class="tray-item-icon ${isEmpty ? "empty-ghost" : ""}" title="${isEmpty ? "已取用 (待補貨)" : slot.name}">${getSlotItemSvg(slot.category)}</span>`;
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
                <span style="color:var(--accent);">${slot.ai_tag}</span>
              </div>
            </div>
          </div>
          <div class="fridge-slot-btns">
            <button class="btn btn-primary" ${slot.current_quantity <= 0 ? "disabled" : ""} data-fridge-consume="${slot.slot_label}">
              ${isGuest ? "模擬拿取體驗" : "模擬拿取 (IoT)"}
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

  const legendHtml = room.slots
    .map(
      (s) => `
      <div class="fridge-legend-item">
        <strong style="color:var(--primary);">槽位 ${s.slot_label}</strong> · <span>${s.category}</span>
        <div class="muted" style="font-size:0.72rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${s.name}</div>
        <div style="font-size:0.71rem;color:var(--accent);">NT$ ${s.price} · ${s.ai_tag}</div>
      </div>
    `
    )
    .join("");

  containerEl.innerHTML = `
    <div class="fridge-stage">
      <img class="fridge-bg-img" src="/images/minibar-fridge.jpg" alt="AI Smart Minibar 模擬冰箱" />
      <span class="fridge-zone-badge interior">冷藏層架感測區 (A1 / A2)</span>
      <span class="fridge-zone-badge door">門邊置物感測區 (B1 / B2)</span>
      ${slotCardsHtml}
      <div class="fridge-bottom-hud">
        <span><strong>ESP32 智慧模擬冰箱</strong> · 設備 <code>${room.device_uid}</code> (${room.voltage}V)</span>
        <span>🟢 滿倉 &nbsp; 🟡 缺貨待補 &nbsp; 🔴 已清空</span>
      </div>
    </div>
    <div class="fridge-legend-grid">${legendHtml}</div>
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
      <span class="stat-label">線上 IoT 智慧托盤</span>
      <strong class="stat-value accent">${onlineCount} / ${appState.rooms.length}</strong>
      <span class="stat-sub">ESP32-S3 雙模感測連線正常</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">待補貨槽位 (Restock Tasks)</span>
      <strong class="stat-value warning">${appState.restock_tasks.length} 項</strong>
      <span class="stat-sub">已自動派送至房務行動端</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">即時消費感測事件</span>
      <strong class="stat-value primary">${appState.events.length} 筆</strong>
      <span class="stat-sub">含重量差與 RFID 離櫃驗證</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">累計消費金額 (TWD)</span>
      <strong class="stat-value accent">NT$ ${revenue.toLocaleString()}</strong>
      <span class="stat-sub">平均預估毛利率 64.5%</span>
    </div>
  `;

  // Rooms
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
      <span>房型：<strong>${current.room_type}</strong> (${current.occupancy_status})</span>
      <span>住客：<strong>${current.guest_name || "空房待入住"}</strong></span>
      <span>IoT 設備：<code>${current.device_uid}</code> · ${current.voltage}V · RSSI ${current.rssi}dBm</span>
    `;
    renderFridgeSimulator(slotsEl, current, { isGuest: false });
  }

  // SKU Analytics Bars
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
            <strong>毛利 NT$ ${margin} (${Math.round((margin / p.price) * 100)}%)</strong>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        </div>
      `;
    })
    .join("");

  // Events list
  const eventsEl = document.getElementById("events-list");
  eventsEl.innerHTML = appState.events
    .map(
      (e) => `
      <li class="event-item">
        <div>
          <strong>Room ${e.room_number} · ${e.product_name}</strong>
          <small>${e.event_type} · ${e.billing_status} · ${new Date(e.timestamp).toLocaleTimeString()}</small>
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
      <span class="stat-label">目前入住中客房</span>
      <strong class="stat-value primary">${occupied.length} / ${appState.rooms.length} 間</strong>
      <span class="stat-sub">預授權支付 Token 已啟用</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">待結算消費筆數</span>
      <strong class="stat-value warning">${unsettled} 筆</strong>
      <span class="stat-sub">退房時自動併入房帳</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">今日 Minibar 應收總額</span>
      <strong class="stat-value accent">NT$ ${totalBilling.toLocaleString()}</strong>
      <span class="stat-sub">零人工紙本遺漏風險</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">平均退房核帳耗時</span>
      <strong class="stat-value accent">0.8 秒</strong>
      <span class="stat-sub">較傳統人工查房節省 6 分鐘/房</span>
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
              <div class="muted">${room.guest_name ? `住客：${room.guest_name} (${room.booking_reference})` : "目前空房 (Vacant Clean)"}</div>
            </div>
            <span class="badge ${isSettled ? "badge-emerald" : ""}">${room.payment_status}</span>
          </div>
          <ul class="folio-items">
            ${
              roomEvents.length === 0
                ? `<li class="muted"><span>尚無 Minibar 消費紀錄</span><span>NT$ 0</span></li>`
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
              <span class="muted">合計應收：</span>
              <strong style="font-size:1.1rem;color:var(--accent);">NT$ ${roomTotal.toLocaleString()}</strong>
            </div>
            <button
              class="btn btn-primary btn-sm"
              ${!room.guest_name || isSettled ? "disabled" : ""}
              onclick="checkoutRoom('${room.room_number}')"
            >
              ${isSettled ? "已完成退房結算" : "一鍵結算並核銷帳單"}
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
      <span class="stat-label">待補貨槽位任務</span>
      <strong class="stat-value warning">${pendingCount} 項</strong>
      <span class="stat-sub">僅需前往缺貨客房，免逐間敲門</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">高優先級急補任務</span>
      <strong class="stat-value" style="color:var(--danger);">${highPriority} 項</strong>
      <span class="stat-sub">缺貨達 2 件以上立即提醒</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">已滿倉整備客房</span>
      <strong class="stat-value accent">${appState.rooms.length - new Set(appState.restock_tasks.map((t) => t.room_number)).size} / ${appState.rooms.length}</strong>
      <span class="stat-sub">即時回傳前台可入住狀態</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">預估節省房務工時</span>
      <strong class="stat-value primary">68%</strong>
      <span class="stat-sub">系統自動產出補貨推車揀貨單</span>
    </div>
  `;

  const listEl = document.getElementById("housekeeping-task-list");
  if (pendingCount === 0) {
    listEl.innerHTML = `<li class="event-item"><span>目前所有負責樓層 Minibar 皆為滿倉狀態 ✓</span><span class="badge badge-emerald">All Clear</span></li>`;
  } else {
    listEl.innerHTML = appState.restock_tasks
      .map(
        (t) => `
        <li class="event-item">
          <div>
            <strong>${t.floor_number}F · Room ${t.room_number} · 槽位 ${t.slot_label}</strong>
            <small>需補貨：${t.product_name} (缺 ${t.missing_qty} 件 · SKU: ${t.sku})</small>
          </div>
          <div style="display:flex;align-items:center;gap:0.5rem;">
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
            <div class="muted" style="font-size:0.75rem;">設備 ${r.device_uid} · ${r.occupancy_status}</div>
          </div>
          <span class="badge ${missingInRoom > 0 ? "badge-amber" : "badge-emerald"}">
            ${missingInRoom > 0 ? `需補 ${missingInRoom} 槽位` : "滿倉就緒"}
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
      <span class="stat-label">納管 SKU 品項總數</span>
      <strong class="stat-value primary">${appState.products.length} 項</strong>
      <span class="stat-sub">皆已綁定 RFID / 條碼序號</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">低於安全庫存預警</span>
      <strong class="stat-value warning">${lowStock} 項</strong>
      <span class="stat-sub">建議一鍵觸發採購補庫</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">即期品預警 (≤ 21 天)</span>
      <strong class="stat-value" style="color:var(--danger);">${nearExpiry} 項</strong>
      <span class="stat-sub">AI 推薦引擎自動優先曝光</span>
    </div>
    <div class="stat-card">
      <span class="stat-label">平均商品銷售毛利率</span>
      <strong class="stat-value accent">${avgMargin}%</strong>
      <span class="stat-sub">精準選品大幅降低報廢耗損</span>
    </div>
  `;

  document.getElementById("inventory-table").innerHTML = `
    <thead>
      <tr>
        <th>SKU / RFID</th>
        <th>商品名稱</th>
        <th>分類</th>
        <th>成本 / 售價 (毛利)</th>
        <th>倉儲庫存 / 安全水位</th>
        <th>剩餘效期 (FEFO)</th>
        <th>供應商</th>
        <th>採購操作</th>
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
              <td><code>${p.sku}</code><br/><small class="muted">${p.rfid_tag}</small></td>
              <td><strong>${p.name}</strong></td>
              <td>${p.category}</td>
              <td>NT$ ${p.cost} / <strong>NT$ ${p.price}</strong> <span class="badge badge-emerald">${marginPct}%</span></td>
              <td>
                <strong style="color:${isLow ? "var(--warning)" : "var(--text)"};">${p.warehouse_stock} 件</strong>
                <span class="muted"> / 安全 ${p.min_threshold}</span>
              </td>
              <td><span class="badge ${expiryClass}">剩 ${p.expiry_days} 天</span></td>
              <td>${p.supplier}</td>
              <td><button class="btn btn-accent btn-sm" onclick="replenishSku('${p.sku}')">採購補庫 +24</button></td>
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
        <span class="badge badge-emerald">房號 Room ${guest.room_number}</span>
        <span class="muted">訂房代號：<code>${guest.booking_reference}</code></span>
      </div>
      <h2>您好，${guest.full_name} — 歡迎入住 ${guest.tenant_name}</h2>
      <p class="muted">您可自由拿取房內智慧 Minibar 飲品與輕食，系統將透過無感 IoT 托盤自動計算並提供專屬帳單。</p>
    </div>
    <div style="text-align:right;">
      <div class="muted">預授權付款方式</div>
      <strong>${guest.payment_method || "Visa •••• 4242"}</strong>
      <div class="muted" style="font-size:0.76rem;color:var(--accent);">✓ 退房自動結算零等待</div>
    </div>
  `;

  // Preference Chips
  const prefsEl = document.getElementById("guest-pref-chips");
  const activePrefs = new Set(guest.preferences || []);
  prefsEl.innerHTML = `<span class="muted" style="align-self:center;margin-right:0.25rem;">我的口味偏好 (點選即時更新 AI 推薦)：</span>`;
  for (const tag of ALL_PREF_TAGS) {
    const btn = document.createElement("button");
    btn.className = `pref-chip ${activePrefs.has(tag) ? "active" : ""}`;
    btn.textContent = `${activePrefs.has(tag) ? "✓ " : "+ "}${tag}`;
    btn.onclick = () => toggleGuestPreference(tag);
    prefsEl.appendChild(btn);
  }

  // AI Recommendations
  document.getElementById("guest-ai-recs").innerHTML = appState.ai_recommendations
    .map(
      (rec) => `
      <div class="ai-rec-card">
        <div class="ai-rec-top">
          <span class="badge">${rec.category}</span>
          <span class="match-score">${rec.match_score}% 契合</span>
        </div>
        <div class="slot-name">${rec.name}</div>
        <div class="ai-reason">AI 推薦原因：${rec.reason}</div>
        <div class="slot-details">
          <span>NT$ ${rec.price}</span>
          <span>${(rec.tags || []).join(" · ")}</span>
        </div>
      </div>
    `
    )
    .join("");

  // Room Slots for Guest (Visual Fridge Simulator)
  const guestSlotsEl = document.getElementById("guest-slots-grid");
  renderFridgeSimulator(guestSlotsEl, room, { isGuest: true });

  // Guest Live Folio
  document.getElementById("guest-folio-total").innerHTML = `
    <div>
      <span class="muted">目前累計消費</span>
      <div style="font-size:0.76rem;color:var(--muted);">共 ${guestEvents.length} 筆感測入帳</div>
    </div>
    <strong style="font-size:1.45rem;color:var(--accent);">NT$ ${total.toLocaleString()}</strong>
  `;

  document.getElementById("guest-folio-list").innerHTML =
    guestEvents.length === 0
      ? `<li class="event-item"><span>目前尚無消費，歡迎自由體驗 Minibar 選品</span><span>NT$ 0</span></li>`
      : guestEvents
          .map(
            (e) => `
          <li class="event-item">
            <div>
              <strong>${e.product_name}</strong>
              <small>槽位 ${e.slot_label} · ${new Date(e.timestamp).toLocaleTimeString()} · ${e.billing_status}</small>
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
