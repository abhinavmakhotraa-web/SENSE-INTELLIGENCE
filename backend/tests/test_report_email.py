import base64

import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.api import reports as reports_api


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
        "full_name": "Report Owner",
        "email": "report-owner@example.com",
        "password": "A-Strong-Test-Password-2026",
        "organization_name": "Report Workspace",
    })
    assert response.status_code == 201, response.text
    account = response.json()
    headers = {
        "Authorization": f"Bearer {account['access_token']}",
        "X-Organization-ID": account["organizations"][0]["id"],
    }
    return account, headers


def test_email_report_sends_measured_csv_only_to_org_member(client, monkeypatch):
    account, headers = register(client)
    org_id = account["organizations"][0]["id"]
    csv = pd.DataFrame([{
        "organization_id": org_id,
        "facility_id": "plant-a",
        "resource_type": "electricity",
        "timestamp": "2026-01-10T12:00:00Z",
        "consumption_value": 100,
        "unit": "kwh",
        "source_record_id": "report-row-1",
    }]).to_csv(index=False).encode()
    uploaded = client.post(
        "/api/v1/imports/consumption",
        headers=headers,
        files={"file": ("measured.csv", csv, "text/csv")},
    )
    assert uploaded.status_code == 201, uploaded.text

    captured = {}

    def fake_send(**kwargs):
        captured.update(kwargs)

    monkeypatch.setattr(reports_api, "send_transactional_email", fake_send)
    response = client.post("/api/v1/reports/email", headers=headers, json={
        "recipient_user_id": account["user_id"],
        "start_date": "2026-01-01",
        "end_date": "2026-01-31",
        "resource_type": "electricity",
    })
    assert response.status_code == 200, response.text
    assert response.json()["record_count"] == 1
    assert captured["recipient"] == "report-owner@example.com"
    attachment = captured["attachments"][0]
    decoded = base64.b64decode(attachment["content"]).decode("utf-8-sig")
    assert "report-row-1" in decoded
    assert "simulated" not in decoded


def test_email_report_rejects_non_member_recipient(client):
    _, headers = register(client)
    response = client.post("/api/v1/reports/email", headers=headers, json={
        "recipient_user_id": "00000000-0000-0000-0000-000000000000",
    })
    assert response.status_code == 404
