"""Pydantic schemas for Tenants, Rooms, Employees, Products, IoT, Restock, Billing, and Guest Portal."""

from datetime import date, datetime
from pydantic import BaseModel, EmailStr, Field


class TenantCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=160)
    slug: str = Field(..., min_length=2, max_length=80, pattern="^[a-z0-9-]+$")
    address: str | None = None
    contact_email: EmailStr | None = None
    contact_phone: str | None = None
    subscription_plan: str = Field(default="professional", pattern="^(starter|professional|enterprise)$")
    checkout_access_policy: str = Field(default="grace_24h", pattern="^(immediate_revoke|grace_24h)$")


class TenantUpdateRequest(BaseModel):
    name: str | None = None
    address: str | None = None
    contact_email: EmailStr | None = None
    contact_phone: str | None = None
    subscription_plan: str | None = Field(default=None, pattern="^(starter|professional|enterprise)$")
    subscription_status: str | None = Field(default=None, pattern="^(active|trial|suspended)$")
    checkout_access_policy: str | None = Field(default=None, pattern="^(immediate_revoke|grace_24h)$")
    brand_primary_color: str | None = None


class EmployeeCreateRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    username: str = Field(..., min_length=3, max_length=60, pattern="^[a-zA-Z0-9_.-]+$")
    password: str = Field(..., min_length=8, max_length=128)
    role: str = Field(..., pattern="^(hotel_admin|front_desk|housekeeping|inventory_staff)$")
    department: str | None = Field(default=None, max_length=80)
    phone: str | None = Field(default=None, max_length=40)


class EmployeeInviteRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: EmailStr
    role: str = Field(..., pattern="^(hotel_admin|front_desk|housekeeping|inventory_staff)$")
    department: str | None = Field(default=None, max_length=80)


class EmployeeUpdateRequest(BaseModel):
    role: str | None = Field(default=None, pattern="^(hotel_admin|front_desk|housekeeping|inventory_staff)$")
    department: str | None = None
    is_active: bool | None = None


class RoomCreateRequest(BaseModel):
    floor_number: int = Field(..., ge=1, le=200)
    room_number: str = Field(..., min_length=1, max_length=20)
    room_type: str = Field(default="Deluxe King", max_length=60)


class CheckInRequest(BaseModel):
    guest_full_name: str = Field(..., min_length=2, max_length=120)
    guest_email: EmailStr
    guest_phone: str | None = None
    booking_reference: str | None = None


class ProductCreateRequest(BaseModel):
    sku: str = Field(..., min_length=2, max_length=64)
    barcode: str | None = None
    rfid_tag: str | None = None
    name: str = Field(..., min_length=2, max_length=140)
    category: str = Field(..., min_length=2, max_length=60)
    price: float = Field(..., gt=0)
    cost: float = Field(..., ge=0)
    stock_quantity: int = Field(default=0, ge=0)
    min_stock_threshold: int = Field(default=10, ge=0)
    expiry_date: date | None = None
    supplier: str | None = None
    description: str | None = None
    tags: list[str] = Field(default_factory=list)


class ProductStockAdjustRequest(BaseModel):
    delta: int = Field(..., description="Positive for restock/purchase, negative for removal")
    reason: str = Field(..., min_length=2, max_length=200)


class IoTEventIngestRequest(BaseModel):
    event_id: str = Field(..., min_length=4, max_length=120, description="Unique idempotency key from ESP32/MQTT")
    device_uid: str = Field(..., min_length=3, max_length=80)
    event_type: str = Field(..., pattern="^(item_removed|item_returned|heartbeat|door_open|offline_sync)$")
    product_sku: str | None = None
    quantity: int = Field(default=1, ge=1, le=20)
    weight_delta_grams: float | None = None
    rfid_tag: str | None = None
    timestamp: datetime | None = None


class GuestPreferenceUpdateRequest(BaseModel):
    product_id: str
    preference: str = Field(..., pattern="^(like|dislike|neutral)$")


class PaymentAuthorizeRequest(BaseModel):
    stay_id: str
    provider: str = Field(default="sandbox_stripe", pattern="^(sandbox_stripe|sandbox_ecpay)$")
    payment_token: str = Field(..., min_length=6, max_length=120, description="Tokenized card/payment ref, never raw PAN/CVV")
    consent_accepted: bool = Field(..., description="Explicit guest payment authorization required")
    idempotency_key: str = Field(..., min_length=6, max_length=120)


class RestockStatusUpdateRequest(BaseModel):
    status: str = Field(..., pattern="^(in_progress|completed|anomaly)$")
    notes: str | None = None
