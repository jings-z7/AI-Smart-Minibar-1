/**
 * Cloudflare Worker entrypoint for AI Smart Minibar.
 * Provides multi-tenant, multi-role RBAC simulation endpoints (/health, /api/v1/*)
 * and serves static frontend assets.
 */

const DEMO_PASSWORD = "Password123!";

const DEMO_USERS = [
  {
    id: "u-superadmin",
    username: "superadmin",
    email: "superadmin@aismartminibar.io",
    full_name: "Platform Super Admin (Company 11)",
    role: "super_admin",
    role_label: "平台超級管理員",
    tenant_id: null,
    tenant_slug: "platform",
    tenant_name: "Platform Operations (全域 SaaS 營運)",
    description: "管理多租戶飯店、SaaS 訂閱方案、全域 IoT 連線與平台總營收",
    permissions: ["platform:manage", "tenants:manage", "rooms:read", "analytics:read", "iot:read"]
  },
  {
    id: "u-hotel11-admin",
    username: "hotel11_admin",
    email: "admin@hotel11.tw",
    full_name: "廖昱甄 Yuzhen Liao (Hotel Admin)",
    role: "hotel_admin",
    role_label: "飯店管理者",
    tenant_id: "t-hotel11",
    tenant_slug: "hotel-11-taipei",
    tenant_name: "Hotel 11 Taipei Flagship",
    description: "飯店營運儀表板、客房 IoT 托盤即時監控、AI 推薦成效與營收分析",
    permissions: ["rooms:manage", "products:manage", "minibar:manage", "billing:read", "analytics:read"]
  },
  {
    id: "u-frontdesk11",
    username: "frontdesk11",
    email: "frontdesk@hotel11.tw",
    full_name: "張靖敏 Jingmin Zhang (Front Desk)",
    role: "front_desk",
    role_label: "櫃台接待人員",
    tenant_id: "t-hotel11",
    tenant_slug: "hotel-11-taipei",
    tenant_name: "Hotel 11 Taipei Flagship",
    description: "住客入住/退房、Minibar 自動入帳明細核對、信用卡預授權與快速結帳",
    permissions: ["stays:manage", "rooms:read", "billing:read", "billing:write"]
  },
  {
    id: "u-housekeeping11",
    username: "housekeeping11",
    email: "housekeeping@hotel11.tw",
    full_name: "林美玲 Mei-Ling Lin (Housekeeping)",
    role: "housekeeping",
    role_label: "房務補貨人員",
    tenant_id: "t-hotel11",
    tenant_slug: "hotel-11-taipei",
    tenant_name: "Hotel 11 Taipei Flagship",
    description: "即時接收感測缺貨通知、樓層補貨派工清單、一鍵回報補貨與效期巡檢",
    permissions: ["restock:manage", "rooms:read", "housekeeping:write"]
  },
  {
    id: "u-inventory11",
    username: "inventory11",
    email: "inventory@hotel11.tw",
    full_name: "陳韋辰 Wei-Chen Chen (Inventory)",
    role: "inventory_staff",
    role_label: "庫存採購人員",
    tenant_id: "t-hotel11",
    tenant_slug: "hotel-11-taipei",
    tenant_name: "Hotel 11 Taipei Flagship",
    description: "SKU 商品主檔、毛利分析、安全庫存水位預警、FEFO 效期管理與採購補庫",
    permissions: ["products:read", "products:write", "inventory:read", "inventory:write"]
  },
  {
    id: "u-harbor-admin",
    username: "harbor_admin",
    email: "admin@harborbreeze.tw",
    full_name: "高雄海港微風管理員 (Multi-Tenant)",
    role: "hotel_admin",
    role_label: "第二租戶管理者",
    tenant_id: "t-harbor",
    tenant_slug: "harbor-breeze",
    tenant_name: "Harbor Breeze Kaohsiung",
    description: "驗證 B2B SaaS 多租戶嚴格資料隔離（僅可見高雄館房型、商品與帳務）",
    permissions: ["rooms:manage", "products:manage", "minibar:manage", "billing:read", "analytics:read"]
  }
];

