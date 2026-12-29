from datetime import date, datetime, time, timedelta, timezone
from statistics import median
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership, require_roles
from app.db.session import get_db
from app.models.analysis import AnalysisRun, AnomalyFinding
from app.models.consumption import ConsumptionRecord, ImportBatch
from app.models.identity import OrganizationMembership, User

router = APIRouter(prefix="/intelligence", tags=["industrial decision intelligence"])


class InvestigationUpdate(BaseModel):
    finding_id: str = Field(min_length=36, max_length=36)
    status: Literal["open", "in_progress", "resolved"]
    assignee_user_id: str | None = Field(default=None, min_length=36, max_length=36)
    note: str = Field(default="", max_length=2000)


class SavingsVerificationRequest(BaseModel):
    scenario_id: str = Field(min_length=36, max_length=36)
    start_date: date
    end_date: date



class CarbonEstimateRequest(BaseModel):
    resource_type: Literal["electricity", "water", "fuel"]
    start_date: date
    end_date: date
    emission_factor_kg_co2e_per_unit: float = Field(gt=0, le=100000)
    emission_factor_source: str = Field(min_length=3, max_length=300)


class AdvisorQuestion(BaseModel):
    question: str = Field(min_length=3, max_length=1000)


def _date_window(start_date: date | None, end_date: date | None) -> tuple[datetime, datetime, date, date]:
    end = end_date or datetime.now(timezone.utc).date()
    start = start_date or end - timedelta(days=29)
    if start > end:
        raise HTTPException(status_code=422, detail="start_date must be on or before end_date.")
    if (end - start).days > 366:
        raise HTTPException(status_code=422, detail="Date range cannot exceed 367 calendar days.")
    return (
        datetime.combine(start, time.min, tzinfo=timezone.utc),
        datetime.combine(end + timedelta(days=1), time.min, tzinfo=timezone.utc),
        start,
        end,
    )


@router.get("/data-quality")
def data_quality(
    start_date: date | None = None,
    end_date: date | None = None,
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
) -> dict:
    start_at, end_at, start, end = _date_window(start_date, end_date)
    base = [
        ConsumptionRecord.organization_id == membership.organization_id,
        ConsumptionRecord.timestamp >= start_at,
        ConsumptionRecord.timestamp < end_at,
    ]
    total = int(db.scalar(select(func.count(ConsumptionRecord.id)).where(*base)) or 0)
    measured = int(db.scalar(select(func.count(ConsumptionRecord.id)).where(*base, ConsumptionRecord.data_source.in_([ "uploaded", "user_entered" ]))) or 0)
    simulated = total - measured
    missing_production = int(db.scalar(select(func.count(ConsumptionRecord.id)).where(*base, ConsumptionRecord.production_volume.is_(None))) or 0)
    missing_department = int(db.scalar(select(func.count(ConsumptionRecord.id)).where(*base, ConsumptionRecord.department.is_(None))) or 0)
    missing_production_unit = int(db.scalar(select(func.count(ConsumptionRecord.id)).where(*base, ConsumptionRecord.production_volume.is_not(None), ConsumptionRecord.production_unit.is_(None))) or 0)
    mixed_groups = db.execute(
        select(ConsumptionRecord.facility_id, ConsumptionRecord.resource_type, func.count(func.distinct(ConsumptionRecord.unit)).label("unit_count"))
        .where(*base).group_by(ConsumptionRecord.facility_id, ConsumptionRecord.resource_type)
        .having(func.count(func.distinct(ConsumptionRecord.unit)) > 1)
    ).all()
    imports = db.execute(
        select(ImportBatch.status, func.count(ImportBatch.id))
        .where(ImportBatch.organization_id == membership.organization_id,
               ImportBatch.created_at >= start_at, ImportBatch.created_at < end_at)
        .group_by(ImportBatch.status)
    ).all()
    import_statuses = {status: int(count) for status, count in imports}
    checks = [
        {"key": "production_coverage", "label": "Production volume coverage", "affected_records": missing_production, "status": "attention" if missing_production else "healthy", "detail": "Records without production volume cannot contribute to production-normalized efficiency metrics."},
        {"key": "department_coverage", "label": "Department attribution", "affected_records": missing_department, "status": "attention" if missing_department else "healthy", "detail": "Unassigned records limit department-level comparisons."},
        {"key": "production_unit_consistency", "label": "Production unit completeness", "affected_records": missing_production_unit, "status": "attention" if missing_production_unit else "healthy", "detail": "Production volume needs a unit before it can be compared reliably."},
        {"key": "consumption_unit_consistency", "label": "Consumption unit consistency", "affected_records": len(mixed_groups), "status": "attention" if mixed_groups else "healthy", "detail": "Facility/resource groups with multiple consumption units must be normalized before comparison."},
    ]
    scored = sum(check["status"] == "healthy" for check in checks)
    return {
        "start_date": start.isoformat(), "end_date": end.isoformat(),
        "total_records": total, "measured_records": measured, "simulated_records": simulated,
        "data_quality_score": round(scored / len(checks) * 100) if total else None,
        "checks": checks, "mixed_unit_groups": [
            {"facility_id": row.facility_id, "resource_type": row.resource_type, "unit_count": int(row.unit_count)}
            for row in mixed_groups
        ],
        "import_batches_by_status": import_statuses,
        "interpretation": "The score is a completeness and consistency indicator, not a certification of measurement accuracy. Simulated records are reported separately.",
    }


