from datetime import date, datetime, time, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership, require_roles
from app.db.session import get_db
from app.models.analysis import AnalysisRun
from app.models.consumption import ConsumptionRecord
from app.models.identity import OrganizationMembership

router = APIRouter(prefix="/intelligence/budgets", tags=["budget control"])


class BudgetPlanRequest(BaseModel):
    facility_id: str = Field(min_length=1, max_length=100)
    resource_type: Literal["electricity", "water", "fuel"]
    period_start: date
    consumption_budget: float = Field(gt=0, le=1_000_000_000_000)
    consumption_unit: str = Field(min_length=1, max_length=30)
    unit_cost: float | None = Field(default=None, ge=0, le=1_000_000_000)
    currency_code: str | None = Field(default=None, min_length=3, max_length=3)

    @field_validator("period_start")
    @classmethod
    def first_day_of_month(cls, value: date) -> date:
        if value.day != 1:
            raise ValueError("period_start must be the first day of a calendar month.")
        return value

    @field_validator("currency_code")
    @classmethod
    def normalize_currency(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.upper()
        if not normalized.isalpha():
            raise ValueError("currency_code must contain three letters, such as INR or USD.")
        return normalized


def _month_end_exclusive(period_start: date) -> date:
    if period_start.month == 12:
        return date(period_start.year + 1, 1, 1)
    return date(period_start.year, period_start.month + 1, 1)


@router.post("", status_code=201)
def create_budget_plan(
    payload: BudgetPlanRequest,
    membership: OrganizationMembership = Depends(require_roles("owner", "admin", "analyst")),
    db: Session = Depends(get_db),
) -> dict:
    if (payload.unit_cost is None) != (payload.currency_code is None):
        raise HTTPException(status_code=422, detail="Provide both unit_cost and currency_code, or leave both empty.")
    parameters = {
        "facility_id": payload.facility_id.strip(),
        "resource_type": payload.resource_type,
        "period_start": payload.period_start.isoformat(),
        "period_end": (_month_end_exclusive(payload.period_start).toordinal() - 1),
        "consumption_budget": payload.consumption_budget,
        "consumption_unit": payload.consumption_unit.strip(),
        "unit_cost": payload.unit_cost,
        "currency_code": payload.currency_code,
        "status": "budget_plan",
    }
    parameters["period_end"] = date.fromordinal(parameters["period_end"]).isoformat()
    run = AnalysisRun(
        organization_id=membership.organization_id,
        analysis_type="resource_budget",
        model_name="UserDefinedMonthlyBudget",
        model_version="1.0",
        status="budget_plan",
        parameters=parameters,
        total_records=0,
        groups_evaluated=1,
        anomalies_found=0,
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return {"id": run.id, "created_at": run.created_at.isoformat(), **parameters}


@router.get("")
def list_budget_plans(
    start_date: date | None = None,
    end_date: date | None = None,
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
) -> dict:
    if start_date and end_date and start_date > end_date:
        raise HTTPException(status_code=422, detail="start_date must be on or before end_date.")
    if start_date and end_date and (end_date - start_date).days > 366:
        raise HTTPException(status_code=422, detail="Budget view cannot exceed 367 calendar days.")

    runs = db.scalars(
        select(AnalysisRun)
        .where(
            AnalysisRun.organization_id == membership.organization_id,
            AnalysisRun.analysis_type == "resource_budget",
        )
        .order_by(AnalysisRun.created_at.desc())
        .limit(2000)
    ).all()

    latest: dict[tuple[str, str, str], AnalysisRun] = {}
    for run in runs:
        p = run.parameters
        key = (p.get("facility_id", ""), p.get("resource_type", ""), p.get("period_start", ""))
        if key not in latest:
            latest[key] = run

    items = []
    for run in latest.values():
        p = run.parameters
        period = date.fromisoformat(p["period_start"])
        if start_date and period < date(start_date.year, start_date.month, 1):
            continue
        if end_date and period > date(end_date.year, end_date.month, 1):
            continue
        month_end = _month_end_exclusive(period)
        actual_rows = db.execute(
            select(
                ConsumptionRecord.unit,
                func.sum(ConsumptionRecord.consumption_value).label("actual"),
                func.count(ConsumptionRecord.id).label("record_count"),
            ).where(
                ConsumptionRecord.organization_id == membership.organization_id,
                ConsumptionRecord.facility_id == p["facility_id"],
                ConsumptionRecord.resource_type == p["resource_type"],
                ConsumptionRecord.data_source.in_(["uploaded", "user_entered"]),
                ConsumptionRecord.timestamp >= datetime.combine(period, time.min, tzinfo=timezone.utc),
                ConsumptionRecord.timestamp < datetime.combine(month_end, time.min, tzinfo=timezone.utc),
            ).group_by(ConsumptionRecord.unit)
        ).all()
        units = {row.unit for row in actual_rows}
        unit_matches = units in (set(), {p["consumption_unit"]})
        actual = float(actual_rows[0].actual or 0) if len(actual_rows) == 1 and unit_matches else None
        record_count = int(actual_rows[0].record_count) if len(actual_rows) == 1 and unit_matches else sum(int(row.record_count) for row in actual_rows)
        actual_cost = actual * p["unit_cost"] if actual is not None and p.get("unit_cost") is not None else None
        budget_cost = p["consumption_budget"] * p["unit_cost"] if p.get("unit_cost") is not None else None
        items.append({
            "id": run.id,
            "created_at": run.created_at.isoformat(),
            **p,
            "actual_consumption": actual,
            "variance_consumption": p["consumption_budget"] - actual if actual is not None else None,
            "consumption_utilization_pct": actual / p["consumption_budget"] * 100 if actual is not None else None,
            "actual_cost": actual_cost,
            "budget_cost": budget_cost,
            "variance_cost": budget_cost - actual_cost if budget_cost is not None and actual_cost is not None else None,
            "record_count": record_count,
            "actual_status": "no_measured_data" if not actual_rows else "unit_mismatch" if not unit_matches else "measured",
            "limitations": [
                "Actuals include uploaded and user-entered records only; simulated records are excluded.",
                "Budget variance is descriptive and does not explain the cause of over- or under-consumption.",
                "Cost values are estimates using the unit cost entered with the budget; tariff tiers, taxes and demand charges are not modeled.",
                "A partial current month is compared with the full-month budget unless the user interprets the elapsed period separately.",
            ],
        })
    items.sort(key=lambda item: (item["period_start"], item["facility_id"], item["resource_type"]), reverse=True)
    return {"items": items}
