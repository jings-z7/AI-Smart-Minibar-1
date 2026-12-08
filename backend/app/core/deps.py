"""Authentication, tenant isolation, and RBAC dependencies for FastAPI."""

from typing import Callable
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rbac import Role, has_permission
from app.core.security import decode_token, ensure_utc, utc_now
from app.models import GuestStay, Tenant, User, UserSession

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_auth(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> tuple[User, UserSession]:
    """Validate Bearer JWT, active session, account status, and guest checkout policy."""
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    try:
        payload = decode_token(credentials.credentials)
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Access token expired.")
    except jwt.PyJWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access token.")

    if payload.get("type") != "access":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token type.")

    user_id = payload.get("sub")
    session_id = payload.get("sid")
    if not user_id or not session_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Malformed token claims.")

    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled or unavailable.")

    session = db.get(UserSession, session_id)
    if not session or session.user_id != user.id or session.is_revoked:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session revoked or expired.")

    now = utc_now()
    if ensure_utc(session.expires_at) < now:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired.")

    # Enforce guest post-checkout access policy
    if user.role == Role.GUEST and user.tenant_id:
        tenant = db.get(Tenant, user.tenant_id)
        if tenant:
            active_stay = (
                db.query(GuestStay)
                .filter(GuestStay.guest_user_id == user.id, GuestStay.status == "checked_in")
                .first()
            )
            if not active_stay:
                latest_stay = (
                    db.query(GuestStay)
                    .filter(GuestStay.guest_user_id == user.id)
                    .order_by(GuestStay.checkin_at.desc())
                    .first()
                )
                if latest_stay and latest_stay.checkout_at:
                    if tenant.checkout_access_policy == "immediate_revoke":
                        raise HTTPException(
                            status_code=status.HTTP_403_FORBIDDEN,
                            detail="Guest portal access ended upon checkout per hotel policy.",
                        )
                    elif tenant.checkout_access_policy == "grace_24h":
                        checkout_utc = ensure_utc(latest_stay.checkout_at)
                        if checkout_utc and (now - checkout_utc).total_seconds() > 86400:
                            raise HTTPException(
                                status_code=status.HTTP_403_FORBIDDEN,
                                detail="Guest portal 24-hour post-checkout access window has expired.",
                            )

    session.last_active_at = now
    db.commit()
    request.state.user_id = user.id
    request.state.tenant_id = user.tenant_id
    return user, session


def get_current_user(auth: tuple[User, UserSession] = Depends(get_current_auth)) -> User:
    return auth[0]


def require_roles(*allowed_roles: Role | str) -> Callable:
    """Enforce backend role check."""
    allowed_set = {str(r) for r in allowed_roles}

    def _checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient role privileges for this action.",
            )
        return user

    return _checker


def require_permission(permission: str) -> Callable:
    """Enforce fine-grained RBAC permission check."""

    def _checker(user: User = Depends(get_current_user)) -> User:
        if not has_permission(user.role, permission):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Missing required permission: {permission}",
            )
        return user

    return _checker


def resolve_tenant_scope(user: User, requested_tenant_id: str | None = None) -> str:
    """Ensure strict multi-tenant data isolation unless caller is Super Admin."""
    if user.role == Role.SUPER_ADMIN:
        if requested_tenant_id:
            return requested_tenant_id
        if user.tenant_id:
            return user.tenant_id
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="tenant_id is required for super_admin.")

    if not user.tenant_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User is not bound to any hotel tenant.")

    if requested_tenant_id and requested_tenant_id != user.tenant_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-tenant access denied.",
        )
    return user.tenant_id