@router.get("/benchmark")
def facility_benchmark(
    resource_type: Literal["electricity", "water", "fuel"],
    start_date: date | None = None,
    end_date: date | None = None,
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
) -> dict:
    start_at, end_at, start, end = _date_window(start_date, end_date)
    rows = db.execute(
        select(
            ConsumptionRecord.facility_id,
            ConsumptionRecord.unit,
            ConsumptionRecord.production_unit,
            func.sum(ConsumptionRecord.consumption_value).label("consumption"),
            func.sum(ConsumptionRecord.production_volume).label("production"),
            func.count(ConsumptionRecord.id).label("records"),
        ).where(
            ConsumptionRecord.organization_id == membership.organization_id,
            ConsumptionRecord.resource_type == resource_type,
            ConsumptionRecord.data_source.in_(["uploaded", "user_entered"]),
            ConsumptionRecord.production_volume > 0,
            ConsumptionRecord.production_unit.is_not(None),
            ConsumptionRecord.timestamp >= start_at,
            ConsumptionRecord.timestamp < end_at,
        ).group_by(ConsumptionRecord.facility_id, ConsumptionRecord.unit, ConsumptionRecord.production_unit)
    ).all()
    groups: dict[tuple[str, str], list[dict]] = {}
    for row in rows:
        key = (row.unit, row.production_unit)
        groups.setdefault(key, []).append({
            "facility_id": row.facility_id,
            "consumption_unit": row.unit,
            "production_unit": row.production_unit,
            "consumption_per_production_unit": float(row.consumption or 0) / float(row.production or 1),
            "record_count": int(row.records),
            "total_production": float(row.production or 0),
        })
    benchmarks = []
    for (unit, production_unit), facilities in groups.items():
        values = [item["consumption_per_production_unit"] for item in facilities]
        reference = median(values)
        for item in facilities:
            delta = ((item["consumption_per_production_unit"] - reference) / reference * 100) if reference else None
            benchmarks.append({**item, "peer_median_intensity": reference, "difference_from_peer_median_pct": delta, "peer_count": len(values)})
    return {
        "resource_type": resource_type, "start_date": start.isoformat(), "end_date": end.isoformat(),
        "method": "Median of facility-level measured consumption intensity within matching consumption and production units.",
        "benchmarks": benchmarks,
        "limitations": ["This is an internal peer comparison, not an industry benchmark.", "Facilities with different operating conditions or product mixes may not be directly comparable.", "Only measured records with positive production volume and explicit production units are included."],
    }