const DEMO_GUESTS = [
  {
    id: "guest-1101",
    username: "guest1101",
    email: "alex.chen@guest.hotel11.tw",
    booking_reference: "BK-2026-1101",
    verification_code: "1101",
    full_name: "Alex Chen (VIP 房客)",
    role: "guest",
    role_label: "VIP 房客 · Room 1101",
    tenant_id: "t-hotel11",
    tenant_slug: "hotel-11-taipei",
    tenant_name: "Hotel 11 Taipei Flagship",
    room_number: "1101",
    description: "B2C 房客自助入口：AI 個人化選品推薦、口味偏好設定與即時透明帳單",
    preferences: ["無糖低卡", "台灣精釀", "精品黑巧"],
    payment_method: "Visa •••• 4242 (Pre-Authorized)"
  },
  {
    id: "guest-1102",
    username: "guest1102",
    email: "maya.lin@guest.hotel11.tw",
    booking_reference: "BK-2026-1102",
    verification_code: "1102",
    full_name: "Maya Lin (商務房客)",
    role: "guest",
    role_label: "商務房客 · Room 1102",
    tenant_id: "t-hotel11",
    tenant_slug: "hotel-11-taipei",
    tenant_name: "Hotel 11 Taipei Flagship",
    room_number: "1102",
    description: "商務旅人視角：提神冷萃咖啡、在地高山烏龍茶推薦與快速退房核帳",
    preferences: ["在地茶韻", "氣泡飲品", "堅果小食"],
    payment_method: "Mastercard •••• 8819 (Pre-Authorized)"
  }
];

const INITIAL_TENANTS = [
  {
    id: "t-hotel11",
    slug: "hotel-11-taipei",
    name: "Hotel 11 Taipei Flagship",
    city: "台北市信義區",
    plan: "Enterprise SaaS",
    mrr_twd: 68000,
    rooms_contracted: 120,
    iot_online_trays: 118,
    monthly_gmv_twd: 428500,
    ai_adoption_rate: 38.4,
    checkout_policy: "grace_24h",
    status: "active"
  },
  {
    id: "t-harbor",
    slug: "harbor-breeze",
    name: "Harbor Breeze Kaohsiung",
    city: "高雄市前鎮區",
    plan: "Professional SaaS",
    mrr_twd: 36000,
    rooms_contracted: 64,
    iot_online_trays: 63,
    monthly_gmv_twd: 194200,
    ai_adoption_rate: 31.2,
    checkout_policy: "immediate_revoke",
    status: "active"
  },
  {
    id: "t-mountain",
    slug: "alishan-mist-resort",
    name: "Alishan Mist Eco Resort",
    city: "嘉義縣阿里山鄉",
    plan: "Professional SaaS",
    mrr_twd: 32000,
    rooms_contracted: 45,
    iot_online_trays: 45,
    monthly_gmv_twd: 146800,
    ai_adoption_rate: 42.1,
    checkout_policy: "grace_24h",
    status: "active"
  }
];

