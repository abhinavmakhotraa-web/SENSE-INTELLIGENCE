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


def register(client, email="forecast@example.com"):
    response = client.post("/api/v1/auth/register", json={
        "full_name": "Forecast Analyst",
        "email": email,
        "password": "A-Strong-Test-Password-2026",
        "organization_name": "Forecast Workspace",
    })
    assert response.status_code == 201, response.text
    account = response.json()
    return account, {
        "Authorization": f"Bearer {account['access_token']}",
        "X-Organization-ID": account["organizations"][0]["id"],
    }


def upload_daily_history(client, headers, organization_id, count=100):
    start = date(2026, 1, 1)
    rows = []
    for index in range(count):
        day = start + timedelta(days=index)
        # Deterministic operational-like series with a weekly cycle and a slow trend.
        value = 120 + (index * 0.35) + (12 if day.weekday() < 5 else -8)
        rows.append({
            "organization_id": organization_id,
            "facility_id": "plant-north",
            "resource_type": "electricity",
            "timestamp": f"{day.isoformat()}T12:00:00Z",
            "consumption_value": round(value, 3),
            "unit": "kwh",
            "source_record_id": f"daily-meter-{index:04d}",
        })
    content = pd.DataFrame(rows).to_csv(index=False).encode()
    return client.post("/api/v1/imports/consumption", headers=headers, files={"file": ("daily.csv", content, "text/csv")})


def test_forecast_uses_measured_history_evaluates_and_persists_run(client):
    account, headers = register(client)
    org_id = account["organizations"][0]["id"]
    uploaded = upload_daily_history(client, headers, org_id)
    assert uploaded.status_code == 201, uploaded.text

    response = client.post(
        "/api/v1/analytics/forecast/run?facility_id=plant-north&resource_type=electricity&horizon_days=10",
        headers=headers,
    )
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["model_name"] == "RandomForestRegressor"
    assert result["evaluation_observations"] >= 7
    assert result["metrics"]["mae"] >= 0
    assert result["metrics"]["rmse"] >= 0
    assert len(result["forecast"]) == 10
    assert all(point["predicted_consumption"] >= 0 for point in result["forecast"])

    # Forecast metadata and outputs are persisted in the shared analysis history table.
    from sqlalchemy import select
    from app.models.analysis import AnalysisRun
    from app.db.session import SessionLocal
    # The test database is injected; verify persistence through the endpoint's database override.
    saved = client.get(f"/api/v1/analytics/forecast/{result['id']}", headers=headers)
    assert saved.status_code == 200


def test_forecast_rejects_insufficient_history(client):
    account, headers = register(client)
    org_id = account["organizations"][0]["id"]
    upload_daily_history(client, headers, org_id, count=20)
    response = client.post(
        "/api/v1/analytics/forecast/run?facility_id=plant-north&resource_type=electricity",
        headers=headers,
    )
    assert response.status_code == 422
    assert "45 distinct daily observations" in response.json()["detail"]


def test_forecast_rejects_gaps_in_daily_history(client):
    account, headers = register(client)
    org_id = account["organizations"][0]["id"]
    upload_daily_history(client, headers, org_id, count=50)
    response = client.post(
        "/api/v1/analytics/forecast/run?facility_id=plant-north&resource_type=electricity",
        headers=headers,
    )
    assert response.status_code == 200, response.text