@router.post("/advisor")
def industrial_advisor(
    payload: AdvisorQuestion,
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
) -> dict:
    from app.services.ai_advisor import generate_grounded_answer
    from app.services.rate_limit import enforce_auth_rate_limit

    enforce_auth_rate_limit(
        db, scope="industrial_advisor",
        identifier=f"{membership.organization_id}:{membership.user_id}",
        limit=15, window_seconds=60,
    )
    question = payload.question.strip()
    base = [
        ConsumptionRecord.organization_id == membership.organization_id,
        ConsumptionRecord.data_source.in_(["uploaded", "user_entered"]),
    ]
    totals = db.execute(
        select(ConsumptionRecord.resource_type, ConsumptionRecord.unit,
               func.sum(ConsumptionRecord.consumption_value).label("total"),
               func.count(ConsumptionRecord.id).label("records"))
        .where(*base).group_by(ConsumptionRecord.resource_type, ConsumptionRecord.unit)
    ).all()
    if not totals:
        return {
            "answer": "There are no measured records in this workspace yet. Import operational data before requesting an evidence-based assessment.",
            "evidence": [], "supported": True, "data_scope": "measured records only",
            "ai_mode": "not_used", "provider_status": "no_evidence",
        }

    evidence = [{
        "resource_type": row.resource_type, "unit": row.unit,
        "total_consumption": round(float(row.total or 0), 4),
        "record_count": int(row.records),
    } for row in totals]
    ranked = sorted(evidence, key=lambda item: item["total_consumption"], reverse=True)
    if any(word in question.lower() for word in ["highest", "most", "largest", "where"]):
        top = ranked[0]
        fallback_answer = (
            f"Among the measured resource totals available, {top['resource_type']} has the largest numeric total "
            f"({top['total_consumption']:,.2f} {top['unit']}, {top['record_count']} records). "
            "Totals across different resources or units are not directly comparable as costs or efficiency."
        )
        supported = True
    elif any(word in question.lower() for word in ["water", "electricity", "fuel", "consumption", "resource", "total"]):
        fallback_answer = "Measured resource totals by resource and unit: " + "; ".join(
            f"{item['resource_type']}: {item['total_consumption']:,.2f} {item['unit']} across {item['record_count']} records"
            for item in evidence
        ) + "."
        supported = True
    else:
        fallback_answer = (
            "I can summarize measured resource totals, but causal explanations and operational recommendations "
            "need relevant tariff, production, operating-hours, and maintenance context. I will not infer a cause "
            "from consumption totals alone."
        )
        supported = False

    ai_answer, provider_status = generate_grounded_answer(question, evidence)
    return {
        "answer": ai_answer or fallback_answer,
        "evidence": evidence,
        "supported": supported,
        "data_scope": "uploaded and user-entered measured records",
        "ai_mode": "gemini" if ai_answer else "deterministic_fallback",
        "provider_status": provider_status,
        "suggested_questions": [] if supported else [
            "Which resource has the largest measured total?",
            "Show the measured totals for electricity, water and fuel.",
        ],
    }


