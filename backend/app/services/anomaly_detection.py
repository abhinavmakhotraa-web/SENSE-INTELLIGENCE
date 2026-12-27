from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.analysis import AnalysisRun, AnomalyFinding
from app.models.consumption import ConsumptionRecord

MODEL_NAME = "IsolationForest"
MODEL_VERSION = "1.6.1"
MIN_GROUP_OBSERVATIONS = 30


def _severity(robust_z: float) -> str:
    if robust_z >= 4.0:
        return "high"
    if robust_z >= 3.0:
        return "medium"
    return "low"


def _explanation(value: float, baseline: float, unit: str, robust_z: float) -> str:
    if baseline > 0:
        ratio = value / baseline
        if ratio >= 1:
            comparison = f"{ratio:.2f}x the rolling median"
        else:
            comparison = f"{(1 - ratio) * 100:.1f}% below the rolling median"
    else:
        comparison = "above a zero rolling median"
    return (
        f"Observed {value:.4g} {unit}, {comparison} of {baseline:.4g} {unit}; "
        f"robust deviation score {robust_z:.2f}. This is an unusual pattern, "
        "not proof of equipment failure or a specific cause."
    )


def run_isolation_forest(
    db: Session,
    *,
    organization_id: str,
    resource_type: str | None = None,
    facility_id: str | None = None,
    contamination: float = 0.03,
) -> AnalysisRun:
    filters = [
        ConsumptionRecord.organization_id == organization_id,
        ConsumptionRecord.data_source.in_(["uploaded", "user_entered"]),
    ]
    if resource_type:
        filters.append(ConsumptionRecord.resource_type == resource_type)
    if facility_id:
        filters.append(ConsumptionRecord.facility_id == facility_id)

    records = list(db.scalars(
        select(ConsumptionRecord).where(*filters).order_by(
            ConsumptionRecord.facility_id,
            ConsumptionRecord.resource_type,
            ConsumptionRecord.unit,
            ConsumptionRecord.timestamp,
        )
    ).all())

    run = AnalysisRun(
        organization_id=organization_id,
        analysis_type="anomaly_detection",
        model_name=MODEL_NAME,
        model_version=MODEL_VERSION,
        status="processing",
        parameters={
            "contamination": contamination,
            "minimum_group_observations": MIN_GROUP_OBSERVATIONS,
            "feature_set": ["log_consumption", "rolling_median_deviation", "hour_cyclic", "weekday_cyclic"],
            "data_sources": ["uploaded", "user_entered"],
        },
        total_records=len(records),
        groups_evaluated=0,
        anomalies_found=0,
    )
    db.add(run)
    db.flush()

    if records:
        frame = pd.DataFrame([{
            "record_id": record.id,
            "facility_id": record.facility_id,
            "resource_type": record.resource_type,
            "unit": record.unit,
            "timestamp": record.timestamp,
            "value": float(record.consumption_value),
        } for record in records])

        group_columns = ["facility_id", "resource_type", "unit"]
        for (_, _, _), group in frame.groupby(group_columns, sort=True):
            group = group.sort_values("timestamp").reset_index(drop=True)
            if len(group) < MIN_GROUP_OBSERVATIONS:
                continue

            values = group["value"].to_numpy(dtype=float)
            timestamps = pd.to_datetime(group["timestamp"], utc=True)
            rolling_median = (
                pd.Series(values)
                .rolling(window=7, center=True, min_periods=3)
                .median()
                .fillna(float(np.median(values)))
                .to_numpy(dtype=float)
            )
            relative_deviation = (values - rolling_median) / np.maximum(np.abs(rolling_median), 1e-9)
            hours = timestamps.dt.hour.to_numpy(dtype=float)
            weekdays = timestamps.dt.dayofweek.to_numpy(dtype=float)
            features = np.column_stack([
                np.log1p(np.maximum(values, 0)),
                relative_deviation,
                np.sin(2 * np.pi * hours / 24),
                np.cos(2 * np.pi * hours / 24),
                np.sin(2 * np.pi * weekdays / 7),
                np.cos(2 * np.pi * weekdays / 7),
            ])
            detector = IsolationForest(
                n_estimators=200,
                contamination=contamination,
                random_state=42,
                n_jobs=-1,
            )
            predictions = detector.fit_predict(features)
            anomaly_scores = -detector.decision_function(features)

            group_median = float(np.median(values))
            mad = float(np.median(np.abs(values - group_median)))
            robust_scale = 1.4826 * mad
            if robust_scale <= 1e-9:
                robust_scale = float(np.std(values))
            if robust_scale <= 1e-9:
                robust_scale = 1.0

            run.groups_evaluated += 1
            for index, prediction in enumerate(predictions):
                if prediction != -1:
                    continue
                observed = float(values[index])
                baseline = float(rolling_median[index])
                robust_z = abs(observed - baseline) / robust_scale
                severity = _severity(robust_z)
                row = group.iloc[index]
                db.add(AnomalyFinding(
                    analysis_run_id=run.id,
                    record_id=str(row["record_id"]),
                    facility_id=str(row["facility_id"]),
                    resource_type=str(row["resource_type"]),
                    unit=str(row["unit"]),
                    observed_at=pd.Timestamp(row["timestamp"]).to_pydatetime(),
                    observed_value=observed,
                    rolling_median=baseline,
                    anomaly_score=float(anomaly_scores[index]),
                    robust_z_score=float(robust_z),
                    severity=severity,
                    explanation=_explanation(observed, baseline, str(row["unit"]), robust_z),
                ))
                run.anomalies_found += 1

    run.status = "completed" if run.groups_evaluated else "insufficient_data"
    db.commit()
    db.refresh(run)
    return run
