# Operational Data Exports

The Reports workspace exports organization-scoped consumption records as CSV. It uses the authenticated `GET /api/v1/imports/consumption` endpoint and pages through records in batches of at most 1,000, with a client-side cap of 50,000 rows per export.

Optional filters:
- `resource_type`: electricity, water, or fuel
- `start_date`: inclusive UTC calendar date
- `end_date`: inclusive UTC calendar date
- `facility_id`: exact facility identifier
- `limit` and `offset`: pagination controls

The API enforces organization membership on every request. Date ranges are limited to 367 calendar days when both endpoints are supplied. The CSV includes source record IDs and provenance labels so imported, user-entered, and any explicitly simulated rows remain distinguishable.

For exports beyond 50,000 rows, narrow the time range or resource filter. The current export does not include user credentials, tokens, or other authentication data.
