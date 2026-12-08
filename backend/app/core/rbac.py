"""Role-Based Access Control (RBAC) definitions and permission enforcement helpers."""

from enum import StrEnum


class Role(StrEnum):
    SUPER_ADMIN = "super_admin"
    HOTEL_ADMIN = "hotel_admin"
    FRONT_DESK = "front_desk"
    HOUSEKEEPING = "housekeeping"
    INVENTORY_STAFF = "inventory_staff"
    GUEST = "guest"


STAFF_ROLES = {
    Role.SUPER_ADMIN,
    Role.HOTEL_ADMIN,
    Role.FRONT_DESK,
    Role.HOUSEKEEPING,
    Role.INVENTORY_STAFF,
}

HOTEL_MANAGEMENT_ROLES = {
    Role.SUPER_ADMIN,
    Role.HOTEL_ADMIN,
}

ROLE_PERMISSIONS: dict[str, set[str]] = {
    Role.SUPER_ADMIN: {
        "platform:manage",
        "tenants:read",
        "tenants:write",
        "hotel:read",
        "hotel:write",
        "rooms:read",
        "rooms:write",
        "employees:read",
        "employees:write",
        "products:read",
        "products:write",
        "inventory:read",
        "inventory:write",
        "housekeeping:read",
        "housekeeping:write",
        "billing:read",
        "billing:write",
        "iot:read",
        "iot:write",
        "analytics:read",
        "audit:read",
    },
    Role.HOTEL_ADMIN: {
        "hotel:read",
        "hotel:write",
        "rooms:read",
        "rooms:write",
        "employees:read",
        "employees:write",
        "products:read",
        "products:write",
        "inventory:read",
        "inventory:write",
        "housekeeping:read",
        "housekeeping:write",
        "billing:read",
        "billing:write",
        "iot:read",
        "iot:write",
        "analytics:read",
        "audit:read",
    },
    Role.FRONT_DESK: {
        "hotel:read",
        "rooms:read",
        "rooms:checkin_checkout",
        "billing:read",
        "billing:write",
        "consumption:read",
    },
    Role.HOUSEKEEPING: {
        "hotel:read",
        "rooms:read",
        "housekeeping:read",
        "housekeeping:write",
        "products:read",
    },
    Role.INVENTORY_STAFF: {
        "hotel:read",
        "products:read",
        "products:write",
        "inventory:read",
        "inventory:write",
        "housekeeping:read",
    },
    Role.GUEST: {
        "guest:self_read",
        "guest:self_write",
    },
}


def has_permission(role: str, permission: str) -> bool:
    """Return True if the given role holds the requested permission."""
    perms = ROLE_PERMISSIONS.get(role, set())
    return permission in perms
