"""Module 01: Commercial Authentication, MFA, OTP, Session Management, Password Reset & Privacy Export."""

from datetime import timedelta
import json
from fastapi import APIRouter, Depends, HTTPException, Request, status
import jwt
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import get_current_auth, get_current_user
from app.core.rate_limit import limit_login_attempts
from app.core.rbac import ROLE_PERMISSIONS, Role, STAFF_ROLES
from app.core.security import (
    create_access_token,
    create_mfa_challenge_token,
    create_refresh_token,
    decode_token,
    ensure_utc,
    generate_numeric_otp,
    generate_secure_token,
    generate_totp_secret,
    get_totp_uri,
    hash_password,
    hash_token,
    utc_now,
    validate_password_strength,
    verify_password,
    verify_totp_code,
)
from app.models import (
    ConsumptionRecord,
    GuestPreference,
    GuestStay,
    LoginHistory,
    Room,
    StaffInvitation,
    Tenant,
    User,
    UserSession,
    VerificationToken,
)
from app.schemas.auth import (
    AcceptInviteRequest,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    GuestBookingLoginRequest,
    LoginHistoryResponse,
    MfaConfirmRequest,
    MfaVerifyLoginRequest,
    OtpRequestPayload,
    OtpVerifyLoginRequest,
    RefreshTokenRequest,
    ResetPasswordRequest,
    SessionItemResponse,
    StaffLoginRequest,
    TenantRegisterRequest,
    TokenBundleResponse,
    UserProfileResponse,
    VerifyEmailRequest,
)
from app.services.audit import record_audit_log, record_login_attempt

router = APIRouter(prefix="/auth", tags=["Authentication & Security"])
settings = get_settings()


def _build_user_profile(db: Session, user: User) -> UserProfileResponse:
    tenant = db.get(Tenant, user.tenant_id) if user.tenant_id else None
    perms = sorted(ROLE_PERMISSIONS.get(user.role, set()))
    return UserProfileResponse(
        id=user.id,
        tenant_id=user.tenant_id,
        tenant_name=tenant.name if tenant else None,
        tenant_slug=tenant.slug if tenant else None,
        username=user.username,
        email=user.email,
        phone=user.phone,
        full_name=user.full_name,
        role=user.role,
        department=user.department,
        is_active=user.is_active,
        is_email_verified=user.is_email_verified,
        mfa_enabled=user.mfa_enabled,
        last_login_at=user.last_login_at,
        permissions=perms,
    )


def _issue_session_tokens(
    db: Session,
    user: User,
    *,
    device_name: str,
    request: Request,
) -> TokenBundleResponse:
    now = utc_now()
    session_id = generate_secure_token(16)
    refresh_token, refresh_jti, refresh_exp = create_refresh_token(user.id, session_id)
    access_token = create_access_token(user.id, user.role, user.tenant_id, session_id)

    ip = request.client.host if request.client else "127.0.0.1"
    ua = request.headers.get("user-agent", "unknown")[:290]

    session = UserSession(
        id=session_id,
        user_id=user.id,
        refresh_token_jti=refresh_jti,
        device_name=device_name or "Web Browser",
        ip_address=ip,
        user_agent=ua,
        is_revoked=False,
        expires_at=refresh_exp,
        last_active_at=now,
    )
    user.last_login_at = now
    user.failed_login_attempts = 0
    user.locked_until = None
    db.add(session)
    db.commit()

    return TokenBundleResponse(
        requires_mfa=False,
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        session_id=session_id,
        user=_build_user_profile(db, user),
    )