const INITIAL_PRODUCTS = [
  {
    tenant_slug: "hotel-11-taipei",
    sku: "BEV-IPA-01",
    rfid_tag: "RFID-9901-IPA",
    name: "Taipei Craft IPA 330ml",
    category: "Craft Beer",
    price: 220,
    cost: 82,
    warehouse_stock: 42,
    min_threshold: 20,
    expiry_days: 38,
    supplier: "Taihu Craft Brewery",
    tags: ["台灣精釀", "晚間微醺"]
  },
  {
    tenant_slug: "hotel-11-taipei",
    sku: "BEV-YUZU-02",
    rfid_tag: "RFID-9902-YUZ",
    name: "Sparkling Yuzu Water",
    category: "Non-Alcoholic",
    price: 120,
    cost: 36,
    warehouse_stock: 64,
    min_threshold: 24,
    expiry_days: 145,
    supplier: "Pacific Bottling",
    tags: ["無糖低卡", "氣泡飲品"]
  },
  {
    tenant_slug: "hotel-11-taipei",
    sku: "SNK-CHOC-03",
    rfid_tag: "RFID-9903-CHC",
    name: "72% Artisanal Dark Chocolate",
    category: "Snack",
    price: 180,
    cost: 64,
    warehouse_stock: 16,
    min_threshold: 18,
    expiry_days: 12,
    supplier: "Cacao Eleven",
    tags: ["精品黑巧", "晚間微醺"]
  },
  {
    tenant_slug: "hotel-11-taipei",
    sku: "BEV-COLD-04",
    rfid_tag: "RFID-9904-CLD",
    name: "Single Origin Cold Brew",
    category: "Coffee",
    price: 160,
    cost: 52,
    warehouse_stock: 29,
    min_threshold: 15,
    expiry_days: 18,
    supplier: "Roast Lab Taipei",
    tags: ["無糖低卡", "晨間提神"]
  },
  {
    tenant_slug: "hotel-11-taipei",
    sku: "SNK-NUTS-05",
    rfid_tag: "RFID-9905-NUT",
    name: "Roasted Truffle Cashews",
    category: "Snack",
    price: 210,
    cost: 78,
    warehouse_stock: 14,
    min_threshold: 15,
    expiry_days: 68,
    supplier: "Formosa Gourmet",
    tags: ["堅果小食", "VIP 精選"]
  },
  {
    tenant_slug: "hotel-11-taipei",
    sku: "BEV-TEA-06",
    rfid_tag: "RFID-9906-TEA",
    name: "Alishan High-Mountain Oolong",
    category: "Tea",
    price: 150,
    cost: 44,
    warehouse_stock: 52,
    min_threshold: 20,
    expiry_days: 92,
    supplier: "Formosa Tea Co.",
    tags: ["無糖低卡", "在地茶韻"]
  },
  {
    tenant_slug: "hotel-11-taipei",
    sku: "BEV-CHMP-07",
    rfid_tag: "RFID-9907-CHP",
    name: "Brut Reserve Half-Bottle",
    category: "Wine",
    price: 980,
    cost: 410,
    warehouse_stock: 11,
    min_threshold: 8,
    expiry_days: 320,
    supplier: "Vino Select TW",
    tags: ["節慶微醺", "VIP 精選"]
  },
  {
    tenant_slug: "harbor-breeze",
    sku: "HB-MANGO-01",
    rfid_tag: "RFID-HB01-MNG",
    name: "Kaohsiung Mango Nectar",
    category: "Local Juice",
    price: 130,
    cost: 42,
    warehouse_stock: 38,
    min_threshold: 15,
    expiry_days: 54,
    supplier: "Southern Fruit Farm",
    tags: ["高雄限定", "無糖低卡"]
  },
  {
    tenant_slug: "harbor-breeze",
    sku: "HB-BEER-02",
    rfid_tag: "RFID-HB02-BR",
    name: "Harbor Sunset Wheat Beer",
    category: "Craft Beer",
    price: 210,
    cost: 78,
    warehouse_stock: 26,
    min_threshold: 12,
    expiry_days: 40,
    supplier: "Takao Craft",
    tags: ["台灣精釀", "晚間微醺"]
  }
];

