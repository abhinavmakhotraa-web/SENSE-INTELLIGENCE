from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.dependencies import get_current_user
from app.core.security import create_access_token, hash_password, verify_password
from app.db.session import get_db
from app.models.identity import Organization, OrganizationMembership, User
from app.schemas.auth import AuthResponse, LoginRequest, OrganizationSummary, RegisterRequest, UserRead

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

@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> AuthResponse:
    if settings.environment.lower() == "production":
        raise HTTPException(status_code=403, detail="Public registration is disabled until email verification and abuse controls are configured.")
    if db.scalar(select(User.id).where(User.email == payload.email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists.")
    organization = Organization(name=payload.organization_name)
    user = User(full_name=payload.full_name, email=payload.email, password_hash=hash_password(payload.password))
    db.add_all([organization, user])
    db.flush()
    db.add(OrganizationMembership(organization_id=organization.id, user_id=user.id, role="owner"))
    db.commit()
    db.refresh(user)
    return build_auth_response(user, db)

@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    user = db.scalar(select(User).where(User.email == payload.email.strip().lower()))
    if user is None or not user.is_active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    if settings.environment.lower() == "production" and user.email_verified_at is None:
        raise HTTPException(status_code=403, detail="Verify your email address before signing in.")
    return build_auth_response(user, db)

@router.get("/me", response_model=UserRead)
def get_me(user: User = Depends(get_current_user)) -> UserRead:
    return user
