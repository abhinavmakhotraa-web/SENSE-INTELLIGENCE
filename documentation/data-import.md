# Operational data import and analytics contract

SENSE INTELLIGENCE stores normalized operational observations. Import files must contain one observation per row and use UTF-8 CSV or Excel (.xlsx/.xlsm).

## Required columns

| Column | Meaning | Validation |
| --- | --- | --- |
| organization_id | Workspace identifier | Must match the authenticated workspace |
| facility_id | Facility or plant identifier | Required, non-empty |
| resource_type | electricity, water, or fuel | Lowercase value |
| timestamp | Observation time | ISO-8601 recommended; parsed and stored in UTC |
| consumption_value | Measured quantity | Numeric and non-negative |
| unit | Measurement unit | electricity: kWh/MWh; water: L/m3; fuel: L/kL |
| source_record_id | Stable identifier from source system | Required; unique within a workspace |

## Optional columns

- `department`: department or operational area.
- `production_volume`: production quantity associated with the observation; non-negative.
- `production_unit`: unit for production volume.

## Authentication and workspace isolation

- Development account registration: `POST /api/v1/auth/register`.
- Sign in: `POST /api/v1/auth/login`.
- Current account: `GET /api/v1/auth/me`.
- Protected requests require `Authorization: Bearer <access_token>` and `X-Organization-ID: <organization_uuid>`.
- Every organization-scoped request verifies that the authenticated user is a member of the selected organization.
- Data import requires an owner, admin, or analyst role. All organization members can read their organization's records.
- Production registration and unverified sign-in are blocked until email verification and account-abuse controls are deployed.

## Provenance and import behavior

- Uploaded records are tagged `uploaded`; this provenance is stored with each observation.
- The importer never converts simulated records into measured records.
- Each import creates an import-batch record with source filename, row counts, status, and timestamp.
- Invalid rows are rejected with row-level reasons. Valid rows in the same file may be accepted; the response reports both counts.
- Duplicate source identifiers are rejected. Re-importing an already stored source identifier is not silently overwritten.
- Imports are limited to 15 MB and 100,000 rows per file.
- Analytics currently include only `uploaded` and `user_entered` observations. Simulated records are excluded from operational totals.

## API

Anomaly analysis (owner/admin/analyst role): `POST /api/v1/analytics/anomalies/run?resource_type=electricity&contamination=0.03`. The run is persisted and can be retrieved with `GET /api/v1/analytics/anomalies/{run_id}`. Each facility/resource/unit group requires at least 30 measured observations. Runs are limited to 50,000 records and simulated data is excluded. The result includes Isolation Forest scores, robust deviation scores, severity, and a non-causal explanation.


`POST /api/v1/imports/consumption`

Headers: `Authorization: Bearer <access_token>`, `X-Organization-ID: <organization_uuid>`

Multipart field: `file`

`GET /api/v1/imports/consumption?facility_id=plant-1&resource_type=electricity&limit=100&offset=0`

Headers: same authentication and organization headers.

`GET /api/v1/analytics/summary`

Returns measured record count, distinct facility count, latest observation timestamp, and consumption totals grouped by resource type **and unit**. Different units are never silently added together.

`GET /api/v1/analytics/trend?resource_type=electricity&start_date=2026-01-01&end_date=2026-01-31`

Returns daily persisted consumption totals. Mixed units in the selected range return HTTP 409 rather than an invalid combined chart.

## Database migrations and local verification

Run from the `backend` directory:

```powershell
alembic upgrade head
pytest
```

Use a unique JWT secret and PostgreSQL for production. The production configuration rejects the development JWT secret and SQLite. Before public deployment, add email verification, login/register rate limiting, password reset, refresh-token/session revocation, audit logging, and monitoring.
