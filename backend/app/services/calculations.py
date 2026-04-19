"""
Core financial calculation engine for REI Analyzer.
All computations are pure functions — no side effects, no DB access.
"""
import math
from typing import Optional


def calc_mortgage_payment(principal: float, annual_rate: float, years: int) -> float:
    """Monthly mortgage payment using standard amortization formula."""
    if principal <= 0 or annual_rate <= 0 or years <= 0:
        return 0.0
    r = annual_rate / 100 / 12
    n = years * 12
    return (principal * r * (1 + r) ** n) / ((1 + r) ** n - 1)


def calc_loan_balance(principal: float, annual_rate: float, years: int, months_paid: int) -> float:
    """Remaining loan balance after N months of payments."""
    if principal <= 0 or annual_rate <= 0:
        return 0.0
    r = annual_rate / 100 / 12
    n = years * 12
    if months_paid >= n:
        return 0.0
    pmt = calc_mortgage_payment(principal, annual_rate, years)
    return principal * (1 + r) ** months_paid - pmt * ((1 + r) ** months_paid - 1) / r


def calc_irr(cashflows: list[float], guess: float = 0.1) -> float:
    """Internal rate of return using Newton-Raphson iteration."""
    rate = guess
    for _ in range(200):
        npv = sum(cf / (1 + rate) ** t for t, cf in enumerate(cashflows))
        dnpv = sum(-t * cf / (1 + rate) ** (t + 1) for t, cf in enumerate(cashflows))
        if abs(dnpv) < 1e-12:
            break
        new_rate = rate - npv / dnpv
        if abs(new_rate - rate) < 1e-8:
            return new_rate
        rate = new_rate
    return rate


def compute_property_metrics(p: dict) -> dict:
    """Compute all return metrics for a single property."""
    pp = p.get("purchase_price", 0)
    dp = pp * (p.get("down_payment_pct", 0) / 100)
    loan = pp - dp
    total_cash_in = dp + p.get("closing_costs", 0)

    monthly_mort = calc_mortgage_payment(loan, p.get("interest_rate", 0), p.get("loan_term", 0))
    gross_rent = p.get("monthly_rent", 0)
    eff_rent = gross_rent * (1 - p.get("vacancy_pct", 0) / 100)
    mgmt_fee = eff_rent * (p.get("mgmt_fee_pct", 0) / 100)

    total_exp = (
        p.get("repairs", 0) + p.get("insurance", 0) + p.get("property_tax", 0)
        + mgmt_fee + p.get("other_expenses", 0)
    )

    monthly_cf = eff_rent - total_exp - monthly_mort
    annual_cf = monthly_cf * 12
    annual_noi = (eff_rent - total_exp) * 12
    coc = (annual_cf / total_cash_in * 100) if total_cash_in > 0 else 0
    cap_rate = (annual_noi / pp * 100) if pp > 0 else 0

    horizon = p.get("irr_horizon", 10)
    app_rate = p.get("appreciation_pct", 0) / 100
    rent_growth = p.get("rent_growth_pct", 0) / 100
    future_val = pp * (1 + app_rate) ** horizon
    loan_bal = calc_loan_balance(loan, p.get("interest_rate", 0), p.get("loan_term", 0), horizon * 12)
    net_proceeds = future_val - loan_bal - future_val * 0.06  # 6% selling costs

    # IRR cashflows
    cfs = [-total_cash_in]
    for y in range(1, horizon + 1):
        r = eff_rent * (1 + rent_growth) ** (y - 1)
        acf = (r - total_exp) * 12 - monthly_mort * 12
        cfs.append(acf + net_proceeds if y == horizon else acf)

    irr = calc_irr(cfs) * 100 if len(cfs) > 1 else 0

    sp500 = total_cash_in * (1.105 ** horizon) - total_cash_in
    total_return = net_proceeds + annual_cf * horizon - total_cash_in

    return {
        "down_payment": round(dp, 2),
        "loan_amount": round(loan, 2),
        "total_cash_in": round(total_cash_in, 2),
        "monthly_mortgage": round(monthly_mort, 2),
        "gross_rent": round(gross_rent, 2),
        "effective_rent": round(eff_rent, 2),
        "mgmt_fee": round(mgmt_fee, 2),
        "total_expenses": round(total_exp, 2),
        "monthly_cashflow": round(monthly_cf, 2),
        "annual_cashflow": round(annual_cf, 2),
        "annual_noi": round(annual_noi, 2),
        "cash_on_cash": round(coc, 2),
        "cap_rate": round(cap_rate, 2),
        "irr": round(irr, 2),
        "future_value": round(future_val, 2),
        "loan_balance_at_sale": round(loan_bal, 2),
        "net_proceeds": round(net_proceeds, 2),
        "sp500_comparison": round(sp500, 2),
        "total_return": round(total_return, 2),
    }


