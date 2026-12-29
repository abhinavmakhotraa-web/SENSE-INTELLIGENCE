from datetime import date, datetime, time, timedelta, timezone
from math import sin, pi

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.dependencies import require_roles
from app.db.session import get_db
from app.models.consumption import ConsumptionRecord, ImportBatch
from app.models.identity import OrganizationMembership

router = APIRouter(prefix="/intelligence", tags=["starter workspace data"])

SAMPLE_FILENAME = "sense-intelligence-starter-simulated-v1"


@router.post("/sample-data", status_code=201)
def create_starter_sample_data(
    membership: OrganizationMembership = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
) -> dict:
    """Create an explicitly simulated, repeat-safe starter dataset for an empty workspace."""
    existing = db.scalar(select(ImportBatch).where(
        ImportBatch.organization_id == membership.organization_id,
        ImportBatch.original_filename == SAMPLE_FILENAME,
        ImportBatch.data_source == "simulated",
    ))
    if existing is not None:
        return {
            "created": False,
            "batch_id": existing.id,
            "records_created": existing.accepted_rows,
            "data_source": "simulated",
            "message": "The starter dataset is already present. No duplicate records were created.",
        }

    facilities = [
        ("plant-north", 1.00, 1.00),
        ("plant-central", 0.84, 0.92),
        ("plant-south", 1.16, 1.08),
    ]
    resources = [
        ("electricity", "kwh", 1250.0, 0.095),
        ("water", "m3", 34.0, 0.075),
        ("fuel", "litre", 185.0, 0.055),
    ]
    days = 180
    start = date.today() - timedelta(days=days - 1)
    batch = ImportBatch(
        organization_id=membership.organization_id,
        original_filename=SAMPLE_FILENAME,
        data_source="simulated",
        status="accepted",
        total_rows=days * len(facilities) * len(resources),
        accepted_rows=days * len(facilities) * len(resources),
        rejected_rows=0,
    )
    db.add(batch)
    db.flush()

    records: list[ConsumptionRecord] = []
    for facility_id, facility_factor, production_factor in facilities:
        for resource_type, unit, base_value, volatility in resources:
            for index in range(days):
                observed_day = start + timedelta(days=index)
                weekly = 1.0 + 0.06 * sin(2 * pi * observed_day.weekday() / 7)
                seasonal = 1.0 + 0.035 * sin(2 * pi * index / 60)
                slow_trend = 1.0 + (index / days) * 0.025
                stable_noise = 1.0 + volatility * sin(index * 1.71 + len(facility_id) + len(resource_type))
                value = base_value * facility_factor * weekly * seasonal * slow_trend * stable_noise

                # Intentional synthetic deviations make the sample investigation workflow explorable.
                if facility_id == "plant-north" and resource_type == "electricity" and index == 118:
                    value *= 1.65
                if facility_id == "plant-central" and resource_type == "water" and index == 143:
                    value *= 1.85
                if facility_id == "plant-south" and resource_type == "fuel" and index == 91:
                    value *= 1.55

                production = 100.0 * production_factor * (
                    1.0 + 0.08 * sin(2 * pi * observed_day.weekday() / 7)
                    + 0.025 * sin(index * 0.43 + len(facility_id))
                )
                records.append(ConsumptionRecord(
                    import_batch_id=batch.id,
                    organization_id=membership.organization_id,
                    facility_id=facility_id,
                    department="Production",
                    resource_type=resource_type,
                    timestamp=datetime.combine(observed_day, time(hour=12), tzinfo=timezone.utc),
                    consumption_value=round(max(value, 0.001), 4),
                    unit=unit,
                    production_volume=round(max(production, 0.001), 4),
                    production_unit="units",
                    source_record_id=f"starter-v1:{facility_id}:{resource_type}:{observed_day.isoformat()}",
                    data_source="simulated",
                ))

    db.add_all(records)
    db.commit()
    db.refresh(batch)
    return {
        "created": True,
        "batch_id": batch.id,
        "records_created": len(records),
        "facilities": [facility[0] for facility in facilities],
        "resources": [resource[0] for resource in resources],
        "date_start": start.isoformat(),
        "date_end": date.today().isoformat(),
        "data_source": "simulated",
        "message": "Starter data created. Every record is labeled simulated and must not be treated as real operational evidence.",
    }