@router.post("/login", response_model=TokenBundleResponse, dependencies=[Depends(limit_login_attempts)])
def staff_and_email_login(payload: StaffLoginRequest, request: Request, db: Session = Depends(get_db)):
    """Authenticate using email or username + password, enforcing lockout and MFA."""
    identifier = payload.identifier.strip().lower()
    user = (
        db.query(User)
        .filter(or_(User.email == identifier, User.username == payload.identifier.strip()))
        .first()
    )

    if not user:
        record_login_attempt(
            db,
            identifier=payload.identifier,
            login_method="password",
            success=False,
            failure_reason="Invalid credentials",
            request=request,
        )
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email/username or password.")

    now = utc_now()
    if not user.is_active:
        record_login_attempt(
            db,
            identifier=payload.identifier,
            login_method="password",
            success=False,
            user_id=user.id,
            tenant_id=user.tenant_id,
            failure_reason="Account disabled",
            request=request,
        )
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account has been deactivated. Contact administrator.")

    if user.locked_until and ensure_utc(user.locked_until) > now:
        remaining = int((ensure_utc(user.locked_until) - now).total_seconds() // 60) + 1
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail=f"Account temporarily locked after repeated failed attempts. Try again in {remaining} minute(s).",
        )

    if not verify_password(payload.password, user.password_hash):
        user.failed_login_attempts += 1
        remaining_attempts = max(0, settings.MAX_FAILED_LOGIN_ATTEMPTS - user.failed_login_attempts)
        if user.failed_login_attempts >= settings.MAX_FAILED_LOGIN_ATTEMPTS:
            user.locked_until = now + timedelta(minutes=settings.LOCKOUT_MINUTES)
        db.commit()

        record_login_attempt(
            db,
            identifier=payload.identifier,
            login_method="password",
            success=False,
            user_id=user.id,
            tenant_id=user.tenant_id,
            failure_reason="Incorrect password",
            request=request,
        )
        detail = (
            f"Account locked for {settings.LOCKOUT_MINUTES} minutes due to too many failed attempts."
            if remaining_attempts == 0
            else f"Invalid email/username or password. {remaining_attempts} attempt(s) remaining before temporary lock."
        )
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=detail)

    # Check tenant suspension for non-super-admins
    if user.tenant_id:
        tenant = db.get(Tenant, user.tenant_id)
        if tenant and tenant.subscription_status == "suspended":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Hotel tenant subscription is currently suspended.")

    if user.mfa_enabled:
        if payload.totp_code:
            if not verify_totp_code(user.mfa_secret or "", payload.totp_code):
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid MFA authenticator code.")
        else:
            return TokenBundleResponse(
                requires_mfa=True,
                mfa_challenge_token=create_mfa_challenge_token(user.id),
            )

    record_login_attempt(
        db,
        identifier=user.email,
        login_method="password",
        success=True,
        user_id=user.id,
        tenant_id=user.tenant_id,
        request=request,
    )
    record_audit_log(
        db,
        action="auth.login",
        resource_type="user",
        resource_id=user.id,
        tenant_id=user.tenant_id,
        actor_user_id=user.id,
        actor_email=user.email,
        details={"method": "password", "role": user.role},
        request=request,
    )
    return _issue_session_tokens(db, user, device_name=payload.device_name, request=request)


@router.post("/mfa/verify-login", response_model=TokenBundleResponse, dependencies=[Depends(limit_login_attempts)])
def verify_mfa_login(payload: MfaVerifyLoginRequest, request: Request, db: Session = Depends(get_db)):
    """Complete login by verifying 6-digit TOTP code against MFA challenge token."""
    try:
        claims = decode_token(payload.mfa_challenge_token)
    except jwt.PyJWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="MFA challenge expired or invalid.")

    if claims.get("type") != "mfa_challenge":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid challenge token.")

    user = db.get(User, claims.get("sub"))
    if not user or not user.is_active or not user.mfa_enabled:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="MFA login unavailable.")

    if not verify_totp_code(user.mfa_secret or "", payload.totp_code):
        record_login_attempt(
            db,
            identifier=user.email,
            login_method="mfa_totp",
            success=False,
            user_id=user.id,
            tenant_id=user.tenant_id,
            failure_reason="Invalid TOTP code",
            request=request,
        )
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid MFA code.")

    record_login_attempt(
        db,
        identifier=user.email,
        login_method="mfa_totp",
        success=True,
        user_id=user.id,
        tenant_id=user.tenant_id,
        request=request,
    )
    return _issue_session_tokens(db, user, device_name=payload.device_name, request=request)


