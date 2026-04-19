from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.database import get_db
from app.models import User, Property
from app.schemas import PropertyCreate, PropertyUpdate, PropertyResponse, PropertyMetrics, PortfolioMetrics
from app.utils.auth import get_current_user
from app.services.calculations import compute_property_metrics, compute_portfolio_metrics

router = APIRouter(prefix="/api/properties", tags=["properties"])


def _prop_to_dict(p: Property) -> dict:
    return {c.name: getattr(p, c.name) for c in Property.__table__.columns}


@router.get("/", response_model=list[PropertyResponse])
def list_properties(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    props = db.query(Property).filter(Property.user_id == user.id).order_by(Property.created_at).all()
    return [PropertyResponse.model_validate(p) for p in props]


@router.post("/", response_model=PropertyResponse, status_code=status.HTTP_201_CREATED)
def create_property(data: PropertyCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prop = Property(user_id=user.id, **data.model_dump())
    db.add(prop)
    db.commit()
    db.refresh(prop)
    return PropertyResponse.model_validate(prop)


@router.get("/portfolio", response_model=PortfolioMetrics)
def get_portfolio_metrics(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    props = db.query(Property).filter(Property.user_id == user.id).all()
    dicts = [_prop_to_dict(p) for p in props]
    return compute_portfolio_metrics(dicts)


@router.get("/{property_id}", response_model=PropertyResponse)
def get_property(property_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prop = db.query(Property).filter(Property.id == property_id, Property.user_id == user.id).first()
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    return PropertyResponse.model_validate(prop)


@router.get("/{property_id}/metrics", response_model=PropertyMetrics)
def get_property_metrics(property_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prop = db.query(Property).filter(Property.id == property_id, Property.user_id == user.id).first()
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    return compute_property_metrics(_prop_to_dict(prop))


@router.put("/{property_id}", response_model=PropertyResponse)
def update_property(property_id: str, data: PropertyUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prop = db.query(Property).filter(Property.id == property_id, Property.user_id == user.id).first()
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    for key, value in data.model_dump().items():
        setattr(prop, key, value)
    db.commit()
    db.refresh(prop)
    return PropertyResponse.model_validate(prop)


@router.delete("/{property_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_property(property_id: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prop = db.query(Property).filter(Property.id == property_id, Property.user_id == user.id).first()
    if not prop:
        raise HTTPException(status_code=404, detail="Property not found")
    db.delete(prop)
    db.commit()
