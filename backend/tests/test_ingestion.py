import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models.consumption import ConsumptionRecord, ImportBatch
from app.models.identity import Organization, OrganizationMembership, User


@pytest.fixture()
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def make_csv(rows: list[dict]) -> bytes:
    return pd.DataFrame(rows).to_csv(index=False).encode()


def valid_row(organization_id: str, **overrides):
    row = {
        "organization_id": organization_id, "facility_id": "plant-1", "department": "assembly",
        "resource_type": "electricity", "timestamp": "2026-01-01T10:00:00Z",
        "consumption_value": 12.5, "unit": "kwh", "source_record_id": "meter-001",
        "production_volume": 20, "production_unit": "units",
    }
    row.update(overrides)
    return row


def register(client: TestClient, email: str = "owner@example.com") -> dict:
    response = client.post("/api/v1/auth/register", json={
        "full_name": "Workspace Owner",
        "email": email,
        "password": "A-Strong-Test-Password-2026",
        "organization_name": "Northstar Manufacturing",
    })
    assert response.status_code == 201, response.text
    return response.json()


def auth_headers(account: dict, organization_id: str | None = None) -> dict:
    org_id = organization_id or account["organizations"][0]["id"]
    return {
        "Authorization": f"Bearer {account['access_token']}",
        "X-Organization-ID": org_id,
    }


def test_production_registration_requires_one_time_email_verification(client, monkeypatch):
    from urllib.parse import parse_qs, urlparse

    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "public_registration_enabled", True)
    delivered = {}
    monkeypatch.setattr(
        "app.api.auth.send_verification_email",
        lambda recipient, verification_url: delivered.update(recipient=recipient, url=verification_url),
    )
    payload = {
        "full_name": "Production User",
        "email": "prod@example.com",
        "password": "A-Strong-Test-Password-2026",
        "organization_name": "Production Workspace",
    }
    registered = client.post("/api/v1/auth/register", json=payload)
    assert registered.status_code == 201, registered.text
    assert registered.json()["email"] == "prod@example.com"
    assert "access_token" not in registered.json()
    assert delivered["recipient"] == "prod@example.com"

    blocked_login = client.post("/api/v1/auth/login", json={
        "email": payload["email"], "password": payload["password"],
    })
    assert blocked_login.status_code == 403

    token = parse_qs(urlparse(delivered["url"]).query)["token"][0]
    verified = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert verified.status_code == 200
    assert "verified" in verified.json()["message"].lower()

    login = client.post("/api/v1/auth/login", json={
        "email": payload["email"], "password": payload["password"],
    })
    assert login.status_code == 200
    replay = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert replay.status_code == 400


def test_production_registration_can_resend_verification(client, monkeypatch):
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "public_registration_enabled", True)
    monkeypatch.setattr(
        "app.api.auth.send_verification_email",
        lambda recipient, verification_url: None,
    )
    payload = {
        "full_name": "Pending User",
        "email": "pending@example.com",
        "password": "A-Strong-Test-Password-2026",
        "organization_name": "Pending Workspace",
    }
    registered = client.post("/api/v1/auth/register", json=payload)
    assert registered.status_code == 201
    resent = client.post("/api/v1/auth/resend-verification", json={"email": payload["email"]})
    assert resent.status_code == 200
    assert "if an unverified account exists" in resent.json()["message"].lower()


def test_registration_and_login_issue_authenticated_tokens(client):
    account = register(client)
    assert account["organizations"][0]["role"] == "owner"
    response = client.post("/api/v1/auth/login", json={
        "email": "OWNER@example.com",
        "password": "A-Strong-Test-Password-2026",
    })
    assert response.status_code == 200
    assert response.json()["token_type"] == "bearer"
    profile = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {response.json()['access_token']}"})
    assert profile.status_code == 200
    assert profile.json()["email"] == "owner@example.com"


def test_import_persists_uploaded_rows_and_provenance(client):
    account = register(client)
    organization_id = account["organizations"][0]["id"]
    response = client.post(
        "/api/v1/imports/consumption",
        headers=auth_headers(account),
        files={"file": ("usage.csv", make_csv([valid_row(organization_id)]), "text/csv")},
    )
    assert response.status_code == 201, response.text
    payload = response.json()
    assert payload["accepted_rows"] == 1
    assert payload["rejected_rows"] == 0
    assert payload["data_source"] == "uploaded"
    assert payload["status"] == "accepted"
    rows = client.get("/api/v1/imports/consumption", headers=auth_headers(account))
    assert rows.status_code == 200
    assert len(rows.json()) == 1
    assert rows.json()[0]["consumption_value"] == 12.5