@router.post("/guest/booking-login", response_model=TokenBundleResponse, dependencies=[Depends(limit_login_attempts)])
def guest_booking_login(payload: GuestBookingLoginRequest, request: Request, db: Session = Depends(get_db)):
    """Authenticate a hotel guest via Hotel Slug + Room Number + Check-in Verification/Booking Code."""
    tenant = db.query(Tenant).filter(Tenant.slug == payload.hotel_slug.strip().lower()).first()
    if not tenant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Hotel not found.")

    room = (
        db.query(Room)
        .filter(Room.tenant_id == tenant.id, Room.room_number == payload.room_number.strip())
        .first()
    )
    if not room:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Room not found.")

    code = payload.verification_code.strip()
    stay = (
        db.query(GuestStay)
        .filter(
            GuestStay.tenant_id == tenant.id,
            GuestStay.room_id == room.id,
            or_(GuestStay.verification_code == code, GuestStay.booking_reference == code),
        )
        .order_by(GuestStay.checkin_at.desc())
        .first()
    )
    if not stay:
        record_login_attempt(
            db,
            identifier=f"{payload.hotel_slug}:room-{payload.room_number}",
            login_method="booking_code",
            success=False,
            tenant_id=tenant.id,
            failure_reason="Invalid room verification or booking code",
            request=request,
        )
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid room number or verification code.")

    if stay.status != "checked_in":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This stay has checked out and room access is closed.")

    user = db.get(User, stay.guest_user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Guest account inactive.")

    record_login_attempt(
        db,
        identifier=user.email,
        login_method="booking_code",
        success=True,
        user_id=user.id,
        tenant_id=tenant.id,
        request=request,
    )
    return _issue_session_tokens(db, user, device_name=payload.device_name, request=request)


@router.post("/otp/request", dependencies=[Depends(limit_login_attempts)])
def request_otp(payload: OtpRequestPayload, db: Session = Depends(get_db)):
    """Generate a 6-digit OTP for login or email verification (Sandbox mode returns preview code)."""
    target = payload.target.strip().lower()
    user = db.query(User).filter(or_(User.email == target, User.phone == payload.target.strip())).first()
    if not user:
        return {
            "status": "sent_if_exists",
            "delivery_mode": "sandbox",
            "message": "If an account matches that email or phone, an OTP code has been issued.",
        }

    otp = generate_numeric_otp(6)
    token_entry = VerificationToken(
        user_id=user.id,
        token_type=payload.purpose,
        token_hash=hash_token(otp),
        target=target,
        expires_at=utc_now() + timedelta(minutes=10),
    )
    db.add(token_entry)
    db.commit()

    response = {
        "status": "sent_if_exists",
        "delivery_mode": "sandbox",
        "expires_in_seconds": 600,
        "message": "OTP generated (Sandbox mode: preview code included for verification testing).",
    }
    if settings.APP_ENV != "production":
        response["sandbox_preview_otp"] = otp
    return response


@router.post("/otp/verify", response_model=TokenBundleResponse, dependencies=[Depends(limit_login_attempts)])
def verify_otp_login(payload: OtpVerifyLoginRequest, request: Request, db: Session = Depends(get_db)):
    """Verify OTP code and sign in user."""
    target = payload.target.strip().lower()
    hashed = hash_token(payload.otp_code.strip())
    now = utc_now()

    record = (
        db.query(VerificationToken)
        .filter(
            VerificationToken.target == target,
            VerificationToken.token_hash == hashed,
            VerificationToken.used_at.is_(None),
        )
        .order_by(VerificationToken.created_at.desc())
        .first()
    )
    if not record or ensure_utc(record.expires_at) < now:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired OTP code.")

    user = db.get(User, record.user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account unavailable.")

    record.used_at = now
    user.is_email_verified = True
    db.commit()

    record_login_attempt(
        db,
        identifier=user.email,
        login_method="otp",
        success=True,
        user_id=user.id,
        tenant_id=user.tenant_id,
        request=request,
    )
    return _issue_session_tokens(db, user, device_name=payload.device_name, request=request)


@router.post("/register-tenant", status_code=status.HTTP_201_CREATED)
def register_hotel_tenant(payload: TenantRegisterRequest, request: Request, db: Session = Depends(get_db)):
    """Onboard a new Hotel Tenant + primary Hotel Admin account."""
    ok, msg = validate_password_strength(payload.password)
    if not ok:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg)

    if db.query(Tenant).filter(Tenant.slug == payload.hotel_slug.lower()).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Hotel slug is already taken.")

    if db.query(User).filter(or_(User.email == payload.admin_email.lower(), User.username == payload.admin_username)).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email or username already registered.")

    tenant = Tenant(
        name=payload.hotel_name,
        slug=payload.hotel_slug.lower(),
        contact_email=payload.admin_email.lower(),
        subscription_plan=payload.subscription_plan,
        subscription_status="trial",
    )
    db.add(tenant)
    db.flush()

    admin_user = User(
        tenant_id=tenant.id,
        username=payload.admin_username,
        email=payload.admin_email.lower(),
        full_name=payload.admin_full_name,
        password_hash=hash_password(payload.password),
        role=Role.HOTEL_ADMIN,
        department="Executive Management",
        is_active=True,
        is_email_verified=False,
    )
    db.add(admin_user)
    db.flush()

    raw_verify_token = generate_secure_token(24)
    db.add(
        VerificationToken(
            user_id=admin_user.id,
            token_type="email_verify",
            token_hash=hash_token(raw_verify_token),
            target=admin_user.email,
            expires_at=utc_now() + timedelta(hours=24),
        )
    )
    db.commit()

    record_audit_log(
        db,
        action="tenant.registered",
        resource_type="tenant",
        resource_id=tenant.id,
        tenant_id=tenant.id,
        actor_user_id=admin_user.id,
        actor_email=admin_user.email,
        details={"plan": tenant.subscription_plan},
        request=request,
    )

    resp = {
        "message": "Hotel tenant registered successfully. Please verify your email address.",
        "tenant_id": tenant.id,
        "tenant_slug": tenant.slug,
        "admin_user_id": admin_user.id,
        "delivery_mode": "sandbox",
    }
    if settings.APP_ENV != "production":
        resp["sandbox_email_verify_token"] = raw_verify_token
    return resp


@router.post("/accept-invite")
def accept_staff_invitation(payload: AcceptInviteRequest, request: Request, db: Session = Depends(get_db)):
    """Activate an employee account using an invitation token issued by Hotel Admin."""
    ok, msg = validate_password_strength(payload.password)
    if not ok:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg)

    invite = (
        db.query(StaffInvitation)
        .filter(StaffInvitation.token_hash == hash_token(payload.invite_token))
        .first()
    )
    now = utc_now()
    if not invite or invite.accepted_at is not None or ensure_utc(invite.expires_at) < now:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invitation token is invalid or expired.")

    if db.query(User).filter(or_(User.email == invite.email, User.username == payload.username)).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username or email already exists.")

    user = User(
        tenant_id=invite.tenant_id,
        username=payload.username,
        email=invite.email,
        full_name=invite.full_name,
        password_hash=hash_password(payload.password),
        role=invite.role,
        department=invite.department,
        is_active=True,
        is_email_verified=True,
    )
    invite.accepted_at = now
    db.add(user)
    db.commit()

    record_audit_log(
        db,
        action="employee.invite_accepted",
        resource_type="user",
        resource_id=user.id,
        tenant_id=invite.tenant_id,
        actor_user_id=user.id,
        actor_email=user.email,
        request=request,
    )
    return {"message": "Staff account activated. You may now sign in.", "user_id": user.id}


