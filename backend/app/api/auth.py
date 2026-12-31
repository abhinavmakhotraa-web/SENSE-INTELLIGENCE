from datetime import datetime, timedelta, timezone
import logging
import hashlib
import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_user
from app.core.security import create_access_token, hash_password, verify_password
from app.db.session import get_db
from app.models.identity import EmailVerificationToken, Organization, OrganizationMembership, User
from app.schemas.auth import AuthResponse, LoginRequest, OrganizationSummary, RegisterRequest, UserRead
from app.services.rate_limit import enforce_auth_rate_limit
from app.services.email import EmailDeliveryError, send_password_reset_email

router = APIRouter(prefix="/auth", tags=["authentication"])
logger = logging.getLogger(__name__)


def build_auth_response(user: User, db: Session) -> AuthResponse:
    token, expires_in = create_access_token(user.id)
    memberships = db.scalars(
        select(OrganizationMembership).where(OrganizationMembership.user_id == user.id)
    ).all()
    organizations = []
    for membership in memberships:
        organization = db.get(Organization, membership.organization_id)
        if organization:
            organizations.append(
                OrganizationSummary(id=organization.id, name=organization.name, role=membership.role)
            )
    return AuthResponse(
        access_token=token,
        expires_in=expires_in,
        user_id=user.id,
        full_name=user.full_name,
        email=user.email,
        organizations=organizations,
    )


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> AuthResponse:
    if settings.environment.lower() == "production" and not settings.public_registration_enabled:
        raise HTTPException(status_code=403, detail="Public registration is currently disabled.")
    enforce_auth_rate_limit(db, scope="register", identifier=payload.email, limit=3, window_seconds=3600)
    if db.scalar(select(User.id).where(User.email == payload.email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    organization = Organization(name=payload.organization_name)
    user = User(
        full_name=payload.full_name,
        email=payload.email,
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add_all([organization, user])
    db.flush()
    db.add(OrganizationMembership(organization_id=organization.id, user_id=user.id, role="owner"))
    db.commit()
    db.refresh(user)
    return build_auth_response(user, db)


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    normalized_email = payload.email.strip().lower()
    enforce_auth_rate_limit(db, scope="login", identifier=normalized_email, limit=10, window_seconds=900)
    user = db.scalar(select(User).where(User.email == normalized_email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")

    # Accounts created by the previous email-verification flow were inactive.
    # Activate only those legacy unverified accounts; preserve other disabled accounts.
    if user.email_verified_at is None and not user.is_active:
        user.is_active = True
        db.commit()
        db.refresh(user)

    if not user.is_active:
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    return build_auth_response(user, db)




class PasswordResetRequest(BaseModel):
    email: str = Field(min_length=5, max_length=254)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()


class PasswordResetConfirm(BaseModel):
    token: str = Field(min_length=30, max_length=256)
    new_password: str = Field(min_length=12, max_length=128)


@router.post("/password-reset/request")
def request_password_reset(payload: PasswordResetRequest, db: Session = Depends(get_db)) -> dict:
    enforce_auth_rate_limit(
        db, scope="password_reset_request", identifier=payload.email,
        limit=3, window_seconds=3600,
    )
    generic = {"message": "If an account exists for that email and email delivery is configured, a reset link will be sent."}
    user = db.scalar(select(User).where(User.email == payload.email, User.is_active.is_(True)))
    if user is None:
        return generic
    if not settings.brevo_api_key.strip():
        logger.error("Password reset email unavailable: BREVO_API_KEY is not configured.")
        return generic

    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    existing = db.scalar(select(EmailVerificationToken).where(EmailVerificationToken.user_id == user.id))
    if existing is not None:
        db.delete(existing)
        db.flush()
    token_row = EmailVerificationToken(
        user_id=user.id,
        token_hash=token_hash,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
    )
    db.add(token_row)
    db.commit()

    reset_url = f"{settings.frontend_url.rstrip('/')}/reset-password?token={raw_token}"
    try:
        send_password_reset_email(recipient=user.email, full_name=user.full_name, reset_url=reset_url)
    except EmailDeliveryError as exc:
        logger.error("Password reset email delivery failed: %s", str(exc))
        db.delete(token_row)
        db.commit()
    return generic


@router.post("/password-reset/confirm")
def confirm_password_reset(payload: PasswordResetConfirm, db: Session = Depends(get_db)) -> dict:
    digest = hashlib.sha256(payload.token.encode("utf-8")).hexdigest()
    enforce_auth_rate_limit(
        db, scope="password_reset_confirm", identifier=digest,
        limit=8, window_seconds=900,
    )
    token_row = db.scalar(select(EmailVerificationToken).where(EmailVerificationToken.token_hash == digest))
    if token_row is None:
        raise HTTPException(status_code=400, detail="The reset link is invalid or expired.")

    expires_at = token_row.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= datetime.now(timezone.utc):
        db.delete(token_row)
        db.commit()
        raise HTTPException(status_code=400, detail="The reset link is invalid or expired.")

    user = db.get(User, token_row.user_id)
    if user is None or not user.is_active:
        db.delete(token_row)
        db.commit()
        raise HTTPException(status_code=400, detail="The reset link is invalid or expired.")

    user.password_hash = hash_password(payload.new_password)
    db.delete(token_row)
    db.commit()
    return {"message": "Your password has been updated. Sign in using your new password."}


@router.get("/me", response_model=UserRead)
def get_me(user: User = Depends(get_current_user)) -> UserRead:
    return user
