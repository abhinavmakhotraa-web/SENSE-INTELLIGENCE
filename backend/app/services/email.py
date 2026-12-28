import logging

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)


class EmailDeliveryError(RuntimeError):
    """Raised when the configured transactional email provider rejects delivery."""


def send_verification_email(*, recipient: str, verification_url: str) -> None:
    if not settings.resend_api_key:
        raise EmailDeliveryError("Email delivery is not configured.")
    if not settings.email_from:
        raise EmailDeliveryError("The sender email address is not configured.")

    payload = {
        "from": settings.email_from,
        "to": [recipient],
        "subject": "Verify your SENSE INTELLIGENCE email",
        "html": (
            "<div style='font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#172033'>"
            "<h2>Verify your email address</h2>"
            "<p>Thanks for creating a SENSE INTELLIGENCE account.</p>"
            f"<p><a href='{verification_url}'>Verify email address</a></p>"
            "<p>This link expires in 30 minutes and can only be used once.</p>"
            "<p>If you did not request this account, you can ignore this email.</p>"
            "</div>"
        ),
        "text": (
            "Thanks for creating a SENSE INTELLIGENCE account. "
            f"Verify your email address: {verification_url} "
            "This link expires in 30 minutes and can only be used once."
        ),
    }
    try:
        response = httpx.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {settings.resend_api_key}"},
            json=payload,
            timeout=15.0,
        )
        response.raise_for_status()
        provider_result = response.json() if response.content else {}
        message_id = provider_result.get("id") if isinstance(provider_result, dict) else None
        logger.info(
            "Resend accepted verification email request; message_id=%s",
            message_id or "not-returned",
        )
    except httpx.HTTPStatusError as exc:
        logger.error(
            "Resend rejected verification email request; status_code=%s",
            exc.response.status_code,
        )
        raise EmailDeliveryError("The email provider rejected the verification email request.") from exc
    except httpx.HTTPError as exc:
        logger.error("Resend request failed; error_type=%s", type(exc).__name__)
        raise EmailDeliveryError("The email provider could not accept the verification email request.") from exc
