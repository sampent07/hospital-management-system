"""Truy vấn giá trị kinh tế đã lưu và lịch phục vụ."""

from sqlalchemy import func

from app.models import (
    Account,
    CompanyPackageInvoice,
    CompanyPackageRegistration,
    DoctorWorkSchedule,
    ExamService,
    PackageServiceItem,
    PatientPackageRegistration,
    ServicePoint,
)
from app.repositories.admin_repository import AdminRepository


class ManagementRepository(AdminRepository):
    def individual_sales(self, start, end):
        """Lấy thanh toán với giá chốt đã lưu."""
        return (
            self.db.query(
                PatientPackageRegistration.paid_at,
                PatientPackageRegistration.price_snapshot,
            )
            .filter(
                PatientPackageRegistration.paid_at >= start,
                PatientPackageRegistration.paid_at < end,
                PatientPackageRegistration.status == "PAID",
            )
            .all()
        )

    def invoice_values(self, registration_ids):
        """Lấy giá trị hóa đơn đã lưu theo lô, không suy ra từ giá danh mục."""
        if not registration_ids:
            return {}
        return {
            row.company_package_registration_id: row.total_amount
            for row in self.db.query(CompanyPackageInvoice)
            .filter(
                CompanyPackageInvoice.company_package_registration_id.in_(
                    registration_ids
                )
            )
            .all()
        }

    def contracts(self, start, end):
        """Lấy hợp đồng đăng ký trong kỳ, gồm giá chốt và số suất."""
        return (
            self.db.query(CompanyPackageRegistration)
            .filter(
                CompanyPackageRegistration.registered_at >= start,
                CompanyPackageRegistration.registered_at < end,
            )
            .all()
        )

    def capacity_inputs(self, start, end, package_id=None):
        """Lấy lịch, nhu cầu và phòng bằng truy vấn theo lô."""
        point_query = self.db.query(ServicePoint).filter(
            ServicePoint.status == "ACTIVE"
        )
        if package_id:
            point_query = point_query.filter(
                ServicePoint.id.in_(
                    self.db.query(ExamService.default_service_point_id)
                    .join(
                        PackageServiceItem,
                        PackageServiceItem.exam_service_id == ExamService.id,
                    )
                    .filter(PackageServiceItem.package_id == package_id)
                )
            )
        points = point_query.all()
        ids = [p.id for p in points]
        schedules = (
            self.db.query(DoctorWorkSchedule)
            .join(Account, Account.id == DoctorWorkSchedule.doctor_id)
            .filter(
                Account.status == "ACTIVE",
                DoctorWorkSchedule.status == "SCHEDULED",
                DoctorWorkSchedule.service_point_id.in_(ids),
                DoctorWorkSchedule.starts_at < end,
                DoctorWorkSchedule.ends_at > start,
            )
            .all()
        )
        demand = dict(
            self.db.query(
                ExamService.default_service_point_id,
                func.sum(CompanyPackageRegistration.quantity_registered),
            )
            .join(
                PackageServiceItem, PackageServiceItem.exam_service_id == ExamService.id
            )
            .join(
                CompanyPackageRegistration,
                CompanyPackageRegistration.package_id == PackageServiceItem.package_id,
            )
            .filter(
                CompanyPackageRegistration.status == "ACTIVE",
                CompanyPackageRegistration.valid_from < end,
                CompanyPackageRegistration.valid_to > start,
                ExamService.default_service_point_id.in_(ids),
            )
            .group_by(ExamService.default_service_point_id)
            .all()
        )
        service_counts = (
            dict(
                self.db.query(
                    ExamService.default_service_point_id,
                    func.count(PackageServiceItem.id),
                )
                .join(
                    PackageServiceItem,
                    PackageServiceItem.exam_service_id == ExamService.id,
                )
                .filter(PackageServiceItem.package_id == package_id)
                .group_by(ExamService.default_service_point_id)
                .all()
            )
            if package_id
            else {}
        )
        return points, schedules, demand, service_counts
