from datetime import date, datetime, time, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import case, distinct, func, select
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership
from app.db.session import get_db
from app.models.consumption import ConsumptionRecord
from app.models.identity import OrganizationMembership
from app.schemas.analytics import (
    ConsumptionTrend,
    DashboardSummary,
    ResourceIntensityItem,
    ResourceIntensityReport,
    ResourceSummary,
    TrendPoint,
)

router = APIRouter(prefix="/analytics", tags=["resource analytics"])


@router.get("/summary", response_model=DashboardSummary)
def get_dashboard_summary(
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
) -> DashboardSummary:
    base = select(ConsumptionRecord).where(
        ConsumptionRecord.organization_id == membership.organization_id,
        ConsumptionRecord.data_source.in_(["uploaded", "user_entered", "simulated"]),
    ).subquery()
    totals = db.execute(
        select(
            base.c.resource_type,
            base.c.unit,
            case((base.c.data_source == "simulated", "simulated"), else_="measured").label("data_scope"),
            func.sum(base.c.consumption_value).label("total_consumption"),
            func.count(base.c.id).label("record_count"),
        ).group_by(base.c.resource_type, base.c.unit, "data_scope").order_by(base.c.resource_type, base.c.unit, "data_scope")
    ).all()
    record_count = db.scalar(select(func.count(base.c.id))) or 0
    measured_record_count = db.scalar(select(func.count(base.c.id)).where(base.c.data_source.in_(["uploaded", "user_entered"]))) or 0
    simulated_record_count = db.scalar(select(func.count(base.c.id)).where(base.c.data_source == "simulated")) or 0
    facility_count = db.scalar(select(func.count(distinct(base.c.facility_id)))) or 0
    measured_facility_count = db.scalar(select(func.count(distinct(base.c.facility_id))).where(base.c.data_source.in_(["uploaded", "user_entered"]))) or 0
    simulated_facility_count = db.scalar(select(func.count(distinct(base.c.facility_id))).where(base.c.data_source == "simulated")) or 0
    latest = db.scalar(select(func.max(base.c.timestamp)).where(base.c.data_source.in_(["uploaded", "user_entered"])))
    resources = [
        ResourceSummary(
            resource_type=row.resource_type,
            unit=row.unit,
            total_consumption=float(row.total_consumption or 0),
            record_count=int(row.record_count),
            data_scope=row.data_scope,
        )
        for row in totals
    ]
    return DashboardSummary(
        record_count=int(record_count),
        measured_record_count=int(measured_record_count),
        simulated_record_count=int(simulated_record_count),
        facility_count=int(facility_count),
        measured_facility_count=int(measured_facility_count),
        simulated_facility_count=int(simulated_facility_count),
        latest_record_at=latest,
        resources=resources,
        data_status="ready" if record_count else "empty",
    )


@router.get("/trend", response_model=ConsumptionTrend)
def get_consumption_trend(
    resource_type: str = Query(pattern="^(electricity|water|fuel)$"),
    start_date: date | None = None,
    end_date: date | None = None,
    facility_id: str | None = Query(default=None, max_length=100),
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
) -> ConsumptionTrend:
    today = datetime.now(timezone.utc).date()
    end = end_date or today
    start = start_date or (end - timedelta(days=29))
    if start > end:
        raise HTTPException(status_code=422, detail="start_date must be on or before end_date.")
    if (end - start).days > 366:
        raise HTTPException(status_code=422, detail="Trend range cannot exceed 367 calendar days.")

    filters = [
        ConsumptionRecord.organization_id == membership.organization_id,
        ConsumptionRecord.resource_type == resource_type,
        ConsumptionRecord.data_source.in_(["uploaded", "user_entered", "simulated"]),
        ConsumptionRecord.timestamp >= datetime.combine(start, time.min, tzinfo=timezone.utc),
        ConsumptionRecord.timestamp < datetime.combine(end + timedelta(days=1), time.min, tzinfo=timezone.utc),
    ]
    if facility_id:
        filters.append(ConsumptionRecord.facility_id == facility_id)

    units = db.execute(
        select(ConsumptionRecord.unit, func.count(ConsumptionRecord.id))
        .where(*filters).group_by(ConsumptionRecord.unit)
    ).all()
    if len(units) > 1:
        raise HTTPException(status_code=409, detail="This selection contains multiple units. Normalize units before plotting a combined trend.")
    unit = units[0][0] if units else ""
    rows = db.execute(
        select(
            func.date(ConsumptionRecord.timestamp).label("day"),
            func.sum(ConsumptionRecord.consumption_value).label("total"),
            func.count(ConsumptionRecord.id).label("count"),
        ).where(*filters).group_by(func.date(ConsumptionRecord.timestamp)).order_by(func.date(ConsumptionRecord.timestamp))
    ).all()
    points = [
        TrendPoint(day=date.fromisoformat(str(row.day)), total_consumption=float(row.total or 0), record_count=int(row.count))
        for row in rows
    ]
    return ConsumptionTrend(resource_type=resource_type, unit=unit, start_date=start, end_date=end, points=points)


