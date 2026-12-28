from datetime import date, datetime, time, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership
from app.db.session import get_db
from app.models.consumption import ConsumptionRecord
from app.models.identity import OrganizationMembership
from app.schemas.analytics import ConsumptionTrend, DashboardSummary, ResourceSummary, TrendPoint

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
            func.sum(base.c.consumption_value).label("total_consumption"),
            func.count(base.c.id).label("record_count"),
        ).group_by(base.c.resource_type, base.c.unit).order_by(base.c.resource_type, base.c.unit)
    ).all()
    record_count = db.scalar(select(func.count(base.c.id))) or 0
    facility_count = db.scalar(select(func.count(distinct(base.c.facility_id)))) or 0
    latest = db.scalar(select(func.max(base.c.timestamp)))
    resources = [
        ResourceSummary(
            resource_type=row.resource_type,
            unit=row.unit,
            total_consumption=float(row.total_consumption or 0),
            record_count=int(row.record_count),
        )
        for row in totals
    ]
    return DashboardSummary(
        record_count=int(record_count),
        facility_count=int(facility_count),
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
