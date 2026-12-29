import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.session import get_db
from app.main import app


@pytest.fixture()
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    testing_session = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = testing_session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def register(client):
    response = client.post("/api/v1/auth/register", json={
        "full_name": "Analytics Owner",
        "email": "analytics@example.com",
        "password": "A-Strong-Test-Password-2026",
        "organization_name": "Analytics Workspace",
    })
    assert response.status_code == 201, response.text
    account = response.json()
    return account, {
        "Authorization": f"Bearer {account['access_token']}",
        "X-Organization-ID": account["organizations"][0]["id"],
    }


def upload(client, headers, organization_id, rows):
    content = pd.DataFrame(rows).to_csv(index=False).encode()
    return client.post(
        "/api/v1/imports/consumption",
        headers=headers,
        files={"file": ("records.csv", content, "text/csv")},
    )


def row(org_id, record_id, resource="electricity", value=10, unit="kwh", day="2026-01-01"):
    return {
        "organization_id": org_id, "facility_id": "plant-a", "resource_type": resource,
        "timestamp": f"{day}T10:00:00Z", "consumption_value": value, "unit": unit,
        "source_record_id": record_id,
    }


def test_summary_uses_persisted_real_data_only(client):
    account, headers = register(client)
    org_id = account["organizations"][0]["id"]
    result = client.get("/api/v1/analytics/summary", headers=headers)
    assert result.status_code == 200
    assert result.json()["data_status"] == "empty"
    uploaded = upload(client, headers, org_id, [
        row(org_id, "e-1", value=10), row(org_id, "e-2", value=12, day="2026-01-02"),
        row(org_id, "w-1", resource="water", value=5, unit="m3"),
    ])
    assert uploaded.status_code == 201, uploaded.text
    result = client.get("/api/v1/analytics/summary", headers=headers)
    payload = result.json()
    assert payload["data_status"] == "ready"
    assert payload["record_count"] == 3
    assert payload["facility_count"] == 1
    electricity = next(item for item in payload["resources"] if item["resource_type"] == "electricity")
    assert electricity["total_consumption"] == 22
    assert electricity["unit"] == "kwh"


def test_trend_is_scoped_and_uses_database_records(client):
    account, headers = register(client)
    org_id = account["organizations"][0]["id"]
    upload(client, headers, org_id, [row(org_id, "e-1", value=14), row(org_id, "e-2", value=18, day="2026-01-02")])
    response = client.get(
        "/api/v1/analytics/trend?resource_type=electricity&start_date=2026-01-01&end_date=2026-01-02",
        headers=headers,
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["unit"] == "kwh"
    assert [point["total_consumption"] for point in payload["points"]] == [14, 18]


def test_trend_rejects_mixed_units_instead_of_summing_incompatible_values(client):
    account, headers = register(client)
    org_id = account["organizations"][0]["id"]
    upload(client, headers, org_id, [
        row(org_id, "e-1", value=10, unit="kwh"),
        row(org_id, "e-2", value=1, unit="mwh", day="2026-01-02"),
    ])
    response = client.get(
        "/api/v1/analytics/trend?resource_type=electricity&start_date=2026-01-01&end_date=2026-01-02",
        headers=headers,
    )
    assert response.status_code == 409


def test_resource_intensity_uses_production_normalized_measured_records(client):
    account, headers = register(client)
    org_id = account["organizations"][0]["id"]
    records = [
        {**row(org_id, "e-1", value=20), "department": "Assembly", "production_volume": 10, "production_unit": "units"},
        {**row(org_id, "e-2", value=30, day="2026-01-02"), "department": "Assembly", "production_volume": 15, "production_unit": "units"},
        {**row(org_id, "e-3", value=99, day="2026-01-03"), "department": "Assembly"},
        {**row(org_id, "e-4", value=12, day="2026-01-04"), "department": "Packaging", "production_volume": 4, "production_unit": "units"},
    ]
    imported = upload(client, headers, org_id, records)
    assert imported.status_code == 201, imported.text

    response = client.get(
        "/api/v1/analytics/resource-intensity?start_date=2026-01-01&end_date=2026-01-04&resource_type=electricity",
        headers=headers,
    )
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["measured_records_only"] is True
    assert payload["excluded_records_without_production"] == 1
    assembly = next(item for item in payload["items"] if item["department"] == "Assembly")
    assert assembly["total_consumption"] == 50
    assert assembly["total_production"] == 25
    assert assembly["consumption_per_production_unit"] == 2
    assert assembly["record_count"] == 2


def test_resource_intensity_rejects_invalid_date_range(client):
    account, headers = register(client)
    response = client.get(
        "/api/v1/analytics/resource-intensity?start_date=2026-02-02&end_date=2026-02-01",
        headers=headers,
    )
    assert response.status_code == 422
