"""Truy vấn tổng hợp chỉ đọc cho dashboard Ban điều hành."""

from sqlalchemy import func

from app.models import (
    Account,
    CompanyBatchPatient,
    CompanyExamBatch,
    CompanyPackageInvoice,
    CompanyPackageRegistration,
    Doctor,
    DoctorSchedule,
    PatientPackageRegistration,
    ServicePoint,
    Visit,
)


class ManagementRepository:
    def __init__(self, db):
        self.db = db

    def paid_individual_packages(self, start, end):
        return (
            self.db.query(
                PatientPackageRegistration.paid_at,
                PatientPackageRegistration.price_snapshot,
            )
            .filter(
                PatientPackageRegistration.status == "PAID",
                PatientPackageRegistration.paid_at >= start,
                PatientPackageRegistration.paid_at < end,
            )
            .all()
        )

    def company_registrations(self, start, end):
        return (
            self.db.query(CompanyPackageRegistration, CompanyPackageInvoice)
            .outerjoin(
                CompanyPackageInvoice,
                CompanyPackageInvoice.company_package_registration_id
                == CompanyPackageRegistration.id,
            )
            .filter(
                CompanyPackageRegistration.registered_at >= start,
                CompanyPackageRegistration.registered_at < end,
            )
            .all()
        )

    def company_used_seats(self, registration_ids):
        if not registration_ids:
            return {}
        rows = (
            self.db.query(
                CompanyExamBatch.company_package_registration_id,
                func.count(func.distinct(CompanyBatchPatient.patient_id)),
            )
            .join(CompanyBatchPatient, CompanyBatchPatient.batch_id == CompanyExamBatch.id)
            .filter(
                CompanyExamBatch.company_package_registration_id.in_(registration_ids),
                CompanyExamBatch.status != "CANCELLED",
                CompanyBatchPatient.status.in_(("USED", "COMPLETED", "CHECKED_IN")),
            )
            .group_by(CompanyExamBatch.company_package_registration_id)
            .all()
        )
        return {registration_id: count for registration_id, count in rows}

    def completed_visit_durations(self, start, end):
        return (
            self.db.query(Visit.check_in_at, Visit.completed_at)
            .filter(
                Visit.status == "COMPLETED",
                Visit.completed_at.isnot(None),
                Visit.check_in_at >= start,
                Visit.check_in_at < end,
            )
            .all()
        )

    def schedule_capacity(self, start_date, end_date):
        rows = (
            self.db.query(DoctorSchedule, ServicePoint)
            .join(Doctor, Doctor.id == DoctorSchedule.doctor_id)
            .join(Account, Account.id == Doctor.id)
            .join(ServicePoint, ServicePoint.id == DoctorSchedule.service_point_id)
            .filter(
                Account.status == "ACTIVE",
                ServicePoint.status == "ACTIVE",
                DoctorSchedule.status.in_(("AVAILABLE", "FULL")),
                DoctorSchedule.work_date >= start_date,
                DoctorSchedule.work_date <= end_date,
            )
            .all()
        )
        totals = {}
        for schedule, point in rows:
            row = totals.setdefault(
                point.id,
                {
                    "service_point_id": point.id,
                    "code": point.code,
                    "name": point.name,
                    "scheduled_slots": 0,
                    "booked_slots": 0,
                },
            )
            row["scheduled_slots"] += schedule.max_slots
            row["booked_slots"] += schedule.current_booked
        return list(totals.values())
