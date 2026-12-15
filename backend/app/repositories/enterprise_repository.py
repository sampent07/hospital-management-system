"""Truy vấn phân bổ và giữ chỗ có điều kiện, dùng chung cho doanh nghiệp/bệnh nhân."""

from typing import Any, cast

from sqlalchemy import func, or_, update
from sqlalchemy.engine import CursorResult

from app.models import (
    Account,
    Appointment,
    Company,
    CompanyBatchPatient,
    CompanyExamBatch,
    CompanyMember,
    CompanyPackageRegistration,
    EnterpriseBookingSlot,
    ExamService,
    Package,
    PackageServiceItem,
    Patient,
    PatientProfileLink,
    Visit,
    VisitProgress,
)
from app.repositories.admin_repository import AdminRepository, record_dict


class EnterpriseRepository(AdminRepository):
    def slots(self):
        return self.db.query(EnterpriseBookingSlot).order_by(
            EnterpriseBookingSlot.starts_at
        )

    def slot_overlap(self, start, end):
        return (
            self.db.query(EnterpriseBookingSlot)
            .filter(
                EnterpriseBookingSlot.status == "ACTIVE",
                EnterpriseBookingSlot.starts_at < end,
                EnterpriseBookingSlot.ends_at > start,
            )
            .first()
        )

    def next_queue(self):
        from app.repositories.visit_repository import VisitRepository

        return VisitRepository(self.db).get_next_queue_number_for_today()

    def company_for(self, actor_id, company_id):
        return (
            self.db.query(Account)
            .filter_by(
                id=actor_id, company_id=company_id, role="COMPANY", status="ACTIVE"
            )
            .first()
        )

    def members(self, company_id):
        return (
            self.db.query(CompanyMember, Patient)
            .join(Patient, Patient.id == CompanyMember.patient_id)
            .filter(
                CompanyMember.company_id == company_id, CompanyMember.status == "ACTIVE"
            )
        )

    def matching_patient(self, identity):
        return self.db.query(Patient).filter_by(id_card_number=identity).all()

    def batches(self, company_id):
        return (
            self.db.query(CompanyExamBatch)
            .join(CompanyPackageRegistration)
            .filter(CompanyPackageRegistration.company_id == company_id)
        )

    def lock_registration(self, reg_id):
        # UPDATE cùng giá trị giữ khóa ghi trên cả SQLite và PostgreSQL trước khi đếm suất.
        self.db.execute(
            update(CompanyPackageRegistration)
            .where(CompanyPackageRegistration.id == reg_id)
            .values(status=CompanyPackageRegistration.status)
        )
        return self.get(CompanyPackageRegistration, reg_id, lock=True)

    def assigned_ids(self, reg_id):
        rows: list[Any] = (
            self.db.query(CompanyBatchPatient.patient_id)
            .filter_by(registration_id=reg_id)
            .all()
        )
        return {row[0] for row in rows}

    def used_without_assignment(self, reg_id):
        assigned: Any = self.db.query(CompanyBatchPatient.patient_id).filter_by(
            registration_id=reg_id
        )
        return (
            self.db.query(func.count(Visit.id))
            .filter(
                Visit.company_registration_id == reg_id,
                Visit.status != "CANCELLED",
                ~Visit.patient_id.in_(assigned),
            )
            .scalar()
        )

    def patient_ids(self, actor_id):
        linked: Any = self.db.query(PatientProfileLink.patient_id).filter_by(
            account_id=actor_id
        )
        return self.db.query(Patient.id).filter(
            or_(Patient.account_id == actor_id, Patient.id.in_(linked))
        )

    def assignments(self, actor_id):
        return (
            self.db.query(
                CompanyBatchPatient,
                CompanyExamBatch,
                CompanyPackageRegistration,
                Package,
                Company,
                Patient,
            )
            .join(CompanyExamBatch, CompanyExamBatch.id == CompanyBatchPatient.batch_id)
            .join(
                CompanyPackageRegistration,
                CompanyPackageRegistration.id == CompanyBatchPatient.registration_id,
            )
            .join(Package, Package.id == CompanyPackageRegistration.package_id)
            .join(Company, Company.id == CompanyPackageRegistration.company_id)
            .join(Patient, Patient.id == CompanyBatchPatient.patient_id)
            .filter(CompanyBatchPatient.patient_id.in_(self.patient_ids(actor_id)))
        )

    def available_slots(self, start, end, now):
        return self.db.query(EnterpriseBookingSlot).filter(
            EnterpriseBookingSlot.status == "ACTIVE",
            EnterpriseBookingSlot.starts_at >= start,
            EnterpriseBookingSlot.ends_at <= end,
            EnterpriseBookingSlot.starts_at > now,
            EnterpriseBookingSlot.booked_count < EnterpriseBookingSlot.capacity,
        )

    def claim_assignment(self, assignment_id, expected_version):
        return (
            cast(
                CursorResult[Any],
                self.db.execute(
                    update(CompanyBatchPatient)
                    .where(
                        CompanyBatchPatient.id == assignment_id,
                        CompanyBatchPatient.version == expected_version,
                    )
                    .values(version=expected_version + 1)
                    .execution_options(synchronize_session=False)
                ),
            ).rowcount
            == 1
        )

    def reserve_slot(self, slot_id):
        return (
            cast(
                CursorResult[Any],
                self.db.execute(
                    update(EnterpriseBookingSlot)
                    .where(
                        EnterpriseBookingSlot.id == slot_id,
                        EnterpriseBookingSlot.status == "ACTIVE",
                        EnterpriseBookingSlot.booked_count
                        < EnterpriseBookingSlot.capacity,
                    )
                    .values(booked_count=EnterpriseBookingSlot.booked_count + 1)
                    .execution_options(synchronize_session=False)
                ),
            ).rowcount
            == 1
        )

    def release_slot(self, slot_id):
        self.db.execute(
            update(EnterpriseBookingSlot)
            .where(
                EnterpriseBookingSlot.id == slot_id,
                EnterpriseBookingSlot.booked_count > 0,
            )
            .values(booked_count=EnterpriseBookingSlot.booked_count - 1)
            .execution_options(synchronize_session=False)
        )

    def assignment_by_token(self, token):
        return (
            self.db.query(CompanyBatchPatient)
            .filter_by(checkin_token=token)
            .with_for_update()
            .first()
        )

    def progress_for_package(self, visit_id, package_id, now):
        services = (
            self.db.query(ExamService)
            .join(
                PackageServiceItem, PackageServiceItem.exam_service_id == ExamService.id
            )
            .filter(PackageServiceItem.package_id == package_id)
            .all()
        )
        for service in services:
            self.db.add(
                VisitProgress(
                    visit_id=visit_id,
                    exam_service_id=service.id,
                    service_point_id=service.default_service_point_id,
                    service_source="PACKAGE",
                    status="NOT_STARTED",
                    assigned_at=now,
                    version=1,
                )
            )

    def appointment(self, appointment_id):
        return (
            record_dict(self.get(Appointment, appointment_id))
            if appointment_id
            else None
        )
