from fastapi import APIRouter

from app.api.v1 import (
    admin_router,
    appointment_router,
    auth_router,
    authorization_router,
    clinical_router,
    health_router,
    notifications_router,
    package_router,
    patient_router,
    queue_router,
    route_router,
    service_order_router,
    visit_router,
)

api_router = APIRouter()

api_router.include_router(health_router.router)
api_router.include_router(auth_router.router)
api_router.include_router(visit_router.router)
api_router.include_router(queue_router.router)
api_router.include_router(route_router.router)
api_router.include_router(service_order_router.router)
api_router.include_router(package_router.router)
api_router.include_router(admin_router.router)
api_router.include_router(patient_router.router)
api_router.include_router(clinical_router.router)
api_router.include_router(appointment_router.router)
api_router.include_router(authorization_router.router)
api_router.include_router(notifications_router.router)
