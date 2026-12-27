from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.db.session import get_db
from app.models.identity import OrganizationMembership, User
from app.core.security import decode_access_token

bearer_scheme = HTTPBearer(auto_error=False)

def get_current_user(credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme), db: Session = Depends(get_db)) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Authentication is required.", headers={"WWW-Authenticate": "Bearer"})
    user_id = decode_access_token(credentials.credentials)
    if not user_id:
        raise HTTPException(status_code=401, detail="The access token is invalid or expired.", headers={"WWW-Authenticate": "Bearer"})
    user = db.scalar(select(User).where(User.id == user_id, User.is_active.is_(True)))
    if user is None:
        raise HTTPException(status_code=401, detail="The account is unavailable.")
    return user

def get_current_membership(organization_id: str = Header(alias="X-Organization-ID", min_length=36, max_length=36), user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> OrganizationMembership:
    membership = db.scalar(select(OrganizationMembership).where(OrganizationMembership.organization_id == organization_id, OrganizationMembership.user_id == user.id))
    if membership is None:
        raise HTTPException(status_code=403, detail="You do not have access to this organization.")
    return membership

def require_roles(*allowed_roles: str):
    def dependency(membership: OrganizationMembership = Depends(get_current_membership)) -> OrganizationMembership:
        if membership.role not in allowed_roles:
            raise HTTPException(status_code=403, detail="Your organization role does not permit this action.")
        return membership
    return dependency
