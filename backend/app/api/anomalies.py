from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership, require_roles
from app.db.session import get_db
from app.models.analysis import AnalysisRun
from app.models.consumption import ConsumptionRecord
from app.models.identity import OrganizationMembership
from app.schemas.anomalies import AnomalyRunRead
from app.services.anomaly_detection import run_isolation_forest

router = APIRouter(prefix="/analytics/anomalies", tags=["anomaly detection"])
MAX_ANALYSIS_RECORDS = 50_000


@router.post("/run", response_model=AnomalyRunRead)
def create_anomaly_analysis(
    resource_type: str | None = Query(default=None, pattern="^(electricity|water|fuel)$"),
    facility_id: str | None = Query(default=None, max_length=100),
    contamination: float = Query(default=0.03, ge=0.005, le=0.15),
    membership: OrganizationMembership = Depends(require_roles("owner", "admin", "analyst")),
    db: Session = Depends(get_db),
) -> AnomalyRunRead:
    filters = [
        ConsumptionRecord.organization_id == membership.organization_id,
        ConsumptionRecord.data_source.in_(["uploaded", "user_entered"]),
    ]
    if resource_type:
        filters.append(ConsumptionRecord.resource_type == resource_type)
    if facility_id:
        filters.append(ConsumptionRecord.facility_id == facility_id)
    count = db.scalar(select(func.count(ConsumptionRecord.id)).where(*filters)) or 0
    if count > MAX_ANALYSIS_RECORDS:
        raise HTTPException(status_code=413, detail=f"Analysis is limited to {MAX_ANALYSIS_RECORDS:,} records per run. Filter by facility or resource.")
    run = run_isolation_forest(
        db,
        organization_id=membership.organization_id,
        resource_type=resource_type,
        facility_id=facility_id,
        contamination=contamination,
    )
    return AnomalyRunRead.model_validate(run)


@router.get("/{run_id}", response_model=AnomalyRunRead)
def get_anomaly_analysis(
    run_id: str,
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
) -> AnomalyRunRead:
    run = db.scalar(select(AnalysisRun).where(
        AnalysisRun.id == run_id,
        AnalysisRun.organization_id == membership.organization_id,
    ))
    if run is None:
        raise HTTPException(status_code=404, detail="Anomaly analysis run not found.")
    return AnomalyRunRead.model_validate(run)
