# Operational data import contract

SENSE INTELLIGENCE stores normalized operational observations. Import files must contain one observation per row and use UTF-8 CSV or Excel (.xlsx/.xlsm).

## Required columns

| Column | Meaning | Validation |
| --- | --- | --- |
| organization_id | Workspace identifier | Must match the workspace header |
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

## Provenance and import behavior

- Uploaded records are tagged `uploaded`; this provenance is stored with each observation.
- The importer never converts simulated records into measured records.
- Each import creates an import-batch record with source filename, row counts, status, and timestamp.
- Invalid rows are rejected with row-level reasons. Valid rows in the same file may be accepted; the response reports both counts.
- Duplicate source identifiers are rejected. Re-importing an already stored source identifier is not silently overwritten.
- Imports are limited to 15 MB and 100,000 rows per file.
- Reads and writes are scoped by organization identifier. The current shared ingestion key is for controlled development/service-to-service use only. Before production multi-user deployment, replace it with authenticated user identity, verified organization membership, and role-based permissions.

## API

Set `INGESTION_API_KEY` in the backend environment. Do not commit secrets or expose this key in browser code.

`POST /api/v1/imports/consumption`

Headers: `X-Ingestion-Key`, `X-Organization-ID`

Multipart field: `file`

`GET /api/v1/imports/consumption?facility_id=plant-1&resource_type=electricity&limit=100&offset=0`

Headers: `X-Ingestion-Key`, `X-Organization-ID`

`GET /api/v1/imports/{batch_id}`

Headers: `X-Ingestion-Key`, `X-Organization-ID`

## Migration and verification

Run migrations from the `backend` directory:

```powershell
alembic upgrade head
pytest
```

Do not use illustrative preview figures as operational measurements. The production dashboard must be populated from persisted records and show an explicit empty state when no measured data exists.
