from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership, require_roles
from app.db.session import get_db
from app.models.analysis import AnalysisRun
from app.models.identity import OrganizationMembership
from app.schemas.forecasting import ForecastRunRead
from app.services.forecasting import ForecastDataError, run_demand_forecast

router = APIRouter(prefix="/analytics/forecast", tags=["demand forecasting"])


@router.post("/run", response_model=ForecastRunRead)
def create_forecast(
    facility_id: str = Query(min_length=1, max_length=100),
    resource_type: str = Query(pattern="^(electricity|water|fuel)$"),
    horizon_days: int = Query(default=7, ge=1, le=30),
    production_adjusted: bool = Query(default=False),
    include_simulated: bool = Query(default=False),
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
            production_adjusted=production_adjusted,
            include_simulated=include_simulated,
        )
    except ForecastDataError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return ForecastRunRead(**result)


@router.get("/{run_id}", response_model=ForecastRunRead)
def get_forecast(
    run_id: str,
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
) -> ForecastRunRead:
    run = db.scalar(select(AnalysisRun).where(
        AnalysisRun.id == run_id,
        AnalysisRun.organization_id == membership.organization_id,
        AnalysisRun.analysis_type == "demand_forecast",
    ))
    if run is None:
        raise HTTPException(status_code=404, detail="Forecast run not found.")

    parameters = run.parameters
    return ForecastRunRead(
        id=run.id,
        organization_id=run.organization_id,
        resource_type=parameters["resource_type"],
        facility_id=parameters["facility_id"],
        unit=parameters["unit"],
        production_adjusted=parameters.get("production_adjusted", False),
        production_unit=parameters.get("production_unit"),
        data_scope=parameters.get("data_scope", "measured"),
        model_name=run.model_name,
        model_version=run.model_version,
        status="completed",
        training_observations=parameters["training_observations"],
        evaluation_observations=parameters["evaluation_observations"],
        metrics=parameters["metrics"],
        evaluation_method=parameters["evaluation_method"],
        forecast_horizon_days=parameters["forecast_horizon_days"],
        forecast=parameters["forecast"],
        limitations=parameters["limitations"],
        created_at=run.created_at,
    )
