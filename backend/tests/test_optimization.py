from datetime import date, timedelta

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


def register(client, email="optimization@example.com"):
    response = client.post("/api/v1/auth/register", json={
        "full_name": "Operations Analyst",
        "email": email,
        "password": "A-Strong-Test-Password-2026",
        "organization_name": "Operations Workspace",
    })
    assert response.status_code == 201, response.text
    account = response.json()
    return account, {
        "Authorization": f"Bearer {account['access_token']}",
        "X-Organization-ID": account["organizations"][0]["id"],
    }


def upload_history(client, headers, organization_id, days=14):
    start = date(2026, 3, 1)
    rows = [{
        "organization_id": organization_id,
        "facility_id": "plant-east",
        "resource_type": "water",
        "timestamp": f"{(start + timedelta(days=index)).isoformat()}T10:00:00Z",
        "consumption_value": 100 + index,
        "unit": "m3",
        "source_record_id": f"water-meter-{index:04d}",
    } for index in range(days)]
    content = pd.DataFrame(rows).to_csv(index=False).encode()
    return client.post("/api/v1/imports/consumption", headers=headers, files={"file": ("water.csv", content, "text/csv")})


def test_scenario_uses_real_measurements_and_persists_assumptions(client):
    account, headers = register(client)
    org_id = account["organizations"][0]["id"]
    assert upload_history(client, headers, org_id).status_code == 201
    response = client.post("/api/v1/analytics/optimization/scenario", headers=headers, json={
        "facility_id": "plant-east",
        "resource_type": "water",
        "start_date": "2026-03-01",
        "end_date": "2026-03-14",
        "target_reduction_pct": 5,
        "unit_cost": 42.5,
        "currency_code": "inr",
    })
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["baseline_consumption"] == sum(100 + index for index in range(14))
    assert result["estimated_consumption_reduction"] == pytest.approx(result["baseline_consumption"] * 0.05)
    assert result["estimated_cost_saving"] == pytest.approx(result["estimated_consumption_reduction"] * 42.5)
    assert result["status"] == "scenario_only"
    saved = client.get(f"/api/v1/analytics/optimization/scenario/{result['id']}", headers=headers)
    assert saved.status_code == 200
    assert saved.json()["assumptions"] == result["assumptions"]


def test_scenario_requires_a_minimum_measured_baseline(client):
    account, headers = register(client)
    org_id = account["organizations"][0]["id"]
    upload_history(client, headers, org_id, days=5)
    response = client.post("/api/v1/analytics/optimization/scenario", headers=headers, json={
        "facility_id": "plant-east",
        "resource_type": "water",
        "start_date": "2026-03-01",
        "end_date": "2026-03-05",
        "target_reduction_pct": 5,
    })
    assert response.status_code == 422
    assert "At least 7 days" in response.json()["detail"]


def test_scenario_rejects_currency_without_unit_cost(client):
    account, headers = register(client)
    org_id = account["organizations"][0]["id"]
    upload_history(client, headers, org_id)
    response = client.post("/api/v1/analytics/optimization/scenario", headers=headers, json={
        "facility_id": "plant-east",
        "resource_type": "water",
        "start_date": "2026-03-01",
        "end_date": "2026-03-14",
        "target_reduction_pct": 5,
        "currency_code": "INR",
    })
    assert response.status_code == 422


def test_savings_verification_compares_post_period_measured_records(client):
    account, headers = register(client, email="savings@example.com")
    org_id = account["organizations"][0]["id"]
    assert upload_history(client, headers, org_id, days=14).status_code == 201
    scenario_response = client.post("/api/v1/analytics/optimization/scenario", headers=headers, json={
        "facility_id": "plant-east", "resource_type": "water",
        "start_date": "2026-03-01", "end_date": "2026-03-14",
        "target_reduction_pct": 5, "unit_cost": 2, "currency_code": "INR",
    })
    assert scenario_response.status_code == 200, scenario_response.text
    scenario_id = scenario_response.json()["id"]
    followup = [{
        "organization_id": org_id, "facility_id": "plant-east", "resource_type": "water",
        "timestamp": f"2026-03-{day:02d}T10:00:00Z", "consumption_value": 80,
        "unit": "m3", "source_record_id": f"followup-{day:02d}",
    } for day in range(15, 22)]
    content = pd.DataFrame(followup).to_csv(index=False).encode()
    imported = client.post("/api/v1/imports/consumption", headers=headers, files={"file": ("followup.csv", content, "text/csv")})
    assert imported.status_code == 201, imported.text
    verified = client.post("/api/v1/intelligence/savings/verify", headers=headers, json={
        "scenario_id": scenario_id, "start_date": "2026-03-15", "end_date": "2026-03-21",
    })
    assert verified.status_code == 200, verified.text
    result = verified.json()
    assert result["actual_consumption"] == 560
    assert result["baseline_expected_consumption"] == pytest.approx(sum(100 + i for i in range(14)) / 14 * 7)
    assert result["measured_difference_vs_baseline"] > 0
    listed = client.get("/api/v1/intelligence/savings", headers=headers)
    assert listed.status_code == 200
    assert listed.json()["items"][0]["scenario_id"] == scenario_id


def test_scenario_reports_simple_roi_and_payback_from_explicit_inputs(client):
    account, headers = register(client, email="roi@example.com")
    org_id = account["organizations"][0]["id"]
    assert upload_history(client, headers, org_id).status_code == 201
    response = client.post("/api/v1/analytics/optimization/scenario", headers=headers, json={
        "facility_id": "plant-east", "resource_type": "water",
        "start_date": "2026-03-01", "end_date": "2026-03-14",
        "target_reduction_pct": 5, "unit_cost": 42.5, "currency_code": "INR",
        "implementation_cost": 1000,
    })
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["implementation_cost"] == 1000
    assert result["estimated_simple_roi_pct"] == pytest.approx((result["estimated_cost_saving"] - 1000) / 1000 * 100)
    assert result["estimated_payback_days"] == pytest.approx(1000 / result["estimated_cost_saving"] * result["observed_days"])


def test_scenario_requires_unit_cost_for_roi_estimate(client):
    account, headers = register(client, email="roi-validation@example.com")
    org_id = account["organizations"][0]["id"]
    assert upload_history(client, headers, org_id).status_code == 201
    response = client.post("/api/v1/analytics/optimization/scenario", headers=headers, json={
        "facility_id": "plant-east", "resource_type": "water",
        "start_date": "2026-03-01", "end_date": "2026-03-14",
        "target_reduction_pct": 5, "implementation_cost": 1000,
    })
    assert response.status_code == 422
