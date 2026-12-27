from io import BytesIO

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


@pytest.fixture()
def client(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    TestingSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    monkeypatch.setattr(settings, "ingestion_api_key", "test-secret")
    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def make_csv(rows: list[dict]) -> bytes:
    return pd.DataFrame(rows).to_csv(index=False).encode()


def valid_row(**overrides):
    row = {
        "organization_id": "org-1", "facility_id": "plant-1", "department": "assembly",
        "resource_type": "electricity", "timestamp": "2026-01-01T10:00:00Z",
        "consumption_value": 12.5, "unit": "kwh", "source_record_id": "meter-001",
        "production_volume": 20, "production_unit": "units",
    }
    row.update(overrides)
    return row


def test_import_persists_real_uploaded_rows_and_provenance(client):
    response = client.post(
        "/api/v1/imports/consumption",
        headers={"X-Organization-ID": "org-1", "X-Ingestion-Key": "test-secret"},
        files={"file": ("usage.csv", make_csv([valid_row()]), "text/csv")},
    )
    assert response.status_code == 201
    payload = response.json()
    assert payload["accepted_rows"] == 1
    assert payload["rejected_rows"] == 0
    assert payload["data_source"] == "uploaded"
    assert payload["status"] == "accepted"


def test_import_rejects_rows_for_another_organization(client):
    response = client.post(
        "/api/v1/imports/consumption",
        headers={"X-Organization-ID": "org-1", "X-Ingestion-Key": "test-secret"},
        files={"file": ("usage.csv", make_csv([valid_row(organization_id="org-2")]), "text/csv")},
    )
    assert response.status_code == 201
    assert response.json()["accepted_rows"] == 0
    assert response.json()["rejected_rows"] == 1


def test_duplicate_source_record_is_rejected(client):
    response = client.post(
        "/api/v1/imports/consumption",
        headers={"X-Organization-ID": "org-1", "X-Ingestion-Key": "test-secret"},
        files={"file": ("usage.csv", make_csv([valid_row(), valid_row(source_record_id="meter-001")]), "text/csv")},
    )
    assert response.status_code == 201
    assert response.json()["accepted_rows"] == 1
    assert response.json()["rejected_rows"] == 1


def test_upload_requires_ingestion_key(client):
    response = client.post(
        "/api/v1/imports/consumption",
        headers={"X-Organization-ID": "org-1"},
        files={"file": ("usage.csv", make_csv([valid_row()]), "text/csv")},
    )
    assert response.status_code == 401
