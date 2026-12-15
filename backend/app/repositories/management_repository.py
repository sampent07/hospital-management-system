"""Truy vấn báo cáo kinh tế và lịch phục vụ; không dùng giá hiện tại thay giá lịch sử."""

from sqlalchemy import func

from app.models import (
    Account,
    CompanyPackageRegistration,
    DoctorWorkSchedule,
    ExamService,
    PackageServiceItem,
    ServicePoint,
    Visit,
)
from app.repositories.admin_repository import AdminRepository


class ManagementRepository(AdminRepository):
    def individual_sales(self, start, end):
        """Lấy lượt gói cá nhân không hủy trong kỳ và giá chốt khi tiếp nhận."""
        return (
            self.db.query(Visit.check_in_at, Visit.package_price)
            .filter(
                Visit.check_in_at >= start,
                Visit.check_in_at < end,
                Visit.company_registration_id.is_(None),
                Visit.package_id.is_not(None),
                Visit.status != "CANCELLED",
            )
            .all()
        )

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
        """Lấy lịch bác sĩ, nhu cầu đã duyệt và phòng liên quan bằng truy vấn theo lô."""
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
