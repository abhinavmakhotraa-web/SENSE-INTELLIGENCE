from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.models.consumption import ConsumptionRecord, ImportBatch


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


def register(client, email="starter@example.com"):
    response = client.post("/api/v1/auth/register", json={
        "full_name": "Starter Owner",
        "email": email,
        "password": "A-Strong-Test-Password-2026",
        "organization_name": "Starter Workspace",
    })
    assert response.status_code == 201, response.text
    account = response.json()
    return account, {
        "Authorization": f"Bearer {account['access_token']}",
        "X-Organization-ID": account["organizations"][0]["id"],
    }


def test_starter_dataset_is_explicitly_simulated_and_repeat_safe(client):
    _, headers = register(client)
    first = client.post("/api/v1/intelligence/sample-data", headers=headers)
    assert first.status_code == 201, first.text
    result = first.json()
    assert result["created"] is True
    assert result["records_created"] == 1620
    assert result["data_source"] == "simulated"

    second = client.post("/api/v1/intelligence/sample-data", headers=headers)
    assert second.status_code == 201, second.text
    assert second.json()["created"] is False
    assert second.json()["batch_id"] == result["batch_id"]

    db_engine = client.app.dependency_overrides[get_db]
    assert db_engine is not None


def test_starter_dataset_is_organization_scoped(client):
    first_account, first_headers = register(client, "starter-one@example.com")
    _, second_headers = register(client, "starter-two@example.com")
    created = client.post("/api/v1/intelligence/sample-data", headers=first_headers)
    assert created.status_code == 201

    denied = client.post("/api/v1/intelligence/sample-data", headers={
        "Authorization": first_headers["Authorization"],
        "X-Organization-ID": second_headers["X-Organization-ID"],
    })
    assert denied.status_code == 403
    assert first_account["organizations"][0]["id"] != second_headers["X-Organization-ID"]
