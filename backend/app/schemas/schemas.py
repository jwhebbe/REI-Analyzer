from pydantic import BaseModel, EmailStr, Field
from datetime import datetime
from typing import Optional


# ─── AUTH ───────────────────────────────────────────────
class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)
    full_name: str = Field(min_length=1)
    company: str = ""


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserResponse(BaseModel):
    id: str
    email: str
    full_name: str
    company: str
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


# ─── PROPERTY ───────────────────────────────────────────
class PropertyCreate(BaseModel):
    name: str = "New Property"
    address: str = ""
    city: str = ""
    state: str = ""
    zip_code: str = ""
    purchase_price: float = 250000
    down_payment_pct: float = 20
    closing_costs: float = 5000
    interest_rate: float = 6.5
    loan_term: int = 30
    monthly_rent: float = 2000
    vacancy_pct: float = 5
    rent_growth_pct: float = 2
    repairs: float = 100
    insurance: float = 120
    property_tax: float = 250
    mgmt_fee_pct: float = 8
    other_expenses: float = 50
    appreciation_pct: float = 3
    irr_horizon: int = 10
    tenant_name: str = ""
    tenant_ssn: str = ""


class PropertyUpdate(PropertyCreate):
    pass


class PropertyResponse(PropertyCreate):
    id: str
    user_id: str
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# ─── DEAL ───────────────────────────────────────────────
class DealCreate(BaseModel):
    deal_name: str = "New Deal"
    deal_type: str = "Residential"
    analyst: str = ""
    address: str = ""
    asking_price: float = 300000
    offer_price: float = 280000
    closing_costs: float = 6000
    rehab_budget: float = 15000
    down_payment_pct: float = 25
    interest_rate: float = 7.0
    loan_term: int = 30
    gross_rent: float = 2500
    vacancy_pct: float = 5
    other_income: float = 0
    property_tax: float = 300
    insurance: float = 150
    repairs: float = 100
    mgmt_fee_pct: float = 8
    hoa: float = 0
    other_expenses: float = 50
    hold_period: int = 5
    appreciation_pct: float = 3
    rent_growth_pct: float = 2
    exit_cap_rate: float = 7
    min_coc: float = 8
    min_irr: float = 12
    min_cap_rate: float = 6
    status: str = "draft"
    notes: str = ""


class DealUpdate(DealCreate):
    pass


class DealResponse(DealCreate):
    id: str
    user_id: str
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# ─── REPORT ─────────────────────────────────────────────
class ReportResponse(BaseModel):
    id: str
    report_type: str
    entity_id: Optional[str]
    filename: str
    blob_url: str
    created_at: datetime

    class Config:
        from_attributes = True


# ─── METRICS (computed, not stored) ─────────────────────
class PropertyMetrics(BaseModel):
    down_payment: float
    loan_amount: float
    total_cash_in: float
    monthly_mortgage: float
    gross_rent: float
    effective_rent: float
    mgmt_fee: float
    total_expenses: float
    monthly_cashflow: float
    annual_cashflow: float
    annual_noi: float
    cash_on_cash: float
    cap_rate: float
    irr: float
    future_value: float
    loan_balance_at_sale: float
    net_proceeds: float
    sp500_comparison: float
    total_return: float


class DealMetrics(BaseModel):
    down_payment: float
    loan_amount: float
    total_cash_in: float
    monthly_mortgage: float
    effective_rent: float
    mgmt_fee: float
    total_expenses: float
    monthly_cashflow: float
    annual_cashflow: float
    annual_noi: float
    cash_on_cash: float
    cap_rate: float
    irr: float
    dscr: float
    exit_value: float
    loan_balance_at_exit: float
    net_proceeds: float
    break_even_rent: float
    rent_cushion: float
    max_vacancy: float
    discount_from_asking: float
    projected_equity: float
    total_return: float
    verdict: str
    verdict_score: int  # 0-3
    coc_met: bool
    irr_met: bool
    cap_met: bool
    yearly_projections: list[dict]


class PortfolioMetrics(BaseModel):
    total_annual_cashflow: float
    portfolio_coc: float
    total_value: float
    total_equity: float
    total_liabilities: float
    net_equity: float
    property_count: int
    properties: list[dict]
