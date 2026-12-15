from fastapi import APIRouter

from app.api.v1 import (
    admin_router,
    auth_router,
    company_account_router,
    company_online_router,
    health_router,
    management_router,
    package_router,
    queue_router,
    route_router,
    service_order_router,
    visit_router,
)
from app.api.v1.enterprise_router import router as enterprise_router
from app.api.v1.patient_signal_router import router as patient_signal_router

api_router = APIRouter()
api_router.include_router(enterprise_router)
api_router.include_router(patient_signal_router)

api_router.include_router(health_router.router)
api_router.include_router(auth_router.router)
api_router.include_router(visit_router.router)
api_router.include_router(queue_router.router)
api_router.include_router(route_router.router)
api_router.include_router(service_order_router.router)
api_router.include_router(package_router.router)
api_router.include_router(admin_router.router)

api_router.include_router(company_online_router.router)

api_router.include_router(company_account_router.router)

api_router.include_router(management_router.router)
