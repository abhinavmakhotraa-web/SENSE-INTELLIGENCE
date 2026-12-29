from __future__ import annotations

import httpx

from app.core.config import settings


SYSTEM_INSTRUCTION = (
    "You are SENSE INTELLIGENCE, an industrial resource analyst. "
    "Use only the supplied organization-scoped evidence. Never invent measurements, "
    "facility details, tariffs, emission factors, regulations, or causal explanations. "
    "Clearly separate observed facts, hypotheses, and recommendations. "
    "Do not recommend bypassing guards, interlocks, safety procedures, or regulatory controls. "
    "For operational changes that could affect equipment or worker safety, advise review by "
    "the site's qualified engineer. If evidence is insufficient, say so plainly. "
    "Keep the response concise and include the evidence scope."
)


def generate_grounded_answer(question: str, evidence: list[dict]) -> tuple[str | None, str]:
    """Generate a bounded answer from a small, measured-data evidence payload.

    Returns (answer, provider_status). No API key means deterministic fallback.
    """
    if not settings.gemini_api_key.strip():
        return None, "not_configured"

    model = settings.gemini_model.strip() or "gemini-3.8-flash"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    prompt = (
        "Answer the user's industrial analytics question using this JSON evidence only. "
        "The evidence contains uploaded or user-entered measured totals; it may not contain "
        "production, tariffs, operating hours, or maintenance context. Do not infer causation.\n\n"
        f"Evidence JSON: {evidence!r}\n\n"
        f"User question: {question[:1000]}"
    )
    try:
        response = httpx.post(
            url,
            headers={"x-goog-api-key": settings.gemini_api_key},
            json={
                "system_instruction": {"parts": [{"text": SYSTEM_INSTRUCTION}]},
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.2, "maxOutputTokens": 650},
            },
            timeout=httpx.Timeout(settings.ai_request_timeout_seconds, connect=5.0),
        )
        response.raise_for_status()
        payload = response.json()
        answer = payload["candidates"][0]["content"]["parts"][0]["text"].strip()
        if not answer:
            return None, "empty_response"
        return answer[:6000], "configured"
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError):
        return None, "temporarily_unavailable"