@router.post("/verify-email")
def verify_email(payload: VerifyEmailRequest, db: Session = Depends(get_db)):
    """Verify user email address using single-use token."""
    record = (
        db.query(VerificationToken)
        .filter(
            VerificationToken.token_type == "email_verify",
            VerificationToken.token_hash == hash_token(payload.token),
            VerificationToken.used_at.is_(None),
        )
        .first()
    )
    now = utc_now()
    if not record or ensure_utc(record.expires_at) < now:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Verification token is invalid or expired.")

    user = db.get(User, record.user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    record.used_at = now
    user.is_email_verified = True
    db.commit()
    return {"message": "Email verified successfully."}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    """Request password reset token (Sandbox returns preview token for dev/test)."""
    user = db.query(User).filter(User.email == payload.email.lower()).first()
    raw_token = generate_secure_token(24)
    if user:
        db.add(
            VerificationToken(
                user_id=user.id,
                token_type="password_reset",
                token_hash=hash_token(raw_token),
                target=user.email,
                expires_at=utc_now() + timedelta(minutes=30),
            )
        )
        db.commit()

    resp = {
        "message": "If an account exists for that email, a password reset link has been sent.",
        "delivery_mode": "sandbox",
    }
    if user and settings.APP_ENV != "production":
        resp["sandbox_reset_token"] = raw_token
    return resp


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, request: Request, db: Session = Depends(get_db)):
    """Complete password reset and revoke all existing sessions."""
    ok, msg = validate_password_strength(payload.new_password)
    if not ok:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg)

    record = (
        db.query(VerificationToken)
        .filter(
            VerificationToken.token_type == "password_reset",
            VerificationToken.token_hash == hash_token(payload.token),
            VerificationToken.used_at.is_(None),
        )
        .first()
    )
    now = utc_now()
    if not record or ensure_utc(record.expires_at) < now:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Reset token is invalid or expired.")

    user = db.get(User, record.user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    user.password_hash = hash_password(payload.new_password)
    user.failed_login_attempts = 0
    user.locked_until = None
    record.used_at = now
    # Revoke active sessions for security
    db.query(UserSession).filter(UserSession.user_id == user.id).update({"is_revoked": True})
    db.commit()

    record_audit_log(
        db,
        action="auth.password_reset",
        resource_type="user",
        resource_id=user.id,
        tenant_id=user.tenant_id,
        actor_user_id=user.id,
        actor_email=user.email,
        request=request,
    )
    return {"message": "Password updated and existing sessions revoked."}


@router.post("/refresh", response_model=TokenBundleResponse)
def refresh_access_token(payload: RefreshTokenRequest, db: Session = Depends(get_db)):
    """Rotate refresh token and issue a fresh access token."""
    try:
        claims = decode_token(payload.refresh_token)
    except jwt.PyJWTError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired refresh token.")

    if claims.get("type") != "refresh":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token type.")

    session = db.get(UserSession, claims.get("sid"))
    if not session or session.is_revoked or session.refresh_token_jti != claims.get("jti"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh session revoked or reused.")

    now = utc_now()
    if ensure_utc(session.expires_at) < now:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired.")

    user = db.get(User, session.user_id)
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account inactive.")

    new_refresh, new_jti, new_exp = create_refresh_token(user.id, session.id)
    new_access = create_access_token(user.id, user.role, user.tenant_id, session.id)
    session.refresh_token_jti = new_jti
    session.expires_at = new_exp
    session.last_active_at = now
    db.commit()

    return TokenBundleResponse(
        access_token=new_access,
        refresh_token=new_refresh,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        session_id=session.id,
        user=_build_user_profile(db, user),
    )


@router.post("/logout")
def logout(auth: tuple[User, UserSession] = Depends(get_current_auth), db: Session = Depends(get_db)):
    """Revoke the current device session."""
    user, session = auth
    session.is_revoked = True
    db.commit()
    return {"message": "Logged out successfully.", "user_id": user.id}


@router.post("/logout-all")
def logout_all_devices(auth: tuple[User, UserSession] = Depends(get_current_auth), db: Session = Depends(get_db)):
    """Revoke all active sessions across every device."""
    user, _ = auth
    db.query(UserSession).filter(UserSession.user_id == user.id).update({"is_revoked": True})
    db.commit()
    return {"message": "All device sessions revoked."}


@router.get("/me", response_model=UserProfileResponse)
def get_me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Return authenticated user profile and RBAC permissions."""
    return _build_user_profile(db, user)


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    auth: tuple[User, UserSession] = Depends(get_current_auth),
    db: Session = Depends(get_db),
):
    """Change password with complexity enforcement."""
    user, current_session = auth
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect.")

    ok, msg = validate_password_strength(payload.new_password)
    if not ok:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg)

    user.password_hash = hash_password(payload.new_password)
    db.query(UserSession).filter(UserSession.user_id == user.id, UserSession.id != current_session.id).update({"is_revoked": True})
    db.commit()

    record_audit_log(
        db,
        action="auth.password_changed",
        resource_type="user",
        resource_id=user.id,
        tenant_id=user.tenant_id,
        actor_user_id=user.id,
        actor_email=user.email,
        request=request,
    )
    return {"message": "Password changed successfully. Other sessions have been signed out."}


@router.get("/sessions", response_model=list[SessionItemResponse])
def list_sessions(auth: tuple[User, UserSession] = Depends(get_current_auth), db: Session = Depends(get_db)):
    """List multi-device sessions for the current user."""
    user, current_session = auth
    rows = (
        db.query(UserSession)
        .filter(UserSession.user_id == user.id)
        .order_by(UserSession.last_active_at.desc())
        .all()
    )
    return [
        SessionItemResponse(
            id=row.id,
            device_name=row.device_name,
            ip_address=row.ip_address,
            user_agent=row.user_agent,
            is_current=row.id == current_session.id,
            is_revoked=row.is_revoked,
            last_active_at=row.last_active_at,
            created_at=row.created_at,
            expires_at=row.expires_at,
        )
        for row in rows
    ]


@router.delete("/sessions/{session_id}")
def revoke_session(session_id: str, auth: tuple[User, UserSession] = Depends(get_current_auth), db: Session = Depends(get_db)):
    """Revoke a specific device session owned by the current user."""
    user, _ = auth
    target = db.get(UserSession, session_id)
    if not target or target.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found.")
    target.is_revoked = True
    db.commit()
    return {"message": "Session revoked."}


@router.get("/login-history", response_model=list[LoginHistoryResponse])
def get_login_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Retrieve recent login attempts and anomaly flags for the signed-in account."""
    rows = (
        db.query(LoginHistory)
        .filter(LoginHistory.user_id == user.id)
        .order_by(LoginHistory.created_at.desc())
        .limit(30)
        .all()
    )
    return [
        LoginHistoryResponse(
            id=r.id,
            identifier=r.identifier,
            login_method=r.login_method,
            ip_address=r.ip_address,
            user_agent=r.user_agent,
            success=r.success,
            is_anomalous=r.is_anomalous,
            failure_reason=r.failure_reason,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.post("/mfa/setup")
def setup_mfa(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Generate a new TOTP secret and otpauth URI for MFA enrollment."""
    secret = generate_totp_secret()
    user.mfa_secret = secret
    db.commit()
    return {
        "secret": secret,
        "otpauth_uri": get_totp_uri(secret, user.email),
        "message": "Scan the URI in your authenticator app and confirm with a 6-digit code.",
    }


@router.post("/mfa/confirm")
def confirm_mfa(payload: MfaConfirmRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Verify TOTP code and enable MFA for the account."""
    if not user.mfa_secret or not verify_totp_code(user.mfa_secret, payload.totp_code):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid authenticator code.")
    user.mfa_enabled = True
    db.commit()
    record_audit_log(
        db,
        action="auth.mfa_enabled",
        resource_type="user",
        resource_id=user.id,
        tenant_id=user.tenant_id,
        actor_user_id=user.id,
        actor_email=user.email,
        request=request,
    )
    return {"message": "MFA enabled successfully."}


@router.post("/mfa/disable")
def disable_mfa(payload: MfaConfirmRequest, request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Disable MFA after verifying current TOTP code."""
    if not user.mfa_enabled or not verify_totp_code(user.mfa_secret or "", payload.totp_code):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid authenticator code.")
    user.mfa_enabled = False
    user.mfa_secret = None
    db.commit()
    record_audit_log(
        db,
        action="auth.mfa_disabled",
        resource_type="user",
        resource_id=user.id,
        tenant_id=user.tenant_id,
        actor_user_id=user.id,
        actor_email=user.email,
        request=request,
    )
    return {"message": "MFA disabled."}


@router.get("/export-my-data")
def export_personal_data(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """GDPR / Privacy compliant personal data export."""
    prefs = db.query(GuestPreference).filter(GuestPreference.guest_user_id == user.id).all()
    consumptions = db.query(ConsumptionRecord).filter(ConsumptionRecord.guest_user_id == user.id).all()
    logins = (
        db.query(LoginHistory)
        .filter(LoginHistory.user_id == user.id)
        .order_by(LoginHistory.created_at.desc())
        .limit(20)
        .all()
    )
    return {
        "exported_at": utc_now().isoformat(),
        "profile": _build_user_profile(db, user).model_dump(),
        "preferences": [{"product_id": p.product_id, "preference": p.preference} for p in prefs],
        "consumption_count": len(consumptions),
        "consumptions": [
            {
                "id": c.id,
                "product_id": c.product_id,
                "quantity": c.quantity,
                "total_amount": float(c.total_amount),
                "billing_status": c.billing_status,
                "created_at": c.created_at.isoformat(),
            }
            for c in consumptions
        ],
        "recent_logins": [
            {
                "method": l.login_method,
                "ip": l.ip_address,
                "success": l.success,
                "at": l.created_at.isoformat(),
            }
            for l in logins
        ],
    }
