from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.dependencies import require_roles
from app.db.session import get_db
from app.models.identity import OrganizationMembership
from app.schemas.forecasting import ForecastRunRead
from app.services.forecasting import ForecastDataError, run_demand_forecast

router = APIRouter(prefix="/analytics/forecast", tags=["demand forecasting"])


@router.post("/run", response_model=ForecastRunRead)
def create_forecast(
    facility_id: str = Query(min_length=1, max_length=100),
    resource_type: str = Query(pattern="^(electricity|water|fuel)$"),
    horizon_days: int = Query(default=7, ge=1, le=30),
    membership: OrganizationMembership = Depends(require_roles("owner", "admin", "analyst")),
    db: Session = Depends(get_db),
) -> ForecastRunRead:
    try:
        result = run_demand_forecast(
            db,
            organization_id=membership.organization_id,
            facility_id=facility_id,
            resource_type=resource_type,
            horizon_days=horizon_days,
        )
    except ForecastDataError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return ForecastRunRead(**result)
