"""
PDF generation for deal reports, Schedule E, and CRP.
Uses ReportLab to create professional, print-ready PDFs.
"""
import io
from datetime import datetime
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.lib.colors import HexColor
from reportlab.platypus import (
    SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer, HRFlowable
)
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER, TA_RIGHT
from app.services.calculations import compute_deal_metrics, compute_property_metrics


BLUE = HexColor("#1565c0")
DARK = HexColor("#0f2d52")
GREEN = HexColor("#1a6b3c")
RED = HexColor("#c0392b")
LIGHT_BG = HexColor("#f0f4f8")
WHITE = HexColor("#ffffff")


def _fmt(n, decimals=0):
    return f"${n:,.{decimals}f}"


def _pct(n, decimals=1):
    return f"{n:.{decimals}f}%"


def _styles():
    ss = getSampleStyleSheet()
    ss.add(ParagraphStyle("Title2", parent=ss["Title"], fontSize=20, textColor=DARK, spaceAfter=4))
    ss.add(ParagraphStyle("Sub", parent=ss["Normal"], fontSize=11, textColor=HexColor("#5a7fa8"), alignment=TA_CENTER))
    ss.add(ParagraphStyle("SectionHead", parent=ss["Heading2"], fontSize=13, textColor=BLUE, spaceBefore=16, spaceAfter=6))
    ss.add(ParagraphStyle("Disclaimer", parent=ss["Normal"], fontSize=8, textColor=HexColor("#888888"), spaceBefore=12))
    return ss


def _table_style():
    return TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), BLUE),
        ("TEXTCOLOR", (0, 0), (-1, 0), WHITE),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("GRID", (0, 0), (-1, -1), 0.5, HexColor("#d0e4f5")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [WHITE, LIGHT_BG]),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ])


def generate_deal_report_pdf(deal_data: dict) -> bytes:
    """Generate a one-page deal underwriting report PDF."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, topMargin=0.5 * inch, bottomMargin=0.5 * inch)
    ss = _styles()
    m = compute_deal_metrics(deal_data)
    elements = []

    # Header
    elements.append(Paragraph(deal_data.get("deal_name", "Deal Report"), ss["Title2"]))
    sub = f"{deal_data.get('deal_type', '')} | {deal_data.get('analyst', '')} | {deal_data.get('address', '')}"
    elements.append(Paragraph(sub, ss["Sub"]))
    elements.append(Spacer(1, 8))

    # Verdict
    v_color = {3: GREEN, 2: HexColor("#e67e22")}.get(m["verdict_score"], RED)
    elements.append(Paragraph(
        f'<font color="{v_color.hexval()}" size="16"><b>{m["verdict"]}</b></font>',
        ParagraphStyle("Verdict", alignment=TA_CENTER, spaceBefore=8, spaceAfter=8)
    ))
    elements.append(HRFlowable(width="100%", thickness=1, color=BLUE))

    # Return metrics vs targets
    elements.append(Paragraph("Return Metrics vs. Targets", ss["SectionHead"]))
    data = [
        ["Metric", "Actual", "Target", "Status"],
        ["Cash-on-Cash", _pct(m["cash_on_cash"]), _pct(deal_data.get("min_coc", 0)), "Met" if m["coc_met"] else "Missed"],
        ["IRR", _pct(m["irr"]), _pct(deal_data.get("min_irr", 0)), "Met" if m["irr_met"] else "Missed"],
        ["Cap Rate", _pct(m["cap_rate"]), _pct(deal_data.get("min_cap_rate", 0)), "Met" if m["cap_met"] else "Missed"],
    ]
    t = Table(data, colWidths=[1.8 * inch, 1.5 * inch, 1.5 * inch, 1.2 * inch])
    t.setStyle(_table_style())
    elements.append(t)

    # Deal summary
    elements.append(Paragraph("Deal Summary", ss["SectionHead"]))
    data2 = [
        ["Metric", "Value"],
        ["Total Cash In", _fmt(m["total_cash_in"])],
        ["Loan Amount", _fmt(m["loan_amount"])],
        ["Monthly Mortgage", _fmt(m["monthly_mortgage"])],
        ["Monthly Cashflow", _fmt(m["monthly_cashflow"])],
        ["Annual NOI", _fmt(m["annual_noi"])],
        ["DSCR", f"{m['dscr']:.2f}"],
    ]
    t2 = Table(data2, colWidths=[3 * inch, 3 * inch])
    t2.setStyle(_table_style())
    elements.append(t2)

    # Exit analysis
    elements.append(Paragraph("Exit Analysis", ss["SectionHead"]))
    data3 = [
        ["Metric", "Value"],
        ["Projected Exit Value", _fmt(m["exit_value"])],
        ["Remaining Loan", _fmt(m["loan_balance_at_exit"])],
        ["Net Proceeds (after 6% costs)", _fmt(m["net_proceeds"])],
        ["Total Return", _fmt(m["total_return"])],
    ]
    t3 = Table(data3, colWidths=[3 * inch, 3 * inch])
    t3.setStyle(_table_style())
    elements.append(t3)

    # Stress test
    elements.append(Paragraph("Break-Even Stress Test", ss["SectionHead"]))
    data4 = [
        ["Metric", "Value"],
        ["Break-Even Rent", f"{_fmt(m['break_even_rent'])}/mo"],
        ["Rent Cushion", f"{_fmt(m['rent_cushion'])}/mo"],
        ["Max Vacancy Before Loss", _pct(m["max_vacancy"])],
        ["Discount from Asking", _pct(m["discount_from_asking"])],
        ["Projected Equity at Exit", _fmt(m["projected_equity"])],
    ]
    t4 = Table(data4, colWidths=[3 * inch, 3 * inch])
    t4.setStyle(_table_style())
    elements.append(t4)

    # Disclaimer
    elements.append(Paragraph(
        f"Generated {datetime.now().strftime('%Y-%m-%d %H:%M')} — For analysis purposes only. "
        "Consult qualified professionals before making investment decisions.",
        ss["Disclaimer"]
    ))

    doc.build(elements)
    return buf.getvalue()


def generate_schedule_e_pdf(properties: list[dict], owner_name: str, ssn: str, tax_year: str) -> bytes:
    """Generate a draft Schedule E PDF."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, topMargin=0.5 * inch)
    ss = _styles()
    elements = []

    elements.append(Paragraph("SCHEDULE E (Form 1040) — Supplemental Income and Loss", ss["Title2"]))
    elements.append(Paragraph(f"DRAFT — {tax_year} | {owner_name} | SSN: {ssn}", ss["Sub"]))
    elements.append(Spacer(1, 4))
    elements.append(Paragraph(
        '<font color="#c0392b"><b>DRAFT — FOR CPA REVIEW ONLY.</b> '
        "This is not an official IRS form.</font>",
        ParagraphStyle("Warning", fontSize=9, alignment=TA_CENTER, spaceBefore=4, spaceAfter=8)
    ))

    headers = ["Line", "Description"] + [p.get("name", f"Prop {i+1}") for i, p in enumerate(properties)] + ["Total"]
    col_w = [0.5 * inch, 1.8 * inch] + [1.2 * inch] * len(properties) + [1 * inch]

    rows = [headers]
    metrics = [compute_property_metrics(p) for p in properties]

    # Rents received
    rents = [round(m["effective_rent"] * 12, 2) for m in metrics]
    rows.append(["3", "Rents received"] + [_fmt(r) for r in rents] + [_fmt(sum(rents))])

    # Expenses
    for label, key in [("7", "repairs"), ("9", "insurance"), ("16", "property_tax")]:
        vals = [round(p.get(key.replace("property_tax", "property_tax"), 0) * 12, 2) for p in properties]
        nice = {"7": "Cleaning & maintenance", "9": "Insurance", "16": "Taxes"}
        rows.append([label, nice.get(label, key)] + [_fmt(v) for v in vals] + [_fmt(sum(vals))])

    # Depreciation
    deps = [round(p.get("purchase_price", 0) * 0.8 / 27.5, 2) for p in properties]
    rows.append(["18", "Depreciation (27.5yr)"] + [_fmt(d) for d in deps] + [_fmt(sum(deps))])

    # Net
    nets = [round(rents[i] - sum(p.get(k, 0) * 12 for k in ["repairs", "insurance", "property_tax"]) - deps[i], 2) for i, p in enumerate(properties)]
    rows.append(["21", "Net income (loss)"] + [_fmt(n) for n in nets] + [_fmt(sum(nets))])

    t = Table(rows, colWidths=col_w[:len(headers)])
    t.setStyle(_table_style())
    elements.append(t)

    elements.append(Paragraph(
        "This is a simplified draft Schedule E for reference purposes only. Always consult a qualified CPA.",
        ss["Disclaimer"]
    ))

    doc.build(elements)
    return buf.getvalue()