const INITIAL_ROOMS = [
  {
    id: "room-1101",
    tenant_slug: "hotel-11-taipei",
    room_number: "1101",
    floor_number: 11,
    room_type: "Executive Suite",
    occupancy_status: "occupied",
    guest_name: "Alex Chen",
    booking_reference: "BK-2026-1101",
    payment_status: "Pre-Authorized (Visa •••• 4242)",
    checkin_at: "2026-12-14T15:00:00Z",
    device_uid: "ESP32-MB-1101",
    firmware: "esphome-2026.2.1",
    voltage: 5.02,
    rssi: -52,
    is_online: true,
    slots: [
      { slot_label: "A1", sku: "BEV-IPA-01", name: "Taipei Craft IPA 330ml", category: "Craft Beer", price: 220, current_quantity: 2, target_quantity: 2, ai_tag: "Popular Evening" },
      { slot_label: "A2", sku: "BEV-YUZU-02", name: "Sparkling Yuzu Water", category: "Non-Alcoholic", price: 120, current_quantity: 2, target_quantity: 2, ai_tag: "Guest Favorite" },
      { slot_label: "B1", sku: "SNK-CHOC-03", name: "72% Artisanal Dark Chocolate", category: "Snack", price: 180, current_quantity: 1, target_quantity: 2, ai_tag: "Pair with Wine" },
      { slot_label: "B2", sku: "BEV-COLD-04", name: "Single Origin Cold Brew", category: "Coffee", price: 160, current_quantity: 2, target_quantity: 2, ai_tag: "Morning Boost" }
    ]
  },
  {
    id: "room-1102",
    tenant_slug: "hotel-11-taipei",
    room_number: "1102",
    floor_number: 11,
    room_type: "Deluxe King",
    occupancy_status: "occupied",
    guest_name: "Maya Lin",
    booking_reference: "BK-2026-1102",
    payment_status: "Pre-Authorized (MC •••• 8819)",
    checkin_at: "2026-12-14T17:20:00Z",
    device_uid: "ESP32-MB-1102",
    firmware: "esphome-2026.2.1",
    voltage: 4.98,
    rssi: -58,
    is_online: true,
    slots: [
      { slot_label: "A1", sku: "BEV-IPA-01", name: "Taipei Craft IPA 330ml", category: "Craft Beer", price: 220, current_quantity: 1, target_quantity: 2, ai_tag: "Low Stock" },
      { slot_label: "A2", sku: "BEV-YUZU-02", name: "Sparkling Yuzu Water", category: "Non-Alcoholic", price: 120, current_quantity: 2, target_quantity: 2, ai_tag: "Refreshing" },
      { slot_label: "B1", sku: "SNK-NUTS-05", name: "Roasted Truffle Cashews", category: "Snack", price: 210, current_quantity: 2, target_quantity: 2, ai_tag: "VIP Pick" },
      { slot_label: "B2", sku: "BEV-TEA-06", name: "Alishan High-Mountain Oolong", category: "Tea", price: 150, current_quantity: 2, target_quantity: 2, ai_tag: "Local Specialty" }
    ]
  },
  {
    id: "room-1201",
    tenant_slug: "hotel-11-taipei",
    room_number: "1201",
    floor_number: 12,
    room_type: "Presidential Suite",
    occupancy_status: "vacant_clean",
    guest_name: null,
    booking_reference: null,
    payment_status: "Standby",
    checkin_at: null,
    device_uid: "ESP32-MB-1201",
    firmware: "esphome-2026.2.1",
    voltage: 5.01,
    rssi: -49,
    is_online: true,
    slots: [
      { slot_label: "A1", sku: "BEV-CHMP-07", name: "Brut Reserve Half-Bottle", category: "Wine", price: 980, current_quantity: 2, target_quantity: 2, ai_tag: "Celebration" },
      { slot_label: "A2", sku: "BEV-YUZU-02", name: "Sparkling Yuzu Water", category: "Non-Alcoholic", price: 120, current_quantity: 2, target_quantity: 2, ai_tag: "Hydration" },
      { slot_label: "B1", sku: "SNK-CHOC-03", name: "72% Artisanal Dark Chocolate", category: "Snack", price: 180, current_quantity: 2, target_quantity: 2, ai_tag: "Pairing" },
      { slot_label: "B2", sku: "BEV-COLD-04", name: "Single Origin Cold Brew", category: "Coffee", price: 160, current_quantity: 2, target_quantity: 2, ai_tag: "Morning" }
    ]
  },
  {
    id: "room-501",
    tenant_slug: "harbor-breeze",
    room_number: "501",
    floor_number: 5,
    room_type: "Ocean View King",
    occupancy_status: "occupied",
    guest_name: "Kevin Wu",
    booking_reference: "HB-2026-501",
    payment_status: "Pre-Authorized (Visa •••• 1094)",
    checkin_at: "2026-12-14T14:30:00Z",
    device_uid: "ESP32-HB-501",
    firmware: "esphome-2026.2.1",
    voltage: 5.00,
    rssi: -54,
    is_online: true,
    slots: [
      { slot_label: "A1", sku: "HB-MANGO-01", name: "Kaohsiung Mango Nectar", category: "Local Juice", price: 130, current_quantity: 1, target_quantity: 2, ai_tag: "Harbor Top Pick" },
      { slot_label: "A2", sku: "HB-BEER-02", name: "Harbor Sunset Wheat Beer", category: "Craft Beer", price: 210, current_quantity: 2, target_quantity: 2, ai_tag: "Sunset Pairing" }
    ]
  }
];