def compute_deal_metrics(d: dict) -> dict:
    """Compute all underwriting metrics for a deal."""
    pp = d.get("offer_price", 0)
    dp = pp * (d.get("down_payment_pct", 0) / 100)
    loan = pp - dp
    total_cash_in = dp + d.get("closing_costs", 0) + d.get("rehab_budget", 0)

    monthly_mort = calc_mortgage_payment(loan, d.get("interest_rate", 0), d.get("loan_term", 0))
    eff_rent = d.get("gross_rent", 0) * (1 - d.get("vacancy_pct", 0) / 100) + d.get("other_income", 0)
    mgmt_fee = eff_rent * (d.get("mgmt_fee_pct", 0) / 100)

    total_exp = (
        d.get("property_tax", 0) + d.get("insurance", 0) + d.get("repairs", 0)
        + mgmt_fee + d.get("hoa", 0) + d.get("other_expenses", 0)
    )

    monthly_cf = eff_rent - total_exp - monthly_mort
    annual_cf = monthly_cf * 12
    annual_noi = (eff_rent - total_exp) * 12
    coc = (annual_cf / total_cash_in * 100) if total_cash_in > 0 else 0
    cap_rate = (annual_noi / pp * 100) if pp > 0 else 0
    dscr = ((eff_rent - total_exp) / monthly_mort) if monthly_mort > 0 else 0

    hold = d.get("hold_period", 5)
    rg = d.get("rent_growth_pct", 0) / 100
    exit_cap = d.get("exit_cap_rate", 0)

    # Exit value based on exit cap rate applied to terminal NOI
    terminal_noi = annual_noi * (1 + rg) ** hold
    if exit_cap > 0:
        exit_val = terminal_noi / (exit_cap / 100)
    else:
        exit_val = pp * (1 + d.get("appreciation_pct", 0) / 100) ** hold

    loan_bal = calc_loan_balance(loan, d.get("interest_rate", 0), d.get("loan_term", 0), hold * 12)
    net_proceeds = exit_val - loan_bal - exit_val * 0.06

    # IRR
    cfs = [-total_cash_in]
    for y in range(1, hold + 1):
        r = eff_rent * (1 + rg) ** (y - 1)
        acf = (r - total_exp) * 12 - monthly_mort * 12
        cfs.append(acf + net_proceeds if y == hold else acf)
    irr = calc_irr(cfs) * 100

    # Stress test
    break_even_rent = total_exp + monthly_mort
    rent_cushion = eff_rent - break_even_rent
    max_vacancy = (
        ((d.get("gross_rent", 0) - break_even_rent + d.get("other_income", 0)) / d.get("gross_rent", 0)) * 100
        if d.get("gross_rent", 0) > 0 else 0
    )
    discount = (
        ((d.get("asking_price", 0) - d.get("offer_price", 0)) / d.get("asking_price", 0)) * 100
        if d.get("asking_price", 0) > 0 else 0
    )
    proj_equity = exit_val - loan_bal
    total_return = net_proceeds + annual_cf * hold - total_cash_in

    # Verdict
    coc_met = coc >= d.get("min_coc", 0)
    irr_met = irr >= d.get("min_irr", 0)
    cap_met = cap_rate >= d.get("min_cap_rate", 0)
    score = sum([coc_met, irr_met, cap_met])
    verdict = ["Deal Misses Targets", "Deal Misses Targets", "Deal Has Merit", "Deal Looks Strong"][score]

    # Year-by-year
    yearly = []
    for y in range(1, hold + 1):
        r = eff_rent * (1 + rg) ** (y - 1)
        noi = (r - total_exp) * 12
        ycf = noi - monthly_mort * 12
        yearly.append({"year": y, "noi": round(noi, 2), "cashflow": round(ycf, 2)})

    return {
        "down_payment": round(dp, 2),
        "loan_amount": round(loan, 2),
        "total_cash_in": round(total_cash_in, 2),
        "monthly_mortgage": round(monthly_mort, 2),
        "effective_rent": round(eff_rent, 2),
        "mgmt_fee": round(mgmt_fee, 2),
        "total_expenses": round(total_exp, 2),
        "monthly_cashflow": round(monthly_cf, 2),
        "annual_cashflow": round(annual_cf, 2),
        "annual_noi": round(annual_noi, 2),
        "cash_on_cash": round(coc, 2),
        "cap_rate": round(cap_rate, 2),
        "irr": round(irr, 2),
        "dscr": round(dscr, 2),
        "exit_value": round(exit_val, 2),
        "loan_balance_at_exit": round(loan_bal, 2),
        "net_proceeds": round(net_proceeds, 2),
        "break_even_rent": round(break_even_rent, 2),
        "rent_cushion": round(rent_cushion, 2),
        "max_vacancy": round(max_vacancy, 2),
        "discount_from_asking": round(discount, 2),
        "projected_equity": round(proj_equity, 2),
        "total_return": round(total_return, 2),
        "verdict": verdict,
        "verdict_score": score,
        "coc_met": coc_met,
        "irr_met": irr_met,
        "cap_met": cap_met,
        "yearly_projections": yearly,
    }


def compute_portfolio_metrics(properties: list[dict]) -> dict:
    """Aggregate metrics across all properties in a portfolio."""
    total_cf = 0
    total_value = 0
    total_cash_in = 0
    total_liabilities = 0
    prop_summaries = []

    for p in properties:
        m = compute_property_metrics(p)
        total_cf += m["annual_cashflow"]
        total_value += p.get("purchase_price", 0)
        total_cash_in += m["total_cash_in"]
        total_liabilities += m["loan_amount"]
        prop_summaries.append({
            "id": p.get("id", ""),
            "name": p.get("name", ""),
            "purchase_price": p.get("purchase_price", 0),
            "monthly_cashflow": m["monthly_cashflow"],
            "annual_cashflow": m["annual_cashflow"],
            "cash_on_cash": m["cash_on_cash"],
            "irr": m["irr"],
            "cap_rate": m["cap_rate"],
        })

    coc = (total_cf / total_cash_in * 100) if total_cash_in > 0 else 0
    net_equity = total_value - total_liabilities

    return {
        "total_annual_cashflow": round(total_cf, 2),
        "portfolio_coc": round(coc, 2),
        "total_value": round(total_value, 2),
        "total_equity": round(total_cash_in, 2),
        "total_liabilities": round(total_liabilities, 2),
        "net_equity": round(net_equity, 2),
        "property_count": len(properties),
        "properties": prop_summaries,
    }
