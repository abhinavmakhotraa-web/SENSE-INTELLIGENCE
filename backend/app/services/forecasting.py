from __future__ import annotations

from datetime import date, timedelta
from math import ceil

import numpy as np
import pandas as pd
import sklearn
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.analysis import AnalysisRun
from app.models.consumption import ConsumptionRecord

MODEL_NAME = "RandomForestRegressor"
MIN_DAILY_OBSERVATIONS = 45
MAX_FORECAST_RECORDS = 20_000
LAG_DAYS = 7


class ForecastDataError(ValueError):
    pass


def _features(values: list[float], days: list[date], target_index: int) -> list[float]:
    target_day = days[target_index]
    lags = values[target_index - LAG_DAYS:target_index]
    day_of_year = target_day.timetuple().tm_yday
    return [
        *lags,
        float(target_day.weekday()),
        float(target_day.month),
        float(np.sin(2 * np.pi * day_of_year / 365.25)),
        float(np.cos(2 * np.pi * day_of_year / 365.25)),
    ]


def run_demand_forecast(
    db: Session,
    *,
    organization_id: str,
    facility_id: str,
    resource_type: str,
    horizon_days: int,
    production_adjusted: bool = False,
    include_simulated: bool = False,
) -> dict:
    selected_source = "simulated" if include_simulated else "measured"
    source_filter = ["simulated"] if include_simulated else ["uploaded", "user_entered"]
    records = list(db.scalars(
        select(ConsumptionRecord)
        .where(
            ConsumptionRecord.organization_id == organization_id,
            ConsumptionRecord.facility_id == facility_id,
            ConsumptionRecord.resource_type == resource_type,
            ConsumptionRecord.data_source.in_(source_filter),
        )
        .order_by(ConsumptionRecord.timestamp)
    ).all())

    if not records:
        raise ForecastDataError(
            f"No {selected_source} records exist for this facility and resource. "
            "Import real measurements or explicitly create the starter simulated dataset."
        )
    units = {record.unit for record in records}
    if len(units) != 1:
        raise ForecastDataError("The selected history contains multiple consumption units. Normalize units before forecasting.")
    if len(records) > MAX_FORECAST_RECORDS:
        raise ForecastDataError(f"Forecasting is limited to {MAX_FORECAST_RECORDS:,} source records per run.")

    frame = pd.DataFrame([
        {
            "day": record.timestamp.date(),
            "value": float(record.consumption_value),
            "production": record.production_volume,
            "production_unit": record.production_unit,
        }
        for record in records
    ])

    production_unit = None
    if production_adjusted:
        if frame["production"].isna().any() or (frame["production"].astype(float) <= 0).any():
            raise ForecastDataError(
                "Production-adjusted forecasting requires a positive production volume on every selected record."
            )
        production_units = set(frame["production_unit"].dropna().astype(str))
        if len(production_units) != 1 or frame["production_unit"].isna().any():
            raise ForecastDataError("Production-adjusted forecasting requires one consistent production unit.")
        production_unit = next(iter(production_units))
        daily = frame.groupby("day", as_index=False).agg(
            value=("value", "sum"),
            production=("production", "sum"),
        ).sort_values("day")
        daily["value"] = daily["value"].astype(float) / daily["production"].astype(float)
    else:
        daily = frame.groupby("day", as_index=False)["value"].sum().sort_values("day")

    observed_days = daily["day"].tolist()
    values = daily["value"].astype(float).tolist()
    if len(values) < MIN_DAILY_OBSERVATIONS:
        raise ForecastDataError(
            f"At least {MIN_DAILY_OBSERVATIONS} distinct daily observations are required; found {len(values)}."
        )
    expected_days = [observed_days[0] + timedelta(days=index) for index in range(len(observed_days))]
    if observed_days != expected_days:
        raise ForecastDataError(
            "Daily history contains missing calendar days. Resolve gaps or import complete daily measurements before forecasting."
        )
    if not all(np.isfinite(values)) or any(value < 0 for value in values):
        raise ForecastDataError("History contains invalid or negative consumption values.")

    days = observed_days.copy()
    features = np.asarray([_features(values, days, index) for index in range(LAG_DAYS, len(values))])
    targets = np.asarray(values[LAG_DAYS:], dtype=float)
    holdout_size = max(7, min(30, ceil(len(targets) * 0.2)))
    split = len(targets) - holdout_size
    if split < 30:
        raise ForecastDataError("Not enough training history after reserving a chronological evaluation window.")

    model = RandomForestRegressor(
        n_estimators=250,
        min_samples_leaf=2,
        max_features=0.9,
        random_state=42,
        n_jobs=-1,
    )
    model.fit(features[:split], targets[:split])
    evaluated = model.predict(features[split:])
    actual = targets[split:]
    interval_radius = float(np.quantile(np.abs(actual - evaluated), 0.9))
    metrics = {
        "mae": float(mean_absolute_error(actual, evaluated)),
        "rmse": float(np.sqrt(mean_squared_error(actual, evaluated))),
        "r2": float(r2_score(actual, evaluated)) if len(actual) >= 2 else None,
    }

    final_model = RandomForestRegressor(
        n_estimators=250,
        min_samples_leaf=2,
        max_features=0.9,
        random_state=42,
        n_jobs=-1,
    )
    final_model.fit(features, targets)

    recursive_values = values.copy()
    last_day = days[-1]
    forecast = []
    for step in range(1, horizon_days + 1):
        target_day = last_day + timedelta(days=step)
        target_index = len(recursive_values)
        future_days = [last_day + timedelta(days=index) for index in range(1, step + 1)]
        feature = _features(recursive_values, [*days, *future_days], target_index)
        prediction = max(0.0, float(final_model.predict(np.asarray(feature).reshape(1, -1))[0]))
        recursive_values.append(prediction)
        days.append(target_day)
        forecast.append({
            "day": target_day.isoformat(),
            "predicted_consumption": prediction,
            "lower_bound": max(0.0, prediction - interval_radius),
            "upper_bound": prediction + interval_radius,
        })

    output_unit = f"{next(iter(units))}/{production_unit}" if production_adjusted else next(iter(units))
    limitations = [
        "The displayed range is an empirical envelope based on the 90th percentile of absolute chronological holdout errors; it is not a statistically calibrated probability interval.",
        "Forecasts are estimates conditional on historical patterns and do not account for unrecorded shutdowns, tariffs, or planned maintenance.",
        "Evaluation uses a chronological holdout; performance can change as new operational data arrives.",
        "Forecasts are not measurements or guaranteed consumption outcomes.",
    ]
    if production_adjusted:
        limitations.extend([
            "This model forecasts historical resource intensity (consumption per production unit), not absolute future consumption.",
            "Absolute future consumption requires a separately supplied production plan; no future production volume is assumed.",
        ])
    if include_simulated:
        limitations.append(
            "This run uses synthetic starter data only. Its metrics and forecast must not be used for real operational, financial, or safety decisions."
        )

    parameters = {
        "facility_id": facility_id,
        "resource_type": resource_type,
        "unit": output_unit,
        "consumption_unit": next(iter(units)),
        "production_adjusted": production_adjusted,
        "production_unit": production_unit,
        "data_scope": selected_source,
        "training_observations": split,
        "evaluation_observations": holdout_size,
        "metrics": metrics,
        "evaluation_method": "Chronological holdout; one-step-ahead predictions using only observations available before each target day.",
        "forecast_horizon_days": horizon_days,
        "empirical_90pct_holdout_error_radius": interval_radius,
        "lag_days": LAG_DAYS,
        "data_sources": source_filter,
        "forecast": forecast,
        "limitations": limitations,
    }
    run = AnalysisRun(
        organization_id=organization_id,
        analysis_type="demand_forecast",
        model_name=MODEL_NAME,
        model_version=sklearn.__version__,
        status="completed",
        parameters=parameters,
        total_records=len(records),
        groups_evaluated=1,
        anomalies_found=0,
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return {
        "id": run.id,
        "organization_id": organization_id,
        "resource_type": resource_type,
        "facility_id": facility_id,
        "unit": output_unit,
        "production_adjusted": production_adjusted,
        "production_unit": production_unit,
        "data_scope": selected_source,
        "model_name": MODEL_NAME,
        "model_version": sklearn.__version__,
        "status": "completed",
        "training_observations": split,
        "evaluation_observations": holdout_size,
        "metrics": metrics,
        "evaluation_method": parameters["evaluation_method"],
        "forecast_horizon_days": horizon_days,
        "forecast": forecast,
        "limitations": limitations,
        "created_at": run.created_at,
    }
