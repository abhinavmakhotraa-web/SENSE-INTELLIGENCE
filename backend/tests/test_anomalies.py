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


def register(client, email="anomaly@example.com"):
    response = client.post("/api/v1/auth/register", json={
        "full_name": "Anomaly Analyst",
        "email": email,
        "password": "A-Strong-Test-Password-2026",
        "organization_name": "Anomaly Workspace",
    })
    assert response.status_code == 201, response.text
    account = response.json()
    return account, {
        "Authorization": f"Bearer {account['access_token']}",
        "X-Organization-ID": account["organizations"][0]["id"],
    }


def upload(client, headers, organization_id, values):
    rows = []
    for index, value in enumerate(values):
        rows.append({
            "organization_id": organization_id,
            "facility_id": "plant-a",
            "resource_type": "electricity",
            "timestamp": f"2026-02-{(index % 28) + 1:02d}T{index % 24:02d}:00:00Z",
            "consumption_value": value,
            "unit": "kwh",
            "source_record_id": f"meter-{index:04d}",
        })
    content = pd.DataFrame(rows).to_csv(index=False).encode()
    return client.post("/api/v1/imports/consumption", headers=headers, files={"file": ("meter.csv", content, "text/csv")})


def test_anomaly_detection_runs_only_after_minimum_real_history(client):
    account, headers = register(client)
    org_id = account["organizations"][0]["id"]
    uploaded = upload(client, headers, org_id, [10, 11, 9, 10, 12, 10, 11, 10])
    assert uploaded.status_code == 201, uploaded.text
    response = client.post("/api/v1/analytics/anomalies/run", headers=headers)
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["status"] == "insufficient_data"
    assert payload["total_records"] == 8
    assert payload["anomalies_found"] == 0


def test_isolation_forest_flags_a_large_unusual_measurement_and_persists_run(client):
    account, headers = register(client)
    org_id = account["organizations"][0]["id"]
    values = [10 + ((index % 5) - 2) * 0.2 for index in range(79)] + [250]
    uploaded = upload(client, headers, org_id, values)
    assert uploaded.status_code == 201, uploaded.text
    response = client.post("/api/v1/analytics/anomalies/run?contamination=0.03", headers=headers)
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["status"] == "completed"
    assert payload["model_name"] == "IsolationForest"
    assert payload["groups_evaluated"] == 1
    assert payload["anomalies_found"] >= 1
    assert any(item["observed_value"] == 250 for item in payload["findings"])
    assert all("not proof" in item["explanation"] for item in payload["findings"])

    saved = client.get("/api/v1/analytics/anomalies/" + payload["id"], headers=headers)
    assert saved.status_code == 200
    assert saved.json()["anomalies_found"] == payload["anomalies_found"]


def test_anomaly_analysis_cannot_be_read_across_organizations(client):
    first, first_headers = register(client, "first-anomaly@example.com")
    second, _ = register(client, "second-anomaly@example.com")
    response = client.get(
        "/api/v1/analytics/anomalies/nonexistent-run",
        headers={
            "Authorization": first_headers["Authorization"],
            "X-Organization-ID": second["organizations"][0]["id"],
        },
    )
    assert response.status_code == 403
