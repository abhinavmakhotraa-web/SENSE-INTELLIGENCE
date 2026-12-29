from app.core.config import settings
from app.services import ai_advisor


def test_advisor_uses_deterministic_fallback_when_key_is_not_configured(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "")
    answer, status = ai_advisor.generate_grounded_answer(
        "Which resource is highest?",
        [{"resource_type": "electricity", "unit": "kwh", "total_consumption": 120.0, "record_count": 3}],
    )
    assert answer is None
    assert status == "not_configured"


def test_advisor_sends_only_bounded_evidence_to_gemini(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "test-key")
    monkeypatch.setattr(settings, "gemini_model", "gemini-test-flash")

    captured = {}

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"output_text": "Measured electricity total is 120 kWh."}

    def fake_post(url, **kwargs):
        captured["url"] = url
        captured.update(kwargs)
        return FakeResponse()

    monkeypatch.setattr(ai_advisor.httpx, "post", fake_post)
    answer, status = ai_advisor.generate_grounded_answer(
        "Summarize the measured total.",
        [{"resource_type": "electricity", "unit": "kwh", "total_consumption": 120.0, "record_count": 3}],
    )
    assert status == "configured"
    assert answer == "Measured electricity total is 120 kWh."
    assert captured["headers"] == {"x-goog-api-key": "test-key"}
    assert captured["json"]["model"] == "gemini-test-flash"
    assert captured["json"]["store"] is False
    assert captured["json"]["generation_config"]["max_output_tokens"] == 650
    assert "120.0" in captured["json"]["input"]


def test_advisor_falls_back_when_provider_is_unavailable(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "test-key")

    def failed_post(*args, **kwargs):
        raise ai_advisor.httpx.ConnectError("offline")

    monkeypatch.setattr(ai_advisor.httpx, "post", failed_post)
    answer, status = ai_advisor.generate_grounded_answer("Question?", [])
    assert answer is None
    assert status == "temporarily_unavailable"