let isolateTenants = structuredClone(INITIAL_TENANTS);
let isolateRooms = structuredClone(INITIAL_ROOMS);
let isolateProducts = structuredClone(INITIAL_PRODUCTS);
let isolateGuests = structuredClone(DEMO_GUESTS);
let isolateEvents = [
  {
    id: "evt-seed-1",
    tenant_slug: "hotel-11-taipei",
    timestamp: "2026-12-15T09:15:00Z",
    room_number: "1101",
    slot_label: "B1",
    sku: "SNK-CHOC-03",
    product_name: "72% Artisanal Dark Chocolate",
    event_type: "iot_weight_delta",
    amount: 180,
    billing_status: "authorized"
  },
  {
    id: "evt-seed-2",
    tenant_slug: "hotel-11-taipei",
    timestamp: "2026-12-15T09:42:00Z",
    room_number: "1102",
    slot_label: "A1",
    sku: "BEV-IPA-01",
    product_name: "Taipei Craft IPA 330ml",
    event_type: "iot_rfid_removed",
    amount: 220,
    billing_status: "authorized"
  },
  {
    id: "evt-seed-hb-1",
    tenant_slug: "harbor-breeze",
    timestamp: "2026-12-15T10:05:00Z",
    room_number: "501",
    slot_label: "A1",
    sku: "HB-MANGO-01",
    product_name: "Kaohsiung Mango Nectar",
    event_type: "iot_weight_delta",
    amount: 130,
    billing_status: "authorized"
  }
];

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    }
  });
}

function buildRestockTasks(rooms) {
  const tasks = [];
  for (const room of rooms) {
    for (const slot of room.slots) {
      const missing = slot.target_quantity - slot.current_quantity;
      if (missing > 0) {
        tasks.push({
          tenant_slug: room.tenant_slug,
          room_number: room.room_number,
          floor_number: room.floor_number,
          occupancy_status: room.occupancy_status,
          slot_label: slot.slot_label,
          sku: slot.sku,
          product_name: slot.name,
          missing_qty: missing,
          priority: missing >= 2 ? "high" : "normal",
          status: "pending"
        });
      }
    }
  }
  return tasks;
}

