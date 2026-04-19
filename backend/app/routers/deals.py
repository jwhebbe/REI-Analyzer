from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import User, Deal
from app.schemas import DealCreate, DealUpdate, DealResponse, DealMetrics
from app.utils.auth import get_current_user
from app.services.calculations import compute_deal_metrics

router = APIRouter(prefix="/api/deals", tags=["deals"])


def _deal_to_dict(d: Deal) -> dict:
    return {c.name: getattr(d, c.name) for c in Deal.__table__.columns}


@router.get("/", response_model=list[DealResponse])
def list_deals(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    deals = db.query(Deal).filter(Deal.user_id == user.id).order_by(Deal.created_at.desc()).all()
    return [DealResponse.model_validate(d) for d in deals]


@router.post("/", response_model=DealResponse, status_code=status.HTTP_201_CREATED)
def create_deal(data: DealCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    deal = Deal(user_id=user.id, **data.model_dump())
    db.add(deal)
    db.commit()
    db.refresh(deal)
    return DealResponse.model_validate(deal)


@router.get("/{deal_id}", response_model=DealResponse)
def get_deal(deal_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    deal = db.query(Deal).filter(Deal.id == deal_id, Deal.user_id == user.id).first()
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found")
    return DealResponse.model_validate(deal)


@router.get("/{deal_id}/metrics", response_model=DealMetrics)
def get_deal_metrics(deal_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    deal = db.query(Deal).filter(Deal.id == deal_id, Deal.user_id == user.id).first()
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found")
    return compute_deal_metrics(_deal_to_dict(deal))


@router.put("/{deal_id}", response_model=DealResponse)
def update_deal(deal_id: str, data: DealUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    deal = db.query(Deal).filter(Deal.id == deal_id, Deal.user_id == user.id).first()
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found")
    for key, value in data.model_dump().items():
        setattr(deal, key, value)
    db.commit()
    db.refresh(deal)
    return DealResponse.model_validate(deal)


@router.delete("/{deal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_deal(deal_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    deal = db.query(Deal).filter(Deal.id == deal_id, Deal.user_id == user.id).first()
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found")
    db.delete(deal)
    db.commit()
