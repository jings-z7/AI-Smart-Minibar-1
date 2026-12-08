/**
 * Cloudflare Worker entrypoint for AI Smart Minibar.
 * Provides /health and /api/v1/* simulation endpoints and serves static frontend assets.
 */

const DEMO_USERS = [
  {
    id: "u-superadmin",
    username: "superadmin",
    email: "superadmin@aismartminibar.io",
    full_name: "Platform Super Admin (Company 11)",
    role: "super_admin",
    tenant_name: "Platform Operations",
    permissions: ["tenants:manage", "rooms:read", "minibar:manage", "analytics:read"]
  },
  {
    id: "u-hotel11-admin",
    username: "hotel11_admin",
    email: "admin@hotel11.tw",
    full_name: "Yuzhen Liao (Hotel Admin)",
    role: "hotel_admin",
    tenant_name: "Hotel 11 Taipei Flagship",
    permissions: ["rooms:manage", "products:manage", "minibar:manage", "billing:read"]
  },
  {
    id: "u-frontdesk11",
    username: "frontdesk11",
    email: "frontdesk@hotel11.tw",
    full_name: "Jingmin Zhang (Front Desk)",
    role: "front_desk",
    tenant_name: "Hotel 11 Taipei Flagship",
    permissions: ["stays:manage", "rooms:read", "billing:read"]
  },
  {
    id: "u-housekeeping11",
    username: "housekeeping11",
    email: "housekeeping@hotel11.tw",
    full_name: "Housekeeping Staff",
    role: "housekeeping",
    tenant_name: "Hotel 11 Taipei Flagship",
    permissions: ["restock:manage", "rooms:read"]
  }
];

const INITIAL_ROOMS = [
  {
    id: "room-1101",
    room_number: "1101",
    floor_number: 11,
    room_type: "Executive Suite",
    occupancy_status: "occupied",
    guest_name: "Alex Chen",
    booking_reference: "BK-2026-1101",
    device_uid: "ESP32-MB-1101",
    voltage: 5.02,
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
    room_number: "1102",
    floor_number: 11,
    room_type: "Deluxe King",
    occupancy_status: "occupied",
    guest_name: "Maya Lin",
    booking_reference: "BK-2026-1102",
    device_uid: "ESP32-MB-1102",
    voltage: 4.98,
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
    room_number: "1201",
    floor_number: 12,
    room_type: "Presidential Suite",
    occupancy_status: "vacant_clean",
    guest_name: null,
    booking_reference: null,
    device_uid: "ESP32-MB-1201",
    voltage: 5.01,
    is_online: true,
    slots: [
      { slot_label: "A1", sku: "BEV-CHMP-07", name: "Brut Reserve Half-Bottle", category: "Wine", price: 980, current_quantity: 2, target_quantity: 2, ai_tag: "Celebration" },
      { slot_label: "A2", sku: "BEV-YUZU-02", name: "Sparkling Yuzu Water", category: "Non-Alcoholic", price: 120, current_quantity: 2, target_quantity: 2, ai_tag: "Hydration" },
      { slot_label: "B1", sku: "SNK-CHOC-03", name: "72% Artisanal Dark Chocolate", category: "Snack", price: 180, current_quantity: 2, target_quantity: 2, ai_tag: "Pairing" },
      { slot_label: "B2", sku: "BEV-COLD-04", name: "Single Origin Cold Brew", category: "Coffee", price: 160, current_quantity: 2, target_quantity: 2, ai_tag: "Morning" }
    ]
  }
];

let isolateRooms = structuredClone(INITIAL_ROOMS);
let isolateEvents = [
  {
    id: "evt-seed-1",
    timestamp: "2026-12-08T10:15:00Z",
    room_number: "1101",
    slot_label: "B1",
    sku: "SNK-CHOC-03",
    product_name: "72% Artisanal Dark Chocolate",
    event_type: "iot_weight_delta",
    amount: 180
  },
  {
    id: "evt-seed-2",
    timestamp: "2026-12-08T10:30:00Z",
    room_number: "1102",
    slot_label: "A1",
    sku: "BEV-IPA-01",
    product_name: "Taipei Craft IPA 330ml",
    event_type: "iot_rfid_removed",
    amount: 220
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
          room_number: room.room_number,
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
        version: "1.0.0-phase1",
        runtime: "cloudflare-workers",
        tenant: "Hotel 11 Taipei Flagship"
      });
    }

    if (pathname === "/api/v1/auth/login" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const identifier = (body.identifier || body.username || "").trim().toLowerCase();
      const password = body.password || "";
      const user = DEMO_USERS.find(
        (u) => u.username.toLowerCase() === identifier || u.email.toLowerCase() === identifier
      );
      if (!user || password !== "Password123!") {
        return jsonResponse({ detail: "Invalid credentials. Demo password is Password123!" }, 401);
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
      const room = isolateRooms.find((r) => r.booking_reference === bookingRef);
      if (!room || code !== room.room_number) {
        return jsonResponse({ detail: "Invalid booking reference or room verification code" }, 401);
      }
      return jsonResponse({
        access_token: `cf-guest-jwt-${room.room_number}`,
        token_type: "bearer",
        user: {
          id: `guest-${room.room_number}`,
          username: bookingRef,
          full_name: room.guest_name,
          role: "guest",
          room_number: room.room_number,
          tenant_name: "Hotel 11 Taipei Flagship"
        }
      });
    }

    if (pathname === "/api/v1/minibar/state" && request.method === "GET") {
      return jsonResponse({
        rooms: isolateRooms,
        events: isolateEvents,
        restock_tasks: buildRestockTasks(isolateRooms)
      });
    }

    if (pathname === "/api/v1/minibar/consume" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const room = isolateRooms.find((r) => r.room_number === body.room_number);
      if (!room) return jsonResponse({ detail: "Room not found" }, 404);
      const slot = room.slots.find((s) => s.slot_label === body.slot_label);
      if (!slot) return jsonResponse({ detail: "Slot not found" }, 404);
      if (slot.current_quantity <= 0) {
        return jsonResponse({ detail: "Slot is already empty; restock required" }, 409);
      }

      slot.current_quantity -= 1;
      const evt = {
        id: `evt-${Date.now()}`,
        timestamp: new Date().toISOString(),
        room_number: room.room_number,
        slot_label: slot.slot_label,
        sku: slot.sku,
        product_name: slot.name,
        event_type: "iot_weight_delta",
        amount: slot.price
      };
      isolateEvents = [evt, ...isolateEvents].slice(0, 25);

      return jsonResponse({
        message: "IoT consumption event recorded",
        event: evt,
        rooms: isolateRooms,
        events: isolateEvents,
        restock_tasks: buildRestockTasks(isolateRooms)
      });
    }

    if (pathname === "/api/v1/minibar/restock" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const room = isolateRooms.find((r) => r.room_number === body.room_number);
      if (!room) return jsonResponse({ detail: "Room not found" }, 404);
      const slot = room.slots.find((s) => s.slot_label === body.slot_label);
      if (!slot) return jsonResponse({ detail: "Slot not found" }, 404);

      slot.current_quantity = slot.target_quantity;
      return jsonResponse({
        message: `Restocked Room ${room.room_number} Slot ${slot.slot_label}`,
        rooms: isolateRooms,
        events: isolateEvents,
        restock_tasks: buildRestockTasks(isolateRooms)
      });
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Not Found", { status: 404 });
  }
};
