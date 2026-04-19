import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column, String, Float, Integer, DateTime, ForeignKey, Text, Boolean
)
from sqlalchemy.orm import relationship
from app.database import Base


def gen_id() -> str:
    return str(uuid.uuid4())


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


# ─── USER ───────────────────────────────────────────────
class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=gen_id)
    email = Column(String(255), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=False)
    full_name = Column(String(255), nullable=False)
    company = Column(String(255), default="")
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=utcnow)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)

    properties = relationship("Property", back_populates="owner", cascade="all, delete-orphan")
    deals = relationship("Deal", back_populates="owner", cascade="all, delete-orphan")


# ─── PROPERTY ───────────────────────────────────────────
class Property(Base):
    __tablename__ = "properties"

    id = Column(String(36), primary_key=True, default=gen_id)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    name = Column(String(255), nullable=False, default="New Property")

    # Address
    address = Column(String(255), default="")
    city = Column(String(100), default="")
    state = Column(String(2), default="")
    zip_code = Column(String(10), default="")

    # Purchase & Financing
    purchase_price = Column(Float, default=250000)
    down_payment_pct = Column(Float, default=20)
    closing_costs = Column(Float, default=5000)
    interest_rate = Column(Float, default=6.5)
    loan_term = Column(Integer, default=30)

    # Income
    monthly_rent = Column(Float, default=2000)
    vacancy_pct = Column(Float, default=5)
    rent_growth_pct = Column(Float, default=2)

    # Expenses
    repairs = Column(Float, default=100)
    insurance = Column(Float, default=120)
    property_tax = Column(Float, default=250)
    mgmt_fee_pct = Column(Float, default=8)
    other_expenses = Column(Float, default=50)

    # Analysis
    appreciation_pct = Column(Float, default=3)
    irr_horizon = Column(Integer, default=10)

    # Tenant
    tenant_name = Column(String(255), default="")
    tenant_ssn = Column(String(11), default="")

    # Metadata
    created_at = Column(DateTime, default=utcnow)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)

    owner = relationship("User", back_populates="properties")
    expenses = relationship("Expense", back_populates="property", cascade="all, delete-orphan")


# ─── EXPENSE ───────────────────────────────────────────
class Expense(Base):
    __tablename__ = "expenses"

    id = Column(String(36), primary_key=True, default=gen_id)
    property_id = Column(String(36), ForeignKey("properties.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)

    # Core fields
    amount = Column(Float, nullable=False)
    category = Column(String(50), nullable=False)  # repairs, insurance, property_tax, utilities, hoa, management, capex, other
    description = Column(String(500), default="")
    vendor = Column(String(255), default="")
    date = Column(DateTime, nullable=False, default=utcnow)

    # Receipt
    receipt_filename = Column(String(255), default="")
    receipt_blob_url = Column(String(1000), default="")

    # AI-extracted data (from receipt upload)
    ai_extracted = Column(Boolean, default=False)
    ai_confidence = Column(Float, default=0)

    # Metadata
    created_at = Column(DateTime, default=utcnow)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)

    property = relationship("Property", back_populates="expenses")


# ─── DEAL ───────────────────────────────────────────────
class Deal(Base):
    __tablename__ = "deals"

    id = Column(String(36), primary_key=True, default=gen_id)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)

    # Deal Info
    deal_name = Column(String(255), default="New Deal")
    deal_type = Column(String(100), default="Residential")
    analyst = Column(String(255), default="")
    address = Column(String(500), default="")

    # Purchase
    asking_price = Column(Float, default=300000)
    offer_price = Column(Float, default=280000)
    closing_costs = Column(Float, default=6000)
    rehab_budget = Column(Float, default=15000)

    # Financing
    down_payment_pct = Column(Float, default=25)
    interest_rate = Column(Float, default=7.0)
    loan_term = Column(Integer, default=30)

    # Income
    gross_rent = Column(Float, default=2500)
    vacancy_pct = Column(Float, default=5)
    other_income = Column(Float, default=0)

    # Expenses
    property_tax = Column(Float, default=300)
    insurance = Column(Float, default=150)
    repairs = Column(Float, default=100)
    mgmt_fee_pct = Column(Float, default=8)
    hoa = Column(Float, default=0)
    other_expenses = Column(Float, default=50)

    # Hold & Exit
    hold_period = Column(Integer, default=5)
    appreciation_pct = Column(Float, default=3)
    rent_growth_pct = Column(Float, default=2)
    exit_cap_rate = Column(Float, default=7)

    # Hurdles
    min_coc = Column(Float, default=8)
    min_irr = Column(Float, default=12)
    min_cap_rate = Column(Float, default=6)

    # Metadata
    status = Column(String(50), default="draft")  # draft, active, passed, closed
    notes = Column(Text, default="")
    created_at = Column(DateTime, default=utcnow)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)

    owner = relationship("User", back_populates="deals")


# ─── GENERATED REPORT ──────────────────────────────────
class Report(Base):
    __tablename__ = "reports"

    id = Column(String(36), primary_key=True, default=gen_id)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    report_type = Column(String(50), nullable=False)  # deal_report, schedule_e, crp, portfolio_summary
    entity_id = Column(String(36))  # property_id or deal_id
    filename = Column(String(255), nullable=False)
    blob_url = Column(String(1000), default="")
    created_at = Column(DateTime, default=utcnow)
