import logging
from email.utils import parseaddr
from html import escape

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)


class EmailDeliveryError(RuntimeError):
    """Raised when the configured transactional email provider rejects delivery."""


def send_transactional_email(*, recipient: str, subject: str, html_content: str, text_content: str, attachments: list[dict[str, str]] | None = None) -> None:
    api_key = settings.brevo_api_key.strip()
    sender_name, sender_email = parseaddr(settings.email_from)
    if not api_key:
        raise EmailDeliveryError("Brevo transactional email is not configured.")
    if not sender_email or "@" not in sender_email:
        raise EmailDeliveryError("A verified sender email address is not configured.")

    try:
        response = httpx.post(
            "https://api.brevo.com/v3/smtp/email",
            headers={
                "api-key": api_key,
                "accept": "application/json",
                "content-type": "application/json",
            },
            json={
                "sender": {"name": sender_name or "SENSE INTELLIGENCE", "email": sender_email},
                "to": [{"email": recipient}],
                "subject": subject,
                "htmlContent": html_content,
                "textContent": text_content,
                **({"attachment": attachments} if attachments else {}),
            },
            timeout=httpx.Timeout(12.0, connect=5.0),
        )
        response.raise_for_status()
        provider_result = response.json() if response.content else {}
        message_id = provider_result.get("messageId") if isinstance(provider_result, dict) else None
        logger.info("Brevo accepted transactional email; message_id=%s", message_id or "not-returned")
    except httpx.HTTPStatusError as exc:
        logger.error("Brevo rejected transactional email; status_code=%s", exc.response.status_code)
        raise EmailDeliveryError("The email provider rejected the transactional email request.") from exc
    except httpx.HTTPError as exc:
        logger.error("Brevo request failed; error_type=%s", type(exc).__name__)
        raise EmailDeliveryError("The email provider could not accept the transactional email request.") from exc


def send_password_reset_email(*, recipient: str, full_name: str, reset_url: str) -> None:
    safe_name = escape(full_name)
    safe_url = escape(reset_url, quote=True)
    html_content = (
        "<div style='font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#18211c'>"
        "<h2>SENSE INTELLIGENCE password reset</h2>"
        f"<p>Hello {safe_name},</p>"
        "<p>A password reset was requested for your account. The link expires in 30 minutes "
        "and can be used once.</p>"
        f"<p><a href='{safe_url}'>Reset your password</a></p>"
        "<p>If you did not request this, you can ignore this message.</p></div>"
    )
    text_content = (
        f"Hello {full_name},\n\nA password reset was requested for your account. "
        f"The link expires in 30 minutes and can be used once.\n\n{reset_url}\n\n"
        "If you did not request this, ignore this message."
    )
    send_transactional_email(
        recipient=recipient,
        subject="Reset your SENSE INTELLIGENCE password",
        html_content=html_content,
        text_content=text_content,
    )
