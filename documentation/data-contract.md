# Industrial Data Contract — Initial Version

The ingestion layer will normalize uploaded and user-entered records into a consistent long-form resource table.

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| timestamp | datetime | Yes | Observation time with timezone policy documented per dataset |
| organization_id | UUID | Yes | Tenant boundary assigned by the server |
| facility_id | UUID | Yes | Facility/site identifier |
| department | string | Yes | Production, manufacturing, packaging, storage, processing, administration, or configured department |
| resource_type | enum | Yes | electricity, water, or fuel |
| consumption_value | decimal | Yes | Non-negative measured consumption |
| unit | string | Yes | Unit compatible with resource type |
| production_volume | decimal | No | Output quantity for intensity calculations |
| production_unit | string | No | Unit for production volume |
| source_record_id | string | No | Original row identifier when available |
| data_source | enum | Yes | uploaded, user_entered, or simulated |
| imported_at | datetime | Yes | Server-side ingestion timestamp |

## Validation rules

- Reject unknown resource types and incompatible units.
- Reject negative consumption values unless a documented correction/credit convention is explicitly configured.
- Parse timestamps strictly and require a documented timezone assumption when source timestamps are naive.
- Report missing values, duplicate candidates, invalid rows, and accepted rows before final import.
- Never silently overwrite previously imported records.
- Preserve original source files and import metadata according to retention settings.
- Simulated records must retain `data_source=simulated` through all downstream views and exports.

## Analytics readiness

A dataset is not automatically eligible for every model. Each analysis checks minimum history, timestamp continuity, missingness, unit consistency, and required features. Insufficient data must produce a clear readiness explanation rather than fabricated predictions.
