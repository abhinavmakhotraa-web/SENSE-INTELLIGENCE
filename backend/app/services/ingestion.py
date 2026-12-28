from __future__ import annotations

from datetime import datetime, timezone
from io import BytesIO
import math
from typing import Any

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.consumption import ConsumptionRecord, ImportBatch
from app.schemas.ingestion import RowIssue

REQUIRED_COLUMNS = {
    "organization_id", "facility_id", "resource_type", "timestamp",
    "consumption_value", "unit", "source_record_id",
}
OPTIONAL_COLUMNS = {"department", "production_volume", "production_unit", "data_source"}
ALLOWED_RESOURCES = {"electricity", "water", "fuel"}
ALLOWED_UNITS = {
    "electricity": {"kwh", "mwh"},
    "water": {"l", "m3"},
    "fuel": {"l", "kl"},
}
MAX_ROWS = 100_000


class ImportValidationError(Exception):
    pass


def _clean_text(value: Any) -> str | None:
    if pd.isna(value):
        return None
    result = str(value).strip()
    return result or None


def _parse_timestamp(value: Any) -> datetime:
    parsed = pd.to_datetime(value, errors="raise", utc=True)
    if pd.isna(parsed):
        raise ValueError("Timestamp is required.")
    return parsed.to_pydatetime()


def read_tabular_file(filename: str, content: bytes) -> pd.DataFrame:
    suffix = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    try:
        if suffix == "csv":
            frame = pd.read_csv(BytesIO(content), dtype={"source_record_id": "string"})
        elif suffix in {"xlsx", "xlsm"}:
            frame = pd.read_excel(BytesIO(content), engine="openpyxl", dtype={"source_record_id": "string"})
        else:
            raise ImportValidationError("Only .csv, .xlsx, and .xlsm files are supported.")
    except ImportValidationError:
        raise
    except Exception as exc:
        raise ImportValidationError(f"The file could not be read: {exc}") from exc

    frame.columns = [str(column).strip().lower() for column in frame.columns]
    missing = sorted(REQUIRED_COLUMNS - set(frame.columns))
    if missing:
        raise ImportValidationError("Missing required columns: " + ", ".join(missing))
    if len(frame.index) == 0:
        raise ImportValidationError("The file contains no data rows.")
    if len(frame.index) > MAX_ROWS:
        raise ImportValidationError(f"The file exceeds the {MAX_ROWS:,}-row import limit.")
    unknown = sorted(set(frame.columns) - REQUIRED_COLUMNS - OPTIONAL_COLUMNS)
    if unknown:
        raise ImportValidationError("Unsupported columns: " + ", ".join(unknown))
    return frame


def import_consumption_file(
    db: Session, *, filename: str, content: bytes, organization_id: str,
) -> tuple[ImportBatch, list[RowIssue]]:
    frame = read_tabular_file(filename, content)
    batch = ImportBatch(
        organization_id=organization_id,
        original_filename=filename[:255],
        data_source="uploaded",
        status="processing",
        total_rows=len(frame.index),
    )
    db.add(batch)
    db.flush()

    issues: list[RowIssue] = []
    accepted: list[ConsumptionRecord] = []
    seen_source_ids: set[str] = set()

    for index, row in frame.iterrows():
        row_number = int(index) + 2
        try:
            row_org = _clean_text(row.get("organization_id"))
            if row_org != organization_id:
                raise ValueError("organization_id must match the authenticated workspace.")

            facility_id = _clean_text(row.get("facility_id"))
            source_record_id = _clean_text(row.get("source_record_id"))
            resource_type = (_clean_text(row.get("resource_type")) or "").lower()
            unit = (_clean_text(row.get("unit")) or "").lower()
            if not facility_id:
                raise ValueError("facility_id is required.")
            if not source_record_id:
                raise ValueError("source_record_id is required for reliable duplicate detection.")
            if len(facility_id) > 100:
                raise ValueError("facility_id cannot exceed 100 characters.")
            if len(source_record_id) > 160:
                raise ValueError("source_record_id cannot exceed 160 characters.")
            if source_record_id in seen_source_ids:
                raise ValueError("Duplicate source_record_id within this file.")
            if resource_type not in ALLOWED_RESOURCES:
                raise ValueError("resource_type must be electricity, water, or fuel.")
            if unit not in ALLOWED_UNITS[resource_type]:
                raise ValueError(f"Unsupported unit '{unit}' for {resource_type}.")

            timestamp = _parse_timestamp(row.get("timestamp"))
            consumption = float(row.get("consumption_value"))
            if not math.isfinite(consumption) or consumption < 0:
                raise ValueError("consumption_value must be a finite, non-negative number.")
            production_raw = row.get("production_volume")
            production = None if pd.isna(production_raw) else float(production_raw)
            if production is not None and (not math.isfinite(production) or production < 0):
                raise ValueError("production_volume must be a finite, non-negative number.")
            department = _clean_text(row.get("department"))
            production_unit = _clean_text(row.get("production_unit"))
            data_source = (_clean_text(row.get("data_source")) or "uploaded").lower()
            if data_source not in {"uploaded", "user_entered", "simulated"}:
                raise ValueError("data_source must be uploaded, user_entered, or simulated.")
            if department and len(department) > 120:
                raise ValueError("department cannot exceed 120 characters.")
            if production_unit and len(production_unit) > 30:
                raise ValueError("production_unit cannot exceed 30 characters.")

            existing = db.scalar(select(ConsumptionRecord.id).where(
                ConsumptionRecord.organization_id == organization_id,
                ConsumptionRecord.source_record_id == source_record_id,
            ))
            if existing:
                raise ValueError("This source_record_id already exists in the workspace.")

            seen_source_ids.add(source_record_id)
            accepted.append(ConsumptionRecord(
                import_batch_id=batch.id,
                organization_id=organization_id,
                facility_id=facility_id,
                department=department,
                resource_type=resource_type,
                timestamp=timestamp,
                consumption_value=consumption,
                unit=unit,
                production_volume=production,
                production_unit=production_unit,
                source_record_id=source_record_id,
                data_source=data_source,
            ))
        except (TypeError, ValueError, OverflowError) as exc:
            issues.append(RowIssue(row_number=row_number, field="row", message=str(exc)))

    batch.accepted_rows = len(accepted)
    batch.rejected_rows = len(issues)
    batch.status = "accepted" if accepted and not issues else "partially_accepted" if accepted else "rejected"
    db.add_all(accepted)
    db.commit()
    db.refresh(batch)
    return batch, issues
