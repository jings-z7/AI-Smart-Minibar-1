"""Idempotent database seed for commercial evaluation and automated tests."""

from datetime import date, timedelta
import json
from sqlalchemy.orm import Session

from app.core.rbac import Role
from app.core.security import hash_password, utc_now
from app.models import (
    ConsumptionRecord,
    GuestPreference,
    GuestStay,
    IoTDevice,
    Product,
    RestockTask,
    Room,
    RoomMinibarSlot,
    Tenant,
    User,
)

DEFAULT_TEST_PASSWORD = "Password123!"


def seed_initial_data(db: Session) -> None:
    """Populate realistic multi-tenant SaaS data if database is empty."""
    existing_super = db.query(User).filter(User.role == Role.SUPER_ADMIN).first()
    if existing_super:
        return

    # 1. Tenants (Two hotels to demonstrate & test strict tenant isolation)
    hotel_eleven = Tenant(
        name="Hotel 11 Taipei Flagship",
        slug="hotel-11-taipei",
        address="No. 11, Sec. 5, Xinyi Rd., Taipei City, Taiwan",
        contact_email="concierge@hotel11.tw",
        contact_phone="+886-2-2720-1100",
        subscription_plan="enterprise",
        subscription_status="active",
        checkout_access_policy="grace_24h",
        brand_primary_color="#0B192C",
    )
    hotel_harbor = Tenant(
        name="Harbor Breeze Kaohsiung",
        slug="harbor-breeze",
        address="No. 88, Chenggong 2nd Rd., Kaohsiung City, Taiwan",
        contact_email="hello@harborbreeze.tw",
        contact_phone="+886-7-535-8800",
        subscription_plan="professional",
        subscription_status="active",
        checkout_access_policy="immediate_revoke",
        brand_primary_color="#0F172A",
    )
    db.add_all([hotel_eleven, hotel_harbor])
    db.flush()

    pw_hash = hash_password(DEFAULT_TEST_PASSWORD)

    # 2. Users across all 6 roles + second tenant admin
    super_admin = User(
        tenant_id=None,
        username="superadmin",
        email="superadmin@aismartminibar.io",
        phone="+886-900-000-001",
        full_name="Platform Super Admin (Company 11)",
        password_hash=pw_hash,
        role=Role.SUPER_ADMIN,
        department="Platform Operations",
        is_active=True,
        is_email_verified=True,
    )
    hotel_admin = User(
        tenant_id=hotel_eleven.id,
        username="hotel11_admin",
        email="admin@hotel11.tw",
        phone="+886-900-000-002",
        full_name="Yuzhen Liao (Hotel Admin)",
        password_hash=pw_hash,
        role=Role.HOTEL_ADMIN,
        department="Executive Management",
        is_active=True,
        is_email_verified=True,
    )
    front_desk = User(
        tenant_id=hotel_eleven.id,
        username="frontdesk11",
        email="frontdesk@hotel11.tw",
        phone="+886-900-000-003",
        full_name="Jingmin Zhang (Front Desk)",
        password_hash=pw_hash,
        role=Role.FRONT_DESK,
        department="Front Office",
        is_active=True,
        is_email_verified=True,
    )
    housekeeping = User(
        tenant_id=hotel_eleven.id,
        username="housekeeping11",
        email="housekeeping@hotel11.tw",
        phone="+886-900-000-004",
        full_name="Mei-Ling Lin (Housekeeping)",
        password_hash=pw_hash,
        role=Role.HOUSEKEEPING,
        department="Housekeeping",
        is_active=True,
        is_email_verified=True,
    )
    inventory_staff = User(
        tenant_id=hotel_eleven.id,
        username="inventory11",
        email="inventory@hotel11.tw",
        phone="+886-900-000-005",
        full_name="Wei-Chen Chen (Inventory)",
        password_hash=pw_hash,
        role=Role.INVENTORY_STAFF,
        department="Supply & Procurement",
        is_active=True,
        is_email_verified=True,
    )
    guest_801 = User(
        tenant_id=hotel_eleven.id,
        username="guest801",
        email="guest801@hotel11.tw",
        phone="+886-912-345-801",
        full_name="Alex Wang (VIP Guest)",
        password_hash=pw_hash,
        role=Role.GUEST,
        department=None,
        is_active=True,
        is_email_verified=True,
    )
    harbor_admin = User(
        tenant_id=hotel_harbor.id,
        username="harbor_admin",
        email="admin@harborbreeze.tw",
        phone="+886-900-000-099",
        full_name="Harbor Hotel Admin",
        password_hash=pw_hash,
        role=Role.HOTEL_ADMIN,
        department="Management",
        is_active=True,
        is_email_verified=True,
    )
    db.add_all([super_admin, hotel_admin, front_desk, housekeeping, inventory_staff, guest_801, harbor_admin])
    db.flush()

    # 3. Rooms for Hotel 11 & Harbor Breeze
    rooms_11 = [
        Room(tenant_id=hotel_eleven.id, floor_number=8, room_number="801", room_type="Executive Suite", occupancy_status="occupied", minibar_status="needs_restock"),
        Room(tenant_id=hotel_eleven.id, floor_number=8, room_number="802", room_type="Deluxe King", occupancy_status="vacant_clean", minibar_status="stocked"),
        Room(tenant_id=hotel_eleven.id, floor_number=8, room_number="803", room_type="Deluxe Twin", occupancy_status="vacant_dirty", minibar_status="needs_restock"),
        Room(tenant_id=hotel_eleven.id, floor_number=9, room_number="901", room_type="Skyline Suite", occupancy_status="vacant_clean", minibar_status="stocked"),
    ]
    room_harbor = Room(
        tenant_id=hotel_harbor.id,
        floor_number=5,
        room_number="501",
        room_type="Ocean View King",
        occupancy_status="vacant_clean",
        minibar_status="stocked",
    )
    db.add_all([*rooms_11, room_harbor])
    db.flush()

    # 4. Products for Hotel 11 + 1 isolated product for Harbor Breeze
    today = date.today()
    products_11 = [
        Product(
            tenant_id=hotel_eleven.id,
            sku="DRK-OOLONG-01",
            barcode="4710011000011",
            rfid_tag="RFID-OOLONG-01",
            name="Alishan Cold Brew Oolong Tea",
            category="Tea & Wellness",
            price=120.0,
            cost=42.0,
            stock_quantity=48,
            min_stock_threshold=15,
            expiry_date=today + timedelta(days=45),
            supplier="Formosa Tea Co.",
            description="Unsweetened single-origin Alishan high mountain cold brew tea.",
            tags_json=json.dumps(["sugar-free", "local", "tea", "refreshing"]),
        ),
        Product(
            tenant_id=hotel_eleven.id,
            sku="DRK-SPKL-02",
            barcode="4710011000028",
            rfid_tag="RFID-SPKL-02",
            name="Yuzu Botanical Sparkling Water",
            category="Sparkling",
            price=110.0,
            cost=38.0,
            stock_quantity=56,
            min_stock_threshold=15,
            expiry_date=today + timedelta(days=120),
            supplier="Pacific Bottling",
            description="Zero-calorie sparkling water infused with aromatic Japanese yuzu.",
            tags_json=json.dumps(["sugar-free", "citrus", "sparkling"]),
        ),
        Product(
            tenant_id=hotel_eleven.id,
            sku="DRK-BEER-03",
            barcode="4710011000035",
            rfid_tag="RFID-BEER-03",
            name="Taipei Craft Pale Ale",
            category="Craft Beer",
            price=220.0,
            cost=85.0,
            stock_quantity=24,
            min_stock_threshold=10,
            expiry_date=today + timedelta(days=20),
            supplier="Taihu Craft Brewery",
            description="Crisp citrus-hopped Taiwanese craft pale ale (330ml).",
            tags_json=json.dumps(["alcoholic", "craft", "evening"]),
        ),
        Product(
            tenant_id=hotel_eleven.id,
            sku="SNK-CHOC-04",
            barcode="4710011000042",
            rfid_tag="RFID-CHOC-04",
            name="70% Sea Salt Dark Chocolate",
            category="Artisan Snacks",
            price=180.0,
            cost=68.0,
            stock_quantity=30,
            min_stock_threshold=10,
            expiry_date=today + timedelta(days=90),
            supplier="Cacao Eleven",
            description="Single-estate Pingtung cacao bar with flaky sea salt.",
            tags_json=json.dumps(["snack", "chocolate", "sweet"]),
        ),
        Product(
            tenant_id=hotel_eleven.id,
            sku="DRK-ESPR-05",
            barcode="4710011000059",
            rfid_tag="RFID-ESPR-05",
            name="Single Origin Nitro Cold Brew",
            category="Coffee",
            price=150.0,
            cost=55.0,
            stock_quantity=18,
            min_stock_threshold=12,
            expiry_date=today + timedelta(days=12),
            supplier="Roast Lab Taipei",
            description="Velvety nitrogen-infused Ethiopian cold brew coffee.",
            tags_json=json.dumps(["coffee", "caffeine", "morning"]),
        ),
    ]
    product_harbor = Product(
        tenant_id=hotel_harbor.id,
        sku="HB-JUICE-01",
        barcode="4710099000011",
        rfid_tag="RFID-HB-01",
        name="Kaohsiung Mango Nectar",
        category="Juice",
        price=130.0,
        cost=45.0,
        stock_quantity=35,
        min_stock_threshold=10,
        expiry_date=today + timedelta(days=60),
        supplier="Southern Fruit Farm",
        description="Harbor Breeze exclusive tropical juice.",
        tags_json=json.dumps(["fruit", "sweet", "local"]),
    )
    db.add_all([*products_11, product_harbor])
    db.flush()

    # 5. Room Minibar Slots for Room 801 & 802
    for idx, prod in enumerate(products_11):
        curr = 1 if idx == 0 else 2
        db.add(
            RoomMinibarSlot(
                tenant_id=hotel_eleven.id,
                room_id=rooms_11[0].id,
                product_id=prod.id,
                slot_label=f"A{idx + 1}",
                target_quantity=2,
                current_quantity=curr,
            )
        )
        db.add(
            RoomMinibarSlot(
                tenant_id=hotel_eleven.id,
                room_id=rooms_11[1].id,
                product_id=prod.id,
                slot_label=f"A{idx + 1}",
                target_quantity=2,
                current_quantity=2,
            )
        )

    # 6. IoT Devices
    devices = [
        IoTDevice(
            tenant_id=hotel_eleven.id,
            room_id=rooms_11[0].id,
            device_uid="ESP32-MB-801",
            device_type="esp32_tray",
            mqtt_topic=f"minibar/{hotel_eleven.id}/{rooms_11[0].id}/telemetry",
            firmware_version="esphome-2026.1.0",
            is_online=True,
            voltage=5.02,
        ),
        IoTDevice(
            tenant_id=hotel_eleven.id,
            room_id=rooms_11[1].id,
            device_uid="ESP32-MB-802",
            device_type="esp32_tray",
            mqtt_topic=f"minibar/{hotel_eleven.id}/{rooms_11[1].id}/telemetry",
            firmware_version="esphome-2026.1.0",
            is_online=True,
            voltage=4.98,
        ),
        IoTDevice(
            tenant_id=hotel_eleven.id,
            room_id=rooms_11[2].id,
            device_uid="ESP32-MB-803",
            device_type="esp32_tray",
            mqtt_topic=f"minibar/{hotel_eleven.id}/{rooms_11[2].id}/telemetry",
            firmware_version="esphome-2025.12.2",
            is_online=False,
            voltage=4.61,
        ),
    ]
    db.add_all(devices)

    # 7. Active Guest Stay in Room 801
    stay_801 = GuestStay(
        tenant_id=hotel_eleven.id,
        room_id=rooms_11[0].id,
        guest_user_id=guest_801.id,
        booking_reference="BK-2026-801",
        verification_code="118011",
        status="checked_in",
        checkin_at=utc_now() - timedelta(hours=6),
        payment_authorized=True,
        payment_token_ref="tok_sandbox_visa_4242",
    )
    db.add(stay_801)
    db.flush()

    # 8. Initial Consumption, Preference & Restock Task
    db.add(
        ConsumptionRecord(
            tenant_id=hotel_eleven.id,
            stay_id=stay_801.id,
            room_id=rooms_11[0].id,
            guest_user_id=guest_801.id,
            product_id=products_11[0].id,
            quantity=1,
            unit_price=120.0,
            total_amount=120.0,
            source="iot_tray",
            iot_event_id="evt-seed-801-001",
            billing_status="authorized",
        )
    )
    db.add(
        GuestPreference(
            tenant_id=hotel_eleven.id,
            guest_user_id=guest_801.id,
            product_id=products_11[0].id,
            preference="like",
        )
    )
    db.add(
        RestockTask(
            tenant_id=hotel_eleven.id,
            room_id=rooms_11[0].id,
            assigned_to_user_id=housekeeping.id,
            status="pending",
            items_needed_json=json.dumps(
                [{"sku": "DRK-OOLONG-01", "name": "Alishan Cold Brew Oolong Tea", "missing_qty": 1}],
                ensure_ascii=False,
            ),
            notes="Auto-generated by IoT tray removal event evt-seed-801-001",
        )
    )
    db.commit()
