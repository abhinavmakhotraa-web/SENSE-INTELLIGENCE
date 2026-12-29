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


def register(client, email="budget@example.com"):
    response = client.post("/api/v1/auth/register", json={
        "full_name": "Budget Owner",
        "email": email,
        "password": "A-Strong-Test-Password-2026",
        "organization_name": "Budget Workspace",
    })
    assert response.status_code == 201, response.text
    account = response.json()
    return account, {
        "Authorization": f"Bearer {account['access_token']}",
        "X-Organization-ID": account["organizations"][0]["id"],
    }


def test_monthly_budget_compares_measured_actuals_and_cost(client):
    account, headers = register(client)
    org_id = account["organizations"][0]["id"]
    rows = [
        {"organization_id": org_id, "facility_id": "plant-a", "resource_type": "electricity",
         "timestamp": "2026-01-04T10:00:00Z", "consumption_value": 120, "unit": "kwh",
         "source_record_id": "budget-actual-1"},
        {"organization_id": org_id, "facility_id": "plant-a", "resource_type": "electricity",
         "timestamp": "2026-01-20T10:00:00Z", "consumption_value": 80, "unit": "kwh",
         "source_record_id": "budget-actual-2"},
    ]
    csv = pd.DataFrame(rows).to_csv(index=False).encode()
    uploaded = client.post("/api/v1/imports/consumption", headers=headers,
                           files={"file": ("actuals.csv", csv, "text/csv")})
    assert uploaded.status_code == 201, uploaded.text

    created = client.post("/api/v1/intelligence/budgets", headers=headers, json={
        "facility_id": "plant-a", "resource_type": "electricity", "period_start": "2026-01-01",
        "consumption_budget": 250, "consumption_unit": "kwh", "unit_cost": 8.5, "currency_code": "inr",
    })
    assert created.status_code == 201, created.text
    assert created.json()["currency_code"] == "INR"

    response = client.get("/api/v1/intelligence/budgets?start_date=2026-01-01&end_date=2026-01-31",
                          headers=headers)
    assert response.status_code == 200, response.text
    item = response.json()["items"][0]
    assert item["actual_consumption"] == pytest.approx(200)
    assert item["variance_consumption"] == pytest.approx(50)
    assert item["consumption_utilization_pct"] == pytest.approx(80)
    assert item["budget_cost"] == pytest.approx(2125)
    assert item["actual_cost"] == pytest.approx(1700)
    assert item["variance_cost"] == pytest.approx(425)
    assert item["actual_status"] == "measured"


def test_budget_rejects_non_first_day_and_unpaired_cost_currency(client):
    _, headers = register(client)
    invalid_month = client.post("/api/v1/intelligence/budgets", headers=headers, json={
        "facility_id": "plant-a", "resource_type": "water", "period_start": "2026-01-02",
        "consumption_budget": 100, "consumption_unit": "m3",
    })
    assert invalid_month.status_code == 422

    invalid_cost = client.post("/api/v1/intelligence/budgets", headers=headers, json={
        "facility_id": "plant-a", "resource_type": "water", "period_start": "2026-01-01",
        "consumption_budget": 100, "consumption_unit": "m3", "unit_cost": 2,
    })
    assert invalid_cost.status_code == 422


def test_budget_does_not_combine_incompatible_units(client):
    account, headers = register(client)
    org_id = account["organizations"][0]["id"]
    rows = [
        {"organization_id": org_id, "facility_id": "plant-a", "resource_type": "electricity",
         "timestamp": "2026-01-04T10:00:00Z", "consumption_value": 120, "unit": "kwh",
         "source_record_id": "budget-unit-1"},
        {"organization_id": org_id, "facility_id": "plant-a", "resource_type": "electricity",
         "timestamp": "2026-01-20T10:00:00Z", "consumption_value": 1, "unit": "mwh",
         "source_record_id": "budget-unit-2"},
    ]
    csv = pd.DataFrame(rows).to_csv(index=False).encode()
    uploaded = client.post("/api/v1/imports/consumption", headers=headers,
                           files={"file": ("actuals.csv", csv, "text/csv")})
    assert uploaded.status_code == 201, uploaded.text
    client.post("/api/v1/intelligence/budgets", headers=headers, json={
        "facility_id": "plant-a", "resource_type": "electricity", "period_start": "2026-01-01",
        "consumption_budget": 250, "consumption_unit": "kwh",
    })
    response = client.get("/api/v1/intelligence/budgets", headers=headers)
    item = response.json()["items"][0]
    assert item["actual_consumption"] is None
    assert item["actual_status"] == "unit_mismatch"


def test_budget_records_are_organization_scoped(client):
    _, first_headers = register(client, "first-budget@example.com")
    _, second_headers = register(client, "second-budget@example.com")
    created = client.post("/api/v1/intelligence/budgets", headers=first_headers, json={
        "facility_id": "plant-a", "resource_type": "fuel", "period_start": "2026-02-01",
        "consumption_budget": 75, "consumption_unit": "litre",
    })
    assert created.status_code == 201
    response = client.get("/api/v1/intelligence/budgets", headers=second_headers)
    assert response.status_code == 200
    assert response.json()["items"] == []
