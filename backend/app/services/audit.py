"""Security audit logging and login history recording helpers."""

import json
from typing import Any
from fastapi import Request
from sqlalchemy.orm import Session
from app.models import AuditLog, LoginHistory


def record_audit_log(
    db: Session,
    *,
    action: str,
    resource_type: str,
    resource_id: str | None = None,
    tenant_id: str | None = None,
    actor_user_id: str | None = None,
    actor_email: str | None = None,
    details: dict[str, Any] | None = None,
    request: Request | None = None,
) -> AuditLog:
    """Persist an immutable audit log entry."""
    ip = request.client.host if (request and request.client) else None
    entry = AuditLog(
        tenant_id=tenant_id,
        actor_user_id=actor_user_id,
        actor_email=actor_email,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        details_json=json.dumps(details, ensure_ascii=False) if details else None,
        ip_address=ip,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


def record_login_attempt(
    db: Session,
    *,
    identifier: str,
    login_method: str,
    success: bool,
    user_id: str | None = None,
    tenant_id: str | None = None,
    failure_reason: str | None = None,
    request: Request | None = None,
) -> LoginHistory:
    """Record login attempt and detect basic IP/device anomaly."""
    ip = request.client.host if (request and request.client) else "127.0.0.1"
    ua = request.headers.get("user-agent", "unknown")[:290] if request else "unknown"

    is_anomalous = False
    if user_id and success:
        prev_ips = {
            row.ip_address
            for row in db.query(LoginHistory)
            .filter(LoginHistory.user_id == user_id, LoginHistory.success.is_(True))
            .order_by(LoginHistory.created_at.desc())
            .limit(5)
            .all()
            if row.ip_address
        }
        if prev_ips and ip not in prev_ips:
            is_anomalous = True

    history = LoginHistory(
        user_id=user_id,
        tenant_id=tenant_id,
        identifier=identifier,
        login_method=login_method,
        ip_address=ip,
        user_agent=ua,
        success=success,
        is_anomalous=is_anomalous,
        failure_reason=failure_reason,
    )
    db.add(history)
    db.commit()
    db.refresh(history)
    return history
