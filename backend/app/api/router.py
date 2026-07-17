from fastapi import APIRouter

from app.modules.registry import ENABLED_MODULES

api_router = APIRouter()

for module in ENABLED_MODULES:
    for route in module.get("routes", []):
        api_router.include_router(
            route["router"],
            prefix=route["prefix"],
            tags=route["tags"],
        )