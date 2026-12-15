"""Truy vấn riêng cho tiếp nhận đăng ký doanh nghiệp online."""

from app.models import (
    Company,
    CompanyAccountRequest,
    CompanyOnlineRequest,
    CompanyPackageRegistration,
    Package,
)
from app.repositories.admin_repository import AdminRepository, record_dict


class CompanyOnlineRepository(AdminRepository):
    def enterprise_packages(self, page, size):
        """Trả danh sách gói doanh nghiệp hoạt động có giá hợp lệ, có phân trang."""
        query = self.db.query(Package).filter(
            Package.status == "ACTIVE",
            Package.package_type == "ENTERPRISE",
            Package.base_price > 0,
        )
        return {
            "items": [
                {
                    key: record_dict(row)[key]
                    for key in (
                        "id",
                        "name",
                        "description",
                        "base_price",
                        "target_group",
                    )
                }
                for row in query.order_by(Package.name, Package.id)
                .offset((page - 1) * size)
                .limit(size)
            ],
            "total": query.count(),
            "page": page,
            "page_size": size,
        }

    def company_by_tax(self, tax_code):
        """Tìm pháp nhân hiện có, không sửa thông tin từ nguồn chưa xác minh."""
        return (
            self.db.query(Company)
            .filter_by(tax_code=tax_code)
            .with_for_update()
            .first()
        )

    def claim_review(self, request_id, decision, actor_id, note, now):
        """Cập nhật có điều kiện để chỉ một quyết định thắng kể cả khi gửi đồng thời."""
        return (
            self.db.query(CompanyOnlineRequest)
            .filter_by(id=request_id, status="PENDING")
            .update(
                {
                    "status": decision,
                    "reviewed_by_id": actor_id,
                    "review_note": note,
                    "reviewed_at": now,
                },
                synchronize_session=False,
            )
            == 1
        )

    def claim_account_review(self, request_id, decision, actor_id, note, now):
        """Chốt yêu cầu tài khoản một lần bằng cập nhật trạng thái có điều kiện."""
        return (
            self.db.query(CompanyAccountRequest)
            .filter_by(id=request_id, status="PENDING")
            .update(
                {
                    "status": decision,
                    "reviewed_by_id": actor_id,
                    "review_note": note,
                    "reviewed_at": now,
                },
                synchronize_session=False,
            )
            == 1
        )

    def own_rows(self, company_id, page, size, requests=False):
        """Chỉ lấy đợt khám hoặc yêu cầu thuộc công ty đang đăng nhập, có phân trang."""
        model = CompanyOnlineRequest if requests else CompanyPackageRegistration
        query = self.db.query(model).filter(model.company_id == company_id)
        rows = query.order_by(model.id).offset((page - 1) * size).limit(size).all()
        items = [record_dict(row) for row in rows]
        self._add_reference_labels(items)
        return {"items": items, "total": query.count(), "page": page, "page_size": size}
