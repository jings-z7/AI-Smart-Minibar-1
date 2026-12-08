"""Pydantic schemas for Authentication, Sessions, MFA, Invitations, and Users."""

from datetime import datetime
from pydantic import BaseModel, EmailStr, Field


class StaffLoginRequest(BaseModel):
    identifier: str = Field(..., min_length=2, max_length=255, description="Email or username")
    password: str = Field(..., min_length=1, max_length=128)
    device_name: str = Field(default="Web Browser", max_length=120)
    totp_code: str | None = Field(default=None, max_length=12)


class MfaVerifyLoginRequest(BaseModel):
    mfa_challenge_token: str
    totp_code: str = Field(..., min_length=6, max_length=12)
    device_name: str = Field(default="Web Browser", max_length=120)


class GuestBookingLoginRequest(BaseModel):
    hotel_slug: str = Field(..., min_length=2, max_length=100)
    room_number: str = Field(..., min_length=1, max_length=20)
    verification_code: str = Field(..., min_length=4, max_length=32, description="Check-in verification code or booking reference")
    device_name: str = Field(default="Mobile Browser", max_length=120)


class OtpRequestPayload(BaseModel):
    target: str = Field(..., min_length=3, max_length=255, description="Email or phone number")
    purpose: str = Field(default="otp_login", pattern="^(otp_login|email_verify)$")


class OtpVerifyLoginRequest(BaseModel):
    target: str = Field(..., min_length=3, max_length=255)
    otp_code: str = Field(..., min_length=6, max_length=10)
    device_name: str = Field(default="Web Browser", max_length=120)


class TenantRegisterRequest(BaseModel):
    hotel_name: str = Field(..., min_length=2, max_length=160)
    hotel_slug: str = Field(..., min_length=2, max_length=80, pattern="^[a-z0-9-]+$")
    admin_full_name: str = Field(..., min_length=2, max_length=120)
    admin_email: EmailStr
    admin_username: str = Field(..., min_length=3, max_length=60, pattern="^[a-zA-Z0-9_.-]+$")
    password: str = Field(..., min_length=8, max_length=128)
    subscription_plan: str = Field(default="professional", pattern="^(starter|professional|enterprise)$")


class AcceptInviteRequest(BaseModel):
    invite_token: str = Field(..., min_length=10)
    username: str = Field(..., min_length=3, max_length=60, pattern="^[a-zA-Z0-9_.-]+$")
    password: str = Field(..., min_length=8, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=10)
    new_password: str = Field(..., min_length=8, max_length=128)


class VerifyEmailRequest(BaseModel):
    token: str = Field(..., min_length=10)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=8, max_length=128)


class RefreshTokenRequest(BaseModel):
    refresh_token: str


class MfaConfirmRequest(BaseModel):
    totp_code: str = Field(..., min_length=6, max_length=12)


class UserProfileResponse(BaseModel):
    id: str
    tenant_id: str | None
    tenant_name: str | None = None
    tenant_slug: str | None = None
    username: str
    email: str
    phone: str | None
    full_name: str
    role: str
    department: str | None
    is_active: bool
    is_email_verified: bool
    mfa_enabled: bool
    last_login_at: datetime | None
    permissions: list[str]


class TokenBundleResponse(BaseModel):
    requires_mfa: bool = False
    mfa_challenge_token: str | None = None
    access_token: str | None = None
    refresh_token: str | None = None
    token_type: str = "bearer"
    expires_in: int = 1800
    session_id: str | None = None
    user: UserProfileResponse | None = None


class SessionItemResponse(BaseModel):
    id: str
    device_name: str
    ip_address: str | None
    user_agent: str | None
    is_current: bool
    is_revoked: bool
    last_active_at: datetime
    created_at: datetime
    expires_at: datetime


class LoginHistoryResponse(BaseModel):
    id: str
    identifier: str
    login_method: str
    ip_address: str | None
    user_agent: str | None
    success: bool
    is_anomalous: bool
    failure_reason: str | None
    created_at: datetime
