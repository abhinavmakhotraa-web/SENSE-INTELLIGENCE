from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership, require_roles
from app.db.session import get_db
from app.models.analysis import AnalysisRun
from app.models.identity import OrganizationMembership
from app.schemas.optimization import OptimizationScenarioRead, OptimizationScenarioRequest
from app.services.optimization import OptimizationDataError, create_optimization_scenario

router = APIRouter(prefix="/analytics/optimization", tags=["optimization scenarios"])


@router.post("/scenario", response_model=OptimizationScenarioRead)
def create_scenario(
    payload: OptimizationScenarioRequest,
    membership: OrganizationMembership = Depends(require_roles("owner", "admin", "analyst")),
    db: Session = Depends(get_db),
) -> OptimizationScenarioRead:
    try:
        result = create_optimization_scenario(
            db, organization_id=membership.organization_id, payload=payload
        )
    except OptimizationDataError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return OptimizationScenarioRead(**result)


@router.get("/scenario/{run_id}", response_model=OptimizationScenarioRead)
def get_scenario(
    run_id: str,
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
) -> OptimizationScenarioRead:
    run = db.scalar(select(AnalysisRun).where(
        AnalysisRun.id == run_id,
        AnalysisRun.organization_id == membership.organization_id,
        AnalysisRun.analysis_type == "optimization_scenario",
    ))
    if run is None:
        raise HTTPException(status_code=404, detail="Optimization scenario not found.")
    return OptimizationScenarioRead(
        id=run.id,
        organization_id=run.organization_id,
        **run.parameters,
        created_at=run.created_at,
    )
