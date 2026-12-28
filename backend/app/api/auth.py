from datetime import datetime, timedelta, timezone
import hashlib
import secrets
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_user
from app.core.security import create_access_token, hash_password, verify_password
from app.db.session import get_db
from app.models.identity import EmailVerificationToken, Organization, OrganizationMembership, User
from app.schemas.auth import (
    AuthResponse,
    LoginRequest,
    OrganizationSummary,
    RegisterRequest,
    RegistrationPending,
    ResendVerificationRequest,
    UserRead,
    VerificationResult,
    VerifyEmailRequest,
)
from app.services.email import EmailDeliveryError, send_verification_email
from app.services.rate_limit import enforce_auth_rate_limit

router = APIRouter(prefix="/auth", tags=["authentication"])


def build_auth_response(user: User, db: Session) -> AuthResponse:
    token, expires_in = create_access_token(user.id)
    memberships = db.scalars(select(OrganizationMembership).where(OrganizationMembership.user_id == user.id)).all()
    organizations = []
    for membership in memberships:
        organization = db.get(Organization, membership.organization_id)
        if organization:
            organizations.append(OrganizationSummary(id=organization.id, name=organization.name, role=membership.role))
    return AuthResponse(access_token=token, expires_in=expires_in, user_id=user.id, full_name=user.full_name, email=user.email, organizations=organizations)


def create_verification_token(db: Session, user: User) -> str:
    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    existing = db.scalar(select(EmailVerificationToken).where(EmailVerificationToken.user_id == user.id))
    if existing:
        db.delete(existing)
        db.flush()
    db.add(EmailVerificationToken(
        user_id=user.id,
        token_hash=token_hash,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
    ))
    return raw_token


def deliver_verification(user: User, raw_token: str) -> None:
    query = urlencode({"token": raw_token})
    verification_url = f"{settings.frontend_url.rstrip('/')}/?{query}"
    send_verification_email(recipient=user.email, verification_url=verification_url)


@router.post("/register", response_model=None, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    if settings.environment.lower() == "production" and not settings.public_registration_enabled:
        raise HTTPException(status_code=403, detail="Public registration is temporarily disabled while account abuse protections are completed.")
    enforce_auth_rate_limit(db, scope="register", identifier=payload.email, limit=3, window_seconds=3600)
    if db.scalar(select(User.id).where(User.email == payload.email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    organization = Organization(name=payload.organization_name)
    user = User(
        full_name=payload.full_name,
        email=payload.email,
        password_hash=hash_password(payload.password),
        is_active=settings.environment.lower() != "production",
    )
    db.add_all([organization, user])
    db.flush()
    db.add(OrganizationMembership(organization_id=organization.id, user_id=user.id, role="owner"))

    if settings.environment.lower() != "production":
        db.commit()
        db.refresh(user)
        return build_auth_response(user, db)

    raw_token = create_verification_token(db, user)
    db.commit()
    try:
        deliver_verification(user, raw_token)
    except EmailDeliveryError as exc:
        raise HTTPException(
            status_code=503,
            detail="Your account is pending verification, but the email could not be sent. Configure email delivery and request another verification email.",
        ) from exc
    return RegistrationPending(message="Account created. Check your email for the verification link.", email=user.email)


@router.post("/verify-email", response_model=VerificationResult)
def verify_email(payload: VerifyEmailRequest, db: Session = Depends(get_db)) -> VerificationResult:
    token_hash = hashlib.sha256(payload.token.encode("utf-8")).hexdigest()
    verification = db.scalar(select(EmailVerificationToken).where(EmailVerificationToken.token_hash == token_hash))
    if verification is None:
        raise HTTPException(status_code=400, detail="This verification link is invalid or has expired.")

    expires_at = verification.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at <= datetime.now(timezone.utc):
        db.delete(verification)
        db.commit()
        raise HTTPException(status_code=400, detail="This verification link is invalid or has expired.")

    user = db.get(User, verification.user_id)
    if user is None:
        db.delete(verification)
        db.commit()
        raise HTTPException(status_code=400, detail="This verification link is invalid or has expired.")

    user.email_verified_at = datetime.now(timezone.utc)
    user.is_active = True
    db.delete(verification)
    db.commit()
    return VerificationResult(message="Email verified. You can now sign in.")


@router.post("/resend-verification", response_model=VerificationResult)
def resend_verification(payload: ResendVerificationRequest, db: Session = Depends(get_db)) -> VerificationResult:
    enforce_auth_rate_limit(db, scope="resend", identifier=payload.email, limit=3, window_seconds=3600)
    generic = VerificationResult(message="If an unverified account exists for that address, a verification email will be sent.")
    user = db.scalar(select(User).where(User.email == payload.email))
    if user is None or user.email_verified_at is not None or settings.environment.lower() != "production":
        return generic

    raw_token = create_verification_token(db, user)
    db.commit()
    try:
        deliver_verification(user, raw_token)
    except EmailDeliveryError:
        # Do not disclose account state or provider details from this endpoint.
        return generic
    return generic


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    normalized_email = payload.email.strip().lower()
    enforce_auth_rate_limit(db, scope="login", identifier=normalized_email, limit=10, window_seconds=900)
    user = db.scalar(select(User).where(User.email == normalized_email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    if settings.environment.lower() == "production" and user.email_verified_at is None:
        raise HTTPException(status_code=403, detail="Verify your email address before signing in.")
    if not user.is_active:
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    return build_auth_response(user, db)


@router.get("/me", response_model=UserRead)
def get_me(user: User = Depends(get_current_user)) -> UserRead:
    return user