@router.get("/resource-intensity", response_model=ResourceIntensityReport)
def get_resource_intensity(
    start_date: date | None = None,
    end_date: date | None = None,
    resource_type: str | None = Query(default=None, pattern="^(electricity|water|fuel)$"),
    facility_id: str | None = Query(default=None, max_length=100),
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
) -> ResourceIntensityReport:
    """Compare resource use against recorded production, using measured records only."""
    today = datetime.now(timezone.utc).date()
    end = end_date or today
    start = start_date or (end - timedelta(days=29))
    if start > end:
        raise HTTPException(status_code=422, detail="start_date must be on or before end_date.")
    if (end - start).days > 366:
        raise HTTPException(status_code=422, detail="Intensity range cannot exceed 367 calendar days.")

    filters = [
        ConsumptionRecord.organization_id == membership.organization_id,
        ConsumptionRecord.data_source.in_(["uploaded", "user_entered"]),
        ConsumptionRecord.timestamp >= datetime.combine(start, time.min, tzinfo=timezone.utc),
        ConsumptionRecord.timestamp < datetime.combine(end + timedelta(days=1), time.min, tzinfo=timezone.utc),
    ]
    if resource_type:
        filters.append(ConsumptionRecord.resource_type == resource_type)
    if facility_id:
        filters.append(ConsumptionRecord.facility_id == facility_id)

    total_records = int(db.scalar(select(func.count(ConsumptionRecord.id)).where(*filters)) or 0)
    production_filters = [*filters, ConsumptionRecord.production_volume.is_not(None), ConsumptionRecord.production_volume > 0]
    production_unit = func.coalesce(ConsumptionRecord.production_unit, "unspecified")
    department = func.coalesce(ConsumptionRecord.department, "Unassigned")
    rows = db.execute(
        select(
            ConsumptionRecord.facility_id,
            department.label("department"),
            ConsumptionRecord.resource_type,
            ConsumptionRecord.unit,
            production_unit.label("production_unit"),
            func.sum(ConsumptionRecord.consumption_value).label("consumption"),
            func.sum(ConsumptionRecord.production_volume).label("production"),
            func.count(ConsumptionRecord.id).label("record_count"),
        )
        .where(*production_filters)
        .group_by(
            ConsumptionRecord.facility_id,
            department,
            ConsumptionRecord.resource_type,
            ConsumptionRecord.unit,
            production_unit,
        )
        .order_by(ConsumptionRecord.facility_id, department, ConsumptionRecord.resource_type)
    ).all()

    items = []
    for row in rows:
        production = float(row.production or 0)
        consumption = float(row.consumption or 0)
        if production <= 0:
            continue
        items.append(ResourceIntensityItem(
            facility_id=row.facility_id,
            department=None if row.department == "Unassigned" else row.department,
            resource_type=row.resource_type,
            consumption_unit=row.unit,
            production_unit=row.production_unit,
            total_consumption=consumption,
            total_production=production,
            consumption_per_production_unit=consumption / production,
            record_count=int(row.record_count),
            production_record_count=int(row.record_count),
        ))

    return ResourceIntensityReport(
        start_date=start,
        end_date=end,
        excluded_records_without_production=max(0, total_records - sum(item.record_count for item in items)),
        items=items,
    )