function buildGuestRecommendations(guest, products) {
  const prefs = guest?.preferences || ["無糖低卡"];
  const tenantProducts = products.filter((p) => p.tenant_slug === (guest?.tenant_slug || "hotel-11-taipei"));
  return tenantProducts
    .map((p) => {
      const overlap = (p.tags || []).filter((t) => prefs.includes(t));
      const baseScore = 76 + overlap.length * 11 + (p.expiry_days <= 20 ? 4 : 0);
      const score = Math.min(99, baseScore);
      const reason =
        overlap.length > 0
          ? `契合您的偏好標籤「${overlap.join("、")}」`
          : p.expiry_days <= 20
            ? "本日主廚嚴選新鮮批次，限時推薦"
            : "同房型住客最常搭配之精選單品";
      return {
        sku: p.sku,
        name: p.name,
        category: p.category,
        price: p.price,
        match_score: score,
        reason,
        tags: p.tags || []
      };
    })
    .sort((a, b) => b.match_score - a.match_score)
    .slice(0, 4);
}

function buildStatePayload(tenantSlug, role, guestId) {
  const scopedTenant = !tenantSlug || tenantSlug === "platform" ? null : tenantSlug;
  const rooms = scopedTenant ? isolateRooms.filter((r) => r.tenant_slug === scopedTenant) : isolateRooms;
  const events = scopedTenant ? isolateEvents.filter((e) => e.tenant_slug === scopedTenant) : isolateEvents;
  const products = scopedTenant ? isolateProducts.filter((p) => p.tenant_slug === scopedTenant) : isolateProducts;
  const restock_tasks = buildRestockTasks(rooms);

  let guest_profile = null;
  let ai_recommendations = [];
  if (role === "guest" && guestId) {
    guest_profile = isolateGuests.find((g) => g.id === guestId) || isolateGuests[0];
    ai_recommendations = buildGuestRecommendations(guest_profile, isolateProducts);
  }

  return {
    tenants: isolateTenants,
    rooms,
    events,
    products,
    restock_tasks,
    guest_profile,
    ai_recommendations
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === "OPTIONS") {
      return jsonResponse({ ok: true }, 204);
    }

    if (pathname === "/health" && request.method === "GET") {
      return jsonResponse({
        status: "ok",
        app: "AI Smart Minibar",
        version: "2.0.0-saas",
        runtime: "cloudflare-workers",
        tenants_count: isolateTenants.length
      });
    }

    if (pathname === "/api/v1/auth/demo-accounts" && request.method === "GET") {
      return jsonResponse({
        demo_password: DEMO_PASSWORD,
        staff_accounts: DEMO_USERS,
        guest_accounts: isolateGuests
      });
    }

    if (pathname === "/api/v1/auth/login" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const identifier = (body.identifier || body.username || "").trim().toLowerCase();
      const password = body.password || "";

      const staffUser = DEMO_USERS.find(
        (u) => u.username.toLowerCase() === identifier || u.email.toLowerCase() === identifier
      );
      const guestUser = isolateGuests.find(
        (g) => g.username.toLowerCase() === identifier || g.email.toLowerCase() === identifier
      );
      const user = staffUser || guestUser;

      if (!user || password !== DEMO_PASSWORD) {
        return jsonResponse({ detail: `帳號或密碼錯誤，測試帳號統一密碼為 ${DEMO_PASSWORD}` }, 401);
      }

      return jsonResponse({
        access_token: `cf-demo-jwt-${user.id}`,
        token_type: "bearer",
        user
      });
    }

    if (pathname === "/api/v1/auth/guest-login" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const bookingRef = (body.booking_reference || "").trim().toUpperCase();
      const code = (body.verification_code || "").trim();

      const guest = isolateGuests.find((g) => g.booking_reference.toUpperCase() === bookingRef);
      if (!guest || code !== guest.verification_code) {
        return jsonResponse({ detail: "訂房代號或房號驗證碼不正確" }, 401);
      }

      return jsonResponse({
        access_token: `cf-guest-jwt-${guest.room_number}`,
        token_type: "bearer",
        user: guest
      });
    }

    if (pathname === "/api/v1/minibar/state" && request.method === "GET") {
      const tenantSlug = url.searchParams.get("tenant_slug") || "";
      const role = url.searchParams.get("role") || "";
      const guestId = url.searchParams.get("guest_id") || "";
      return jsonResponse(buildStatePayload(tenantSlug, role, guestId));
    }

    if (pathname === "/api/v1/minibar/consume" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const room = isolateRooms.find((r) => r.room_number === body.room_number);
      if (!room) return jsonResponse({ detail: "Room not found" }, 404);
      const slot = room.slots.find((s) => s.slot_label === body.slot_label);
      if (!slot) return jsonResponse({ detail: "Slot not found" }, 404);
      if (slot.current_quantity <= 0) {
        return jsonResponse({ detail: "槽位已空，請通知房務人員補貨" }, 409);
      }

      slot.current_quantity -= 1;
      const evt = {
        id: `evt-${Date.now()}`,
        tenant_slug: room.tenant_slug,
        timestamp: new Date().toISOString(),
        room_number: room.room_number,
        slot_label: slot.slot_label,
        sku: slot.sku,
        product_name: slot.name,
        event_type: "iot_weight_delta",
        amount: slot.price,
        billing_status: "authorized"
      };
      isolateEvents = [evt, ...isolateEvents].slice(0, 40);

      return jsonResponse({
        message: "IoT consumption event recorded",
        event: evt,
        ...buildStatePayload(body.tenant_slug, body.role, body.guest_id)
      });
    }

    if (pathname === "/api/v1/minibar/restock" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const room = isolateRooms.find((r) => r.room_number === body.room_number);
      if (!room) return jsonResponse({ detail: "Room not found" }, 404);
      const slot = room.slots.find((s) => s.slot_label === body.slot_label);
      if (!slot) return jsonResponse({ detail: "Slot not found" }, 404);

      const missing = Math.max(0, slot.target_quantity - slot.current_quantity);
      slot.current_quantity = slot.target_quantity;
      const prod = isolateProducts.find((p) => p.sku === slot.sku && p.tenant_slug === room.tenant_slug);
      if (prod && missing > 0) {
        prod.warehouse_stock = Math.max(0, prod.warehouse_stock - missing);
      }

      return jsonResponse({
        message: `已完成 Room ${room.room_number} 槽位 ${slot.slot_label} 補貨`,
        ...buildStatePayload(body.tenant_slug, body.role, body.guest_id)
      });
    }

    if (pathname === "/api/v1/inventory/replenish" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const prod = isolateProducts.find((p) => p.sku === body.sku);
      if (!prod) return jsonResponse({ detail: "Product SKU not found" }, 404);
      const addQty = Number(body.quantity || 24);
      prod.warehouse_stock += addQty;

      return jsonResponse({
        message: `已為 ${prod.name} 採購補庫 +${addQty} 件`,
        ...buildStatePayload(body.tenant_slug, body.role, body.guest_id)
      });
    }

    if (pathname === "/api/v1/frontdesk/checkout" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const room = isolateRooms.find((r) => r.room_number === body.room_number);
      if (!room) return jsonResponse({ detail: "Room not found" }, 404);
      for (const evt of isolateEvents) {
        if (evt.room_number === room.room_number) {
          evt.billing_status = "settled";
        }
      }
      room.payment_status = "Settled & Cleared (Zero Wait)";
      return jsonResponse({
        message: `Room ${room.room_number} 帳務已自動結清`,
        ...buildStatePayload(body.tenant_slug, body.role, body.guest_id)
      });
    }

    if (pathname === "/api/v1/guest/preferences" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const guest = isolateGuests.find((g) => g.id === body.guest_id);
      if (!guest) return jsonResponse({ detail: "Guest not found" }, 404);
      if (Array.isArray(body.preferences)) {
        guest.preferences = body.preferences;
      }
      return jsonResponse({
        message: "已更新個人化口味偏好，AI 推薦引擎已即時重新計算",
        ...buildStatePayload(guest.tenant_slug, "guest", guest.id)
      });
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Not Found", { status: 404 });
  }
};
