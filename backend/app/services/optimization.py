from datetime import datetime, time, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.analysis import AnalysisRun
from app.models.consumption import ConsumptionRecord
from app.schemas.optimization import OptimizationScenarioRequest


class OptimizationDataError(ValueError):
    pass


def create_optimization_scenario(
    db: Session,
    *,
    organization_id: str,
    payload: OptimizationScenarioRequest,
) -> dict:
    if payload.start_date > payload.end_date:
        raise OptimizationDataError("start_date must be on or before end_date.")
    if (payload.end_date - payload.start_date).days > 366:
        raise OptimizationDataError("Scenario period cannot exceed 367 calendar days.")
    if payload.unit_cost is not None and payload.currency_code is None:
        raise OptimizationDataError("Provide a three-letter currency_code when unit_cost is supplied.")
    if payload.unit_cost is None and payload.currency_code is not None:
        raise OptimizationDataError("currency_code requires a unit_cost.")
    if payload.implementation_cost is not None and payload.unit_cost is None:
        raise OptimizationDataError("Provide a unit_cost before estimating investment ROI or payback.")

    start_at = datetime.combine(payload.start_date, time.min, tzinfo=timezone.utc)
    end_at = datetime.combine(payload.end_date + timedelta(days=1), time.min, tzinfo=timezone.utc)
    records = list(db.scalars(
        select(ConsumptionRecord).where(
            ConsumptionRecord.organization_id == organization_id,
            ConsumptionRecord.facility_id == payload.facility_id,
            ConsumptionRecord.resource_type == payload.resource_type,
            ConsumptionRecord.data_source.in_(["uploaded", "user_entered"]),
            ConsumptionRecord.timestamp >= start_at,
            ConsumptionRecord.timestamp < end_at,
        ).order_by(ConsumptionRecord.timestamp)
    ).all())
    if not records:
        raise OptimizationDataError("No measured records exist for the selected facility, resource, and date range.")
    units = {record.unit for record in records}
    if len(units) != 1:
        raise OptimizationDataError("The selected period contains multiple units. Normalize units before comparing consumption.")
    observed_days = len({record.timestamp.date() for record in records})
    if observed_days < 7:
        raise OptimizationDataError(f"At least 7 days with measured records are required; found {observed_days}.")

    baseline = sum(float(record.consumption_value) for record in records)
    if baseline <= 0:
        raise OptimizationDataError("The measured baseline must be greater than zero.")
    estimated_reduction = baseline * (payload.target_reduction_pct / 100)
    remaining = baseline - estimated_reduction
    estimated_cost_saving = (
        estimated_reduction * payload.unit_cost if payload.unit_cost is not None else None
    )
    roi_pct = ((estimated_cost_saving - payload.implementation_cost) / payload.implementation_cost * 100) if estimated_cost_saving is not None and payload.implementation_cost is not None and payload.implementation_cost > 0 else None
    payback_days = (payload.implementation_cost / estimated_cost_saving * observed_days) if estimated_cost_saving is not None and estimated_cost_saving > 0 and payload.implementation_cost is not None else None
    assumptions = [
        "The baseline is the sum of persisted uploaded or user-entered measurements in the selected period.",
        "The reduction percentage is a user-specified scenario assumption, not a model prediction or verified efficiency opportunity.",
        "The scenario assumes the same reporting period and operating context; changes in production, shifts, weather, tariffs, and shutdowns are not modeled.",
        "Estimated cost savings use the user-entered unit cost and do not include taxes, demand charges, or tariff tiers.",
        "ROI and payback are simple estimates using the entered implementation cost and assuming the scenario saving repeats at the same rate; they are not discounted cash-flow or guaranteed investment returns.",
        "This scenario does not issue control commands or guarantee achievable savings.",
    ]

    parameters = {
        "facility_id": payload.facility_id,
        "resource_type": payload.resource_type,
        "start_date": payload.start_date.isoformat(),
        "end_date": payload.end_date.isoformat(),
        "unit": next(iter(units)),
        "baseline_consumption": baseline,
        "target_reduction_pct": payload.target_reduction_pct,
        "estimated_consumption_reduction": estimated_reduction,
        "estimated_remaining_consumption": remaining,
        "unit_cost": payload.unit_cost,
        "currency_code": payload.currency_code,
        "estimated_cost_saving": estimated_cost_saving,
        "implementation_cost": payload.implementation_cost,
        "estimated_simple_roi_pct": roi_pct,
        "estimated_payback_days": payback_days,
        "observed_days": observed_days,
        "record_count": len(records),
        "status": "scenario_only",
        "assumptions": assumptions,
        "data_sources": ["uploaded", "user_entered"],
    }
    run = AnalysisRun(
        organization_id=organization_id,
        analysis_type="optimization_scenario",
        model_name="UserAssumptionScenario",
        model_version="1.0",
        status="scenario_only",
        parameters=parameters,
        total_records=len(records),
        groups_evaluated=1,
        anomalies_found=0,
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return {"id": run.id, "organization_id": organization_id, **parameters, "created_at": run.created_at}
