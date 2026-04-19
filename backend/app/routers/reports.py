import csv
import io
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import User, Property, Deal
from app.utils.auth import get_current_user
from app.services.pdf_gen import generate_deal_report_pdf, generate_schedule_e_pdf, generate_crp_pdf
from app.services.calculations import compute_property_metrics, compute_deal_metrics

router = APIRouter(prefix="/api/reports", tags=["reports"])


def _to_dict(obj):
    return {c.name: getattr(obj, c.name) for c in obj.__table__.columns}


@router.get("/deal/{deal_id}/pdf")
def download_deal_report(deal_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    deal = db.query(Deal).filter(Deal.id == deal_id, Deal.user_id == user.id).first()
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found")
    pdf_bytes = generate_deal_report_pdf(_to_dict(deal))
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="deal_report_{deal.deal_name}.pdf"'},
    )


@router.get("/schedule-e/pdf")
def download_schedule_e(
    owner_name: str = Query(...),
    ssn: str = Query(""),
    tax_year: str = Query("2024"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    props = db.query(Property).filter(Property.user_id == user.id).all()
    if not props:
        raise HTTPException(status_code=404, detail="No properties found")
    pdf_bytes = generate_schedule_e_pdf([_to_dict(p) for p in props], owner_name, ssn, tax_year)
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="schedule_e_{tax_year}.pdf"'},
    )


@router.get("/crp/{property_id}/pdf")
def download_crp(
    property_id: str,
    owner_name: str = Query(...),
    tax_year: str = Query("2024"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prop = db.query(Property).filter(Property.id == property_id, Property.user_id == user.id).first()
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    pdf_bytes = generate_crp_pdf(_to_dict(prop), owner_name, tax_year)
    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="crp_{prop.name}.pdf"'},
    )


@router.get("/property/{property_id}/csv")
def download_property_income_csv(
    property_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prop = db.query(Property).filter(Property.id == property_id, Property.user_id == user.id).first()
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    m = compute_property_metrics(_to_dict(prop))

    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Monthly Income Statement", prop.name])
    w.writerow(["Metric", "Monthly", "Annual"])
    w.writerow(["Gross Rent", m["gross_rent"], m["gross_rent"] * 12])
    w.writerow(["Vacancy", -(m["gross_rent"] - m["effective_rent"]), -(m["gross_rent"] - m["effective_rent"]) * 12])
    w.writerow(["Effective Rent", m["effective_rent"], m["effective_rent"] * 12])
    w.writerow(["Repairs", -prop.repairs, -prop.repairs * 12])
    w.writerow(["Insurance", -prop.insurance, -prop.insurance * 12])
    w.writerow(["Property Tax", -prop.property_tax, -prop.property_tax * 12])
    w.writerow(["Mgmt Fee", -m["mgmt_fee"], -m["mgmt_fee"] * 12])
    w.writerow(["Other", -prop.other_expenses, -prop.other_expenses * 12])
    w.writerow(["Mortgage", -m["monthly_mortgage"], -m["monthly_mortgage"] * 12])
    w.writerow(["Net Cashflow", m["monthly_cashflow"], m["annual_cashflow"]])
    w.writerow([])
    w.writerow(["Return Metrics"])
    w.writerow(["Cash-on-Cash", f"{m['cash_on_cash']:.1f}%"])
    w.writerow(["IRR", f"{m['irr']:.1f}%"])
    w.writerow(["Cap Rate", f"{m['cap_rate']:.1f}%"])

    return StreamingResponse(
        io.BytesIO(buf.getvalue().encode()),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{prop.name}_income_statement.csv"'},
    )


@router.get("/portfolio/csv")
def download_portfolio_csv(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    props = db.query(Property).filter(Property.user_id == user.id).all()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Portfolio Income Statement"])
    w.writerow(["Property", "Gross Rent", "Eff Rent", "Expenses", "Mortgage", "Net CF"])
    for prop in props:
        m = compute_property_metrics(_to_dict(prop))
        w.writerow([prop.name, m["gross_rent"], m["effective_rent"], -m["total_expenses"], -m["monthly_mortgage"], m["monthly_cashflow"]])
    return StreamingResponse(
        io.BytesIO(buf.getvalue().encode()),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="portfolio_income_statement.csv"'},
    )
