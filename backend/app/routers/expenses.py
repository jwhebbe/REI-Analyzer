import io
import uuid
import base64
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Query, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session
from sqlalchemy import func, extract
from app.database import get_db
from app.models import User, Property, Expense
from app.utils.auth import get_current_user
from app.config import get_settings

router = APIRouter(prefix="/api/expenses", tags=["expenses"])

EXPENSE_CATEGORIES = [
    "repairs", "insurance", "property_tax", "utilities",
    "hoa", "management", "capex", "landscaping",
    "legal", "accounting", "other"
]


# ─── Pydantic-like dicts (keeping it simple) ──────────────
def expense_to_dict(e: Expense) -> dict:
    return {
        "id": e.id,
        "property_id": e.property_id,
        "amount": e.amount,
        "category": e.category,
        "description": e.description,
        "vendor": e.vendor,
        "date": e.date.isoformat() if e.date else None,
        "receipt_filename": e.receipt_filename,
        "receipt_blob_url": e.receipt_blob_url,
        "ai_extracted": e.ai_extracted,
        "ai_confidence": e.ai_confidence,
        "created_at": e.created_at.isoformat() if e.created_at else None,
    }


# ─── List expenses for a property ─────────────────────────
@router.get("/property/{property_id}")
def list_expenses(
    property_id: str,
    category: str = Query(None),
    year: int = Query(None),
    month: int = Query(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Verify property ownership
    prop = db.query(Property).filter(
        Property.id == property_id, Property.user_id == user.id
    ).first()
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")

    q = db.query(Expense).filter(Expense.property_id == property_id)
    if category:
        q = q.filter(Expense.category == category)
    if year:
        q = q.filter(extract("year", Expense.date) == year)
    if month:
        q = q.filter(extract("month", Expense.date) == month)

    expenses = q.order_by(Expense.date.desc()).all()
    return [expense_to_dict(e) for e in expenses]


# ─── Get category summary (monthly totals) ────────────────
@router.get("/property/{property_id}/summary")
def expense_summary(
    property_id: str,
    year: int = Query(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prop = db.query(Property).filter(
        Property.id == property_id, Property.user_id == user.id
    ).first()
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")

    q = db.query(
        Expense.category,
        func.sum(Expense.amount).label("total"),
        func.count(Expense.id).label("count"),
    ).filter(Expense.property_id == property_id)

    if year:
        q = q.filter(extract("year", Expense.date) == year)

    rows = q.group_by(Expense.category).all()

    total = sum(r.total for r in rows)
    by_category = {r.category: {"total": round(r.total, 2), "count": r.count} for r in rows}

    # Monthly average
    month_q = db.query(
        extract("year", Expense.date).label("yr"),
        extract("month", Expense.date).label("mo"),
        func.sum(Expense.amount).label("total"),
    ).filter(Expense.property_id == property_id)
    if year:
        month_q = month_q.filter(extract("year", Expense.date) == year)
    months = month_q.group_by("yr", "mo").all()
    monthly_avg = round(total / max(len(months), 1), 2)

    return {
        "total": round(total, 2),
        "monthly_average": monthly_avg,
        "by_category": by_category,
        "categories": EXPENSE_CATEGORIES,
        "months_tracked": len(months),
    }


# ─── Add expense manually ─────────────────────────────────
@router.post("/property/{property_id}")
def add_expense(
    property_id: str,
    amount: float = Form(...),
    category: str = Form(...),
    description: str = Form(""),
    vendor: str = Form(""),
    date: str = Form(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prop = db.query(Property).filter(
        Property.id == property_id, Property.user_id == user.id
    ).first()
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")

    if category not in EXPENSE_CATEGORIES:
        raise HTTPException(status_code=400, detail=f"Invalid category. Must be one of: {EXPENSE_CATEGORIES}")

    exp_date = datetime.fromisoformat(date) if date else datetime.now(timezone.utc)

    expense = Expense(
        property_id=property_id,
        user_id=user.id,
        amount=amount,
        category=category,
        description=description,
        vendor=vendor,
        date=exp_date,
    )
    db.add(expense)
    db.commit()
    db.refresh(expense)
    return expense_to_dict(expense)


# ─── Upload receipt with optional AI extraction ───────────
@router.post("/property/{property_id}/receipt")
async def upload_receipt(
    property_id: str,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prop = db.query(Property).filter(
        Property.id == property_id, Property.user_id == user.id
    ).first()
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")

    # Read file
    contents = await file.read()
    if len(contents) > 10 * 1024 * 1024:  # 10MB limit
        raise HTTPException(status_code=400, detail="File too large (max 10MB)")

    # Try to store in Azure Blob (or local for dev)
    settings = get_settings()
    blob_url = ""
    filename = f"{uuid.uuid4()}_{file.filename}"

    if settings.azure_storage_connection_string:
        try:
            from azure.storage.blob import BlobServiceClient
            blob_service = BlobServiceClient.from_connection_string(
                settings.azure_storage_connection_string
            )
            container = blob_service.get_container_client("receipts")
            try:
                container.create_container()
            except Exception:
                pass
            blob_client = container.get_blob_client(filename)
            blob_client.upload_blob(contents, overwrite=True)
            blob_url = blob_client.url
        except Exception as e:
            print(f"Blob upload failed: {e}")

    # Try AI extraction using Claude API
    extracted = {"amount": None, "category": "other", "description": "", "vendor": "", "date": None, "confidence": 0}

    try:
        import httpx
        img_b64 = base64.b64encode(contents).decode("utf-8")
        media_type = file.content_type or "image/jpeg"

        # Call Claude API for receipt extraction
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "Content-Type": "application/json",
                    "x-api-key": settings.anthropic_api_key if hasattr(settings, 'anthropic_api_key') else "",
                    "anthropic-version": "2023-06-01",
                },
                json={
                    "model": "claude-sonnet-4-20250514",
                    "max_tokens": 500,
                    "messages": [{
                        "role": "user",
                        "content": [
                            {"type": "image", "source": {"type": "base64", "media_type": media_type, "data": img_b64}},
                            {"type": "text", "text": (
                                "Extract expense data from this receipt. Return ONLY valid JSON with these fields:\n"
                                '{"amount": number, "category": "one of: repairs|insurance|property_tax|utilities|hoa|management|capex|landscaping|legal|accounting|other", '
                                '"description": "brief description", "vendor": "vendor name", "date": "YYYY-MM-DD"}\n'
                                "If you can't determine a field, use null. Return only the JSON object, nothing else."
                            )},
                        ],
                    }],
                },
            )
            if resp.status_code == 200:
                data = resp.json()
                text = data["content"][0]["text"].strip()
                # Parse JSON from response
                import json
                parsed = json.loads(text)
                if parsed.get("amount"):
                    extracted["amount"] = float(parsed["amount"])
                if parsed.get("category") in EXPENSE_CATEGORIES:
                    extracted["category"] = parsed["category"]
                extracted["description"] = parsed.get("description", "")
                extracted["vendor"] = parsed.get("vendor", "")
                if parsed.get("date"):
                    extracted["date"] = parsed["date"]
                extracted["confidence"] = 0.85
    except Exception as e:
        print(f"AI extraction failed (non-critical): {e}")

    # Create expense record (with extracted data if available, otherwise needs manual entry)
    exp_date = datetime.now(timezone.utc)
    if extracted["date"]:
        try:
            exp_date = datetime.fromisoformat(extracted["date"])
        except Exception:
            pass

    expense = Expense(
        property_id=property_id,
        user_id=user.id,
        amount=extracted["amount"] or 0,
        category=extracted["category"],
        description=extracted["description"],
        vendor=extracted["vendor"],
        date=exp_date,
        receipt_filename=file.filename,
        receipt_blob_url=blob_url,
        ai_extracted=extracted["confidence"] > 0,
        ai_confidence=extracted["confidence"],
    )
    db.add(expense)
    db.commit()
    db.refresh(expense)

    return {
        "expense": expense_to_dict(expense),
        "ai_extracted": extracted["confidence"] > 0,
        "needs_review": extracted["amount"] is None or extracted["confidence"] < 0.7,
    }


# ─── Update expense ───────────────────────────────────────
@router.put("/{expense_id}")
def update_expense(
    expense_id: str,
    data: dict,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    expense = db.query(Expense).filter(
        Expense.id == expense_id, Expense.user_id == user.id
    ).first()
    if not expense:
        raise HTTPException(status_code=404, detail="Expense not found")

    for field in ["amount", "category", "description", "vendor"]:
        if field in data:
            setattr(expense, field, data[field])
    if "date" in data:
        try:
            expense.date = datetime.fromisoformat(data["date"])
        except Exception:
            pass

    db.commit()
    db.refresh(expense)
    return expense_to_dict(expense)


# ─── Delete expense ───────────────────────────────────────
@router.delete("/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_expense(
    expense_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    expense = db.query(Expense).filter(
        Expense.id == expense_id, Expense.user_id == user.id
    ).first()
    if not expense:
        raise HTTPException(status_code=404, detail="Expense not found")
    db.delete(expense)
    db.commit()
