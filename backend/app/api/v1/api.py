from fastapi import APIRouter

from app.api.v1 import (
    admin_router,
    appointment_router,
    auth_router,
    authorization_router,
    clinical_router,
    company_account_router,
    company_online_router,
    configuration_router,
    doctor_router,
    health_router,
    management_router,
    notifications_router,
    package_router,
    patient_router,
    queue_router,
    route_router,
    service_order_router,
    visit_router,
)

api_router = APIRouter()

for router in (
    health_router,
    auth_router,
    appointment_router,
    authorization_router,
    clinical_router,
    notifications_router,
    visit_router,
    queue_router,
    route_router,
    service_order_router,
    package_router,
    doctor_router,
    patient_router,
    configuration_router,
    admin_router,
    management_router,
    company_online_router,
    company_account_router,
):
    api_router.include_router(router.router)
