"""Multi-tenant Hotel / Organization model."""

from datetime import datetime
import uuid
from sqlalchemy import DateTime, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base
from app.core.security import utc_now


class Tenant(Base):
    __tablename__ = "tenants"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    slug: Mapped[str] = mapped_column(String(100), unique=True, index=True, nullable=False)
    logo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    address: Mapped[str | None] = mapped_column(Text, nullable=True)
    contact_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    contact_phone: Mapped[str | None] = mapped_column(String(50), nullable=True)
    subscription_plan: Mapped[str] = mapped_column(String(40), default="professional", nullable=False)
    subscription_status: Mapped[str] = mapped_column(String(30), default="active", nullable=False)
    checkout_access_policy: Mapped[str] = mapped_column(String(40), default="grace_24h", nullable=False)
    brand_primary_color: Mapped[str] = mapped_column(String(20), default="#0B192C", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    users = relationship("User", back_populates="tenant")
    rooms = relationship("Room", back_populates="tenant")
