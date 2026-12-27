from fastapi import APIRouter

router = APIRouter(tags=["system"])


@router.get("/health", summary="Service health")
def health_check() -> dict[str, str]:
    return {"status": "healthy", "service": "sense-intelligence-api"}