def generate_crp_pdf(property_data: dict, owner_name: str, tax_year: str) -> bytes:
    """Generate a Certificate of Rent Paid PDF."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, topMargin=0.75 * inch)
    ss = _styles()
    elements = []

    elements.append(Paragraph(f"CERTIFICATE OF RENT PAID (CRP) — {tax_year}", ss["Title2"]))
    elements.append(Paragraph("DRAFT — FOR CPA REVIEW ONLY", ParagraphStyle("W", fontSize=10, textColor=RED, alignment=TA_CENTER, spaceAfter=12)))

    monthly = property_data.get("monthly_rent", 0)
    data = [
        ["Field", "Value"],
        ["Landlord Name", owner_name],
        ["Property Address", f"{property_data.get('address', '')} {property_data.get('city', '')}, {property_data.get('state', '')} {property_data.get('zip_code', '')}"],
        ["Tenant Name", property_data.get("tenant_name", "")],
        ["Tenant SSN", property_data.get("tenant_ssn", "")],
        ["Monthly Rent", _fmt(monthly)],
        ["Total Annual Rent", _fmt(monthly * 12)],
        ["Tax Year", tax_year],
    ]
    t = Table(data, colWidths=[2.5 * inch, 3.5 * inch])
    t.setStyle(_table_style())
    elements.append(t)

    no_crp = ["TX", "FL", "WA", "NV", "WY", "SD", "AK", "NH", "TN"]
    if property_data.get("state", "") in no_crp:
        elements.append(Paragraph(
            f'<font color="#c0392b"><b>Note:</b> {property_data["state"]} may not require a CRP. Check with your CPA.</font>',
            ParagraphStyle("Note", fontSize=9, spaceBefore=8)
        ))

    elements.append(Paragraph("Consult a qualified CPA before distributing.", ss["Disclaimer"]))
    doc.build(elements)
    return buf.getvalue()