def test_import_rejects_rows_claiming_another_organization(client):
    account = register(client)
    response = client.post(
        "/api/v1/imports/consumption",
        headers=auth_headers(account),
        files={"file": ("usage.csv", make_csv([valid_row("00000000-0000-0000-0000-000000000000")]), "text/csv")},
    )
    assert response.status_code == 201
    assert response.json()["accepted_rows"] == 0
    assert response.json()["rejected_rows"] == 1


def test_duplicate_source_record_is_rejected(client):
    account = register(client)
    organization_id = account["organizations"][0]["id"]
    response = client.post(
        "/api/v1/imports/consumption",
        headers=auth_headers(account),
        files={"file": ("usage.csv", make_csv([
            valid_row(organization_id),
            valid_row(organization_id, source_record_id="meter-001"),
        ]), "text/csv")},
    )
    assert response.status_code == 201
    assert response.json()["accepted_rows"] == 1
    assert response.json()["rejected_rows"] == 1


def test_import_requires_login(client):
    response = client.post(
        "/api/v1/imports/consumption",
        headers={"X-Organization-ID": "00000000-0000-0000-0000-000000000000"},
        files={"file": ("usage.csv", make_csv([valid_row("00000000-0000-0000-0000-000000000000")]), "text/csv")},
    )
    assert response.status_code == 401


def test_user_cannot_read_another_organizations_data(client):
    first = register(client, "first@example.com")
    second = register(client, "second@example.com")
    response = client.get(
        "/api/v1/imports/consumption",
        headers=auth_headers(first, second["organizations"][0]["id"]),
    )
    assert response.status_code == 403


def test_non_finite_consumption_is_rejected(client):
    account = register(client)
    organization_id = account["organizations"][0]["id"]
    response = client.post(
        "/api/v1/imports/consumption",
        headers=auth_headers(account),
        files={"file": ("usage.csv", make_csv([valid_row(organization_id, consumption_value=float("inf"))]), "text/csv")},
    )
    assert response.status_code == 201
    assert response.json()["accepted_rows"] == 0
    assert response.json()["rejected_rows"] == 1
    assert "finite" in response.json()["issues"][0]["message"]


def test_invalid_row_does_not_reserve_a_source_identifier(client):
    account = register(client)
    organization_id = account["organizations"][0]["id"]
    response = client.post(
        "/api/v1/imports/consumption",
        headers=auth_headers(account),
        files={"file": ("usage.csv", make_csv([
            valid_row(organization_id, unit="gallons"),
            valid_row(organization_id, source_record_id="meter-001"),
        ]), "text/csv")},
    )
    assert response.status_code == 201
    assert response.json()["accepted_rows"] == 1
    assert response.json()["rejected_rows"] == 1


def test_consumption_records_support_date_filtered_pagination(client):
    account = register(client)
    organization_id = account["organizations"][0]["id"]
    rows = [
        valid_row(organization_id, timestamp="2026-04-01T10:00:00Z", source_record_id="meter-apr-01"),
        valid_row(organization_id, timestamp="2026-04-02T10:00:00Z", source_record_id="meter-apr-02"),
        valid_row(organization_id, timestamp="2026-04-03T10:00:00Z", source_record_id="meter-apr-03"),
    ]
    imported = client.post(
        "/api/v1/imports/consumption",
        headers=auth_headers(account),
        files={"file": ("usage.csv", make_csv(rows), "text/csv")},
    )
    assert imported.status_code == 201
    response = client.get(
        "/api/v1/imports/consumption?start_date=2026-04-02&end_date=2026-04-03&limit=1&offset=0",
        headers=auth_headers(account),
    )
    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["source_record_id"] == "meter-apr-03"


def test_consumption_export_rejects_invalid_date_range(client):
    account = register(client)
    response = client.get(
        "/api/v1/imports/consumption?start_date=2026-04-03&end_date=2026-04-01",
        headers=auth_headers(account),
    )
    assert response.status_code == 422