@router.post("/investigations")
def create_investigation_event(
    payload: InvestigationUpdate,
    membership: OrganizationMembership = Depends(require_roles("owner", "admin", "analyst")),
    db: Session = Depends(get_db),
) -> dict:
    finding = db.scalar(
        select(AnomalyFinding).join(AnalysisRun, AnomalyFinding.analysis_run_id == AnalysisRun.id)
        .where(AnomalyFinding.id == payload.finding_id, AnalysisRun.organization_id == membership.organization_id)
    )
    if finding is None:
        raise HTTPException(status_code=404, detail="Anomaly finding not found in this organization.")
    if payload.assignee_user_id:
        assigned = db.scalar(select(OrganizationMembership.id).where(
            OrganizationMembership.organization_id == membership.organization_id,
            OrganizationMembership.user_id == payload.assignee_user_id,
        ))
        if assigned is None:
            raise HTTPException(status_code=422, detail="Assignee must be a member of this organization.")
    parameters = {
        "finding_id": finding.id, "status": payload.status,
        "assignee_user_id": payload.assignee_user_id, "note": payload.note.strip(),
        "facility_id": finding.facility_id, "resource_type": finding.resource_type,
        "severity": finding.severity, "observed_at": finding.observed_at.isoformat(),
    }
    event = AnalysisRun(
        organization_id=membership.organization_id, analysis_type="investigation_event",
        model_name="HumanInvestigationWorkflow", model_version="1.0", status=payload.status,
        parameters=parameters, total_records=1, groups_evaluated=1, anomalies_found=1,
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return {"id": event.id, "created_at": event.created_at.isoformat(), **parameters}


@router.get("/investigations")
def list_investigations(
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
) -> dict:
    events = db.scalars(select(AnalysisRun).where(
        AnalysisRun.organization_id == membership.organization_id,
        AnalysisRun.analysis_type == "investigation_event",
    ).order_by(AnalysisRun.created_at.desc()).limit(500)).all()
    latest: dict[str, AnalysisRun] = {}
    for event in events:
        finding_id = event.parameters.get("finding_id")
        if finding_id and finding_id not in latest:
            latest[finding_id] = event
    return {"items": [
        {"id": event.id, "created_at": event.created_at.isoformat(), **event.parameters}
        for event in latest.values()
    ]}


@router.post("/savings/verify")
def verify_savings(
    payload: SavingsVerificationRequest,
    membership: OrganizationMembership = Depends(require_roles("owner", "admin", "analyst")),
    db: Session = Depends(get_db),
) -> dict:
    if payload.start_date > payload.end_date:
        raise HTTPException(status_code=422, detail="start_date must be on or before end_date.")
    scenario = db.scalar(select(AnalysisRun).where(
        AnalysisRun.id == payload.scenario_id,
        AnalysisRun.organization_id == membership.organization_id,
        AnalysisRun.analysis_type == "optimization_scenario",
    ))
    if scenario is None:
        raise HTTPException(status_code=404, detail="Optimization scenario not found.")
    params = scenario.parameters
    baseline_end = date.fromisoformat(params["end_date"])
    if payload.start_date <= baseline_end:
        raise HTTPException(status_code=422, detail="Verification must begin after the scenario baseline period.")
    if (payload.end_date - payload.start_date).days > 366:
        raise HTTPException(status_code=422, detail="Verification period cannot exceed 367 days.")
    start_at = datetime.combine(payload.start_date, time.min, tzinfo=timezone.utc)
    end_at = datetime.combine(payload.end_date + timedelta(days=1), time.min, tzinfo=timezone.utc)
    records = db.scalars(select(ConsumptionRecord).where(
        ConsumptionRecord.organization_id == membership.organization_id,
        ConsumptionRecord.facility_id == params["facility_id"],
        ConsumptionRecord.resource_type == params["resource_type"],
        ConsumptionRecord.data_source.in_(["uploaded", "user_entered"]),
        ConsumptionRecord.timestamp >= start_at,
        ConsumptionRecord.timestamp < end_at,
    )).all()
    if not records:
        raise HTTPException(status_code=422, detail="No measured records exist in the verification period.")
    units = {record.unit for record in records}
    if units != {params["unit"]}:
        raise HTTPException(status_code=409, detail="Verification records must use the same consumption unit as the baseline.")
    observed_days = len({record.timestamp.date() for record in records})
    actual = sum(float(record.consumption_value) for record in records)
    baseline_daily = float(params["baseline_consumption"]) / max(int(params["observed_days"]), 1)
    expected = baseline_daily * observed_days
    avoided = expected - actual
    unit_cost = params.get("unit_cost")
    currency = params.get("currency_code")
    verified_cost_delta = avoided * float(unit_cost) if unit_cost is not None else None
    result = {
        "scenario_id": scenario.id, "facility_id": params["facility_id"],
        "resource_type": params["resource_type"], "unit": params["unit"],
        "verification_start": payload.start_date.isoformat(), "verification_end": payload.end_date.isoformat(),
        "observed_days": observed_days, "record_count": len(records),
        "baseline_expected_consumption": expected, "actual_consumption": actual,
        "measured_difference_vs_baseline": avoided, "unit_cost": unit_cost,
        "currency_code": currency, "estimated_cost_difference": verified_cost_delta,
        "status": "measured_below_baseline" if avoided > 0 else "measured_at_or_above_baseline",
        "limitations": ["This is a normalized-by-observed-days comparison, not a causal attribution.", "Production volume, operating hours, weather, product mix, shutdowns and tariff changes are not controlled unless separately measured.", "Positive differences do not prove the optimization scenario caused the change."],
    }
    event = AnalysisRun(
        organization_id=membership.organization_id, analysis_type="savings_verification",
        model_name="MeasuredBaselineComparison", model_version="1.0", status=result["status"],
        parameters=result, total_records=len(records), groups_evaluated=1, anomalies_found=0,
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return {"id": event.id, "created_at": event.created_at.isoformat(), **result}


@router.get("/savings")
def list_savings_verifications(
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
) -> dict:
    runs = db.scalars(select(AnalysisRun).where(
        AnalysisRun.organization_id == membership.organization_id,
        AnalysisRun.analysis_type == "savings_verification",
    ).order_by(AnalysisRun.created_at.desc()).limit(200)).all()
    return {"items": [{"id": run.id, "created_at": run.created_at.isoformat(), **run.parameters} for run in runs]}


@router.get("/anomalies")
def list_anomaly_findings(
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
) -> dict:
    findings = db.execute(
        select(AnomalyFinding, AnalysisRun.created_at)
        .join(AnalysisRun, AnomalyFinding.analysis_run_id == AnalysisRun.id)
        .where(AnalysisRun.organization_id == membership.organization_id)
        .order_by(AnomalyFinding.observed_at.desc()).limit(300)
    ).all()
    events = db.scalars(select(AnalysisRun).where(
        AnalysisRun.organization_id == membership.organization_id,
        AnalysisRun.analysis_type == "investigation_event",
    ).order_by(AnalysisRun.created_at.desc()).limit(500)).all()
    latest: dict[str, dict] = {}
    for event in events:
        finding_id = event.parameters.get("finding_id")
        if finding_id and finding_id not in latest:
            latest[finding_id] = event.parameters
    return {"items": [
        {
            "id": finding.id, "record_id": finding.record_id,
            "facility_id": finding.facility_id, "resource_type": finding.resource_type,
            "unit": finding.unit, "observed_at": finding.observed_at.isoformat(),
            "observed_value": finding.observed_value, "rolling_median": finding.rolling_median,
            "anomaly_score": finding.anomaly_score, "robust_z_score": finding.robust_z_score,
            "severity": finding.severity, "explanation": finding.explanation,
            "investigation_status": latest.get(finding.id, {}).get("status", "open"),
            "assignee_user_id": latest.get(finding.id, {}).get("assignee_user_id"),
        } for finding, _created_at in findings
    ]}


@router.get("/scenarios")
def list_optimization_scenarios(
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
) -> dict:
    runs = db.scalars(select(AnalysisRun).where(
        AnalysisRun.organization_id == membership.organization_id,
        AnalysisRun.analysis_type == "optimization_scenario",
    ).order_by(AnalysisRun.created_at.desc()).limit(200)).all()
    return {"items": [
        {"id": run.id, "created_at": run.created_at.isoformat(),
         "facility_id": run.parameters.get("facility_id"),
         "resource_type": run.parameters.get("resource_type"),
         "start_date": run.parameters.get("start_date"),
         "end_date": run.parameters.get("end_date"),
         "baseline_consumption": run.parameters.get("baseline_consumption"),
         "unit": run.parameters.get("unit"),
         "estimated_cost_saving": run.parameters.get("estimated_cost_saving"),
         "currency_code": run.parameters.get("currency_code")}
        for run in runs
    ]}


@router.post("/carbon-estimate")
def estimate_carbon_impact(
    payload: CarbonEstimateRequest,
    membership: OrganizationMembership = Depends(require_roles("owner", "admin", "analyst")),
    db: Session = Depends(get_db),
) -> dict:
    start_at, end_at, start, end = _date_window(payload.start_date, payload.end_date)
    rows = db.execute(
        select(ConsumptionRecord.unit, func.sum(ConsumptionRecord.consumption_value).label("total"), func.count(ConsumptionRecord.id).label("records"))
        .where(
            ConsumptionRecord.organization_id == membership.organization_id,
            ConsumptionRecord.resource_type == payload.resource_type,
            ConsumptionRecord.data_source.in_(["uploaded", "user_entered"]),
            ConsumptionRecord.timestamp >= start_at,
            ConsumptionRecord.timestamp < end_at,
        ).group_by(ConsumptionRecord.unit)
    ).all()
    if not rows:
        raise HTTPException(status_code=422, detail="No measured records exist for the selected resource and period.")
    if len(rows) != 1:
        raise HTTPException(status_code=409, detail="The selected records contain multiple consumption units. Normalize units before applying one emission factor.")
    unit, total, count = rows[0]
    emissions = float(total or 0) * payload.emission_factor_kg_co2e_per_unit
    result = {
        "resource_type": payload.resource_type, "start_date": start.isoformat(), "end_date": end.isoformat(),
        "consumption_total": float(total or 0), "consumption_unit": unit,
        "emission_factor_kg_co2e_per_unit": payload.emission_factor_kg_co2e_per_unit,
        "emission_factor_source": payload.emission_factor_source.strip(),
        "estimated_emissions_kg_co2e": emissions, "estimated_emissions_tonnes_co2e": emissions / 1000,
        "record_count": int(count), "data_source_scope": "uploaded and user-entered measured records",
        "limitations": ["This is an estimate based on the emission factor entered by the user.", "The factor must match the resource, geography, reporting period, energy source and consumption unit.", "This estimate is not a verified greenhouse-gas inventory or regulatory disclosure."],
    }
    run = AnalysisRun(
        organization_id=membership.organization_id, analysis_type="carbon_estimate",
        model_name="UserSuppliedEmissionFactor", model_version="1.0", status="estimate_only",
        parameters=result, total_records=int(count), groups_evaluated=1, anomalies_found=0,
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return {"id": run.id, "created_at": run.created_at.isoformat(), **result}


@router.get("/members")
def list_organization_members(
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
) -> dict:
    rows = db.execute(
        select(User.id, User.full_name, User.email, OrganizationMembership.role)
        .join(OrganizationMembership, OrganizationMembership.user_id == User.id)
        .where(OrganizationMembership.organization_id == membership.organization_id, User.is_active.is_(True))
        .order_by(User.full_name)
    ).all()
    return {"items": [
        {"user_id": row.id, "full_name": row.full_name, "email": row.email, "role": row.role}
        for row in rows
    ]}
