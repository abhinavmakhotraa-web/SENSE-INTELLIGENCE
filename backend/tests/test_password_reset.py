from urllib.parse import urlparse, parse_qs

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.api import auth as auth_api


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
        "full_name": "Recovery User",
        "email": "recovery@example.com",
        "password": "Original-Strong-Password-2026",
        "organization_name": "Recovery Workspace",
    })
    assert response.status_code == 201, response.text


def test_password_reset_is_one_time_and_changes_password(client, monkeypatch):
    register(client)
    monkeypatch.setattr(settings, "brevo_api_key", "test-brevo-key")
    monkeypatch.setattr(settings, "frontend_url", "https://example.test")
    captured = {}

    def fake_send(*, recipient, full_name, reset_url):
        captured["recipient"] = recipient
        captured["url"] = reset_url

    monkeypatch.setattr(auth_api, "send_password_reset_email", fake_send)
    requested = client.post("/api/v1/auth/password-reset/request", json={"email": "RECOVERY@example.com"})
    assert requested.status_code == 200
    assert requested.json()["message"].startswith("If an account exists")
    assert captured["recipient"] == "recovery@example.com"

    token = parse_qs(urlparse(captured["url"]).query)["token"][0]
    changed = client.post("/api/v1/auth/password-reset/confirm", json={
        "token": token,
        "new_password": "New-Strong-Password-2026",
    })
    assert changed.status_code == 200, changed.text

    login = client.post("/api/v1/auth/login", json={
        "email": "recovery@example.com",
        "password": "New-Strong-Password-2026",
    })
    assert login.status_code == 200
    old_login = client.post("/api/v1/auth/login", json={
        "email": "recovery@example.com",
        "password": "Original-Strong-Password-2026",
    })
    assert old_login.status_code == 401

    reused = client.post("/api/v1/auth/password-reset/confirm", json={
        "token": token,
        "new_password": "Another-Strong-Password-2026",
    })
    assert reused.status_code == 400


def test_password_reset_request_does_not_reveal_unknown_accounts(client, monkeypatch):
    monkeypatch.setattr(settings, "brevo_api_key", "")
    response = client.post("/api/v1/auth/password-reset/request", json={"email": "missing@example.com"})
    assert response.status_code == 200
    assert response.json()["message"].startswith("If an account exists")


def test_password_reset_delivery_failure_is_logged_and_does_not_leave_a_valid_token(client, monkeypatch, caplog):
    from app.services.email import EmailDeliveryError
    from app.models.identity import EmailVerificationToken
    from sqlalchemy import select

    register(client)
    monkeypatch.setattr(settings, "brevo_api_key", "test-brevo-key")

    def fail_send(*, recipient, full_name, reset_url):
        raise EmailDeliveryError("Brevo rejected the sender identity.")

    monkeypatch.setattr(auth_api, "send_password_reset_email", fail_send)
    with caplog.at_level("ERROR"):
        response = client.post("/api/v1/auth/password-reset/request", json={"email": "recovery@example.com"})
    assert response.status_code == 200
    assert "Password reset email delivery failed" in caplog.text

    # Failed delivery invalidates the token so an undelivered link cannot be used.
    db_override = app.dependency_overrides[get_db]
    generator = db_override()
    db = next(generator)
    try:
        assert db.scalar(select(EmailVerificationToken.id)) is None
    finally:
        generator.close()
