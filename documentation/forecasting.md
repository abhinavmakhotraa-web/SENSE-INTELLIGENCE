# Demand Forecasting

## Scope

The first forecasting release estimates daily electricity, water, or fuel consumption for one facility and one measurement unit. It uses only persisted records whose provenance is `uploaded` or `user_entered`. Simulated data is excluded.

## Data eligibility

- At least 45 distinct daily observations are required.
- Daily observations must form a consecutive calendar sequence. Missing days are rejected; the service does not silently convert missing measurements to zero or interpolate them.
- Multiple measurement units in one selected series are rejected.
- Consumption must be finite and non-negative.
- One forecast run is limited to 20,000 source records and a 1–30 day horizon.

These constraints are intentionally conservative. A future ingestion workflow should offer explicit gap review and unit normalization rather than guessing how to repair operational data.

## Model and validation

The current model is a scikit-learn `RandomForestRegressor` with seven lag observations and calendar features (weekday, month, and cyclical day-of-year). The fixed random seed makes the same data and library version reproducible.

Evaluation reserves the final chronological portion of the supervised series as a holdout. Predictions for each holdout target use only the preceding observed values, representing rolling one-step-ahead evaluation. MAE, RMSE, and R² are returned; R² is not interpreted as a guarantee of future accuracy. The final model is then fitted on all eligible history and recursively generates the requested future horizon.

## Persistence and API

- `POST /api/v1/analytics/forecast/run?facility_id=...&resource_type=electricity&horizon_days=7`
- `GET /api/v1/analytics/forecast/{run_id}`

Both endpoints require a bearer token and `X-Organization-ID`. Starting a run requires owner, admin, or analyst role. Retrieval is scoped to the caller's organization.

Run metadata, evaluation metrics, forecast values, source provenance filters, model version, and limitations are stored in the existing `analysis_runs` table under `analysis_type=demand_forecast`. Forecast output is explicitly a model estimate, not a measured observation.

## Known limitations

The first release is a daily univariate forecast. It does not yet incorporate production volume, shift schedules, tariffs, weather, maintenance plans, shutdown calendars, or external regressors. It should not be used as an automatic control signal. Model monitoring, retraining policy, confidence intervals, and background execution for larger workloads remain future work. Forecast performance must be reviewed on each organization's data before operational decisions are based on it.
