"""Bổ sung lịch sử mẫu riêng để xem người xác nhận; không sửa lịch sử hiện hữu."""

import sys
from datetime import timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.core.database import SessionLocal, get_utc_now
from app.models import (
    Account,
    Route,
    RouteDecision,
    RouteStep,
    SystemLog,
    Visit,
    VisitProgress,
)


def add_decision_examples(db, actor_id):
    """Thêm lượt hoàn thành mẫu từ danh mục có sẵn; chạy lại không thêm trùng."""
    source = (
        db.query(Visit)
        .filter(Visit.status == "COMPLETED")
        .order_by(Visit.visit_code)
        .first()
    )
    if source is None or not source.progress_items:
        return 0
    source_route = next(
        (route for route in source.routes if route.status == "ACTIVE" and route.steps),
        None,
    )
    if source_route is None:
        return 0
    actors = (
        db.query(Account)
        .filter(Account.role.in_(["DOCTOR", "COORDINATOR"]), Account.status == "ACTIVE")
        .order_by(Account.role, Account.full_name)
        .all()
    )
    if not actors:
        return 0
    count = 0
    for index, actor in enumerate(actors[:12]):
        code = f"DEMO-DECISION-EXAMPLE-{index + 1:03}"
        if db.query(Visit.id).filter(Visit.visit_code == code).first():
            continue
        now = get_utc_now() - timedelta(days=1, minutes=index * 15)
        visit = Visit(
            visit_code=code,
            patient_id=source.patient_id,
            package_id=source.package_id,
            queue_number=index + 1,
            status="COMPLETED",
            check_in_at=now - timedelta(hours=3),
            completed_at=now,
            created_by_id=actor.id,
        )
        db.add(visit)
        db.flush()
        route = Route(
            visit_id=visit.id, suggestion_source="MANUAL", created_at=visit.check_in_at
        )
        db.add(route)
        db.flush()
        for order, step in enumerate(source_route.steps, 1):
            item = step.visit_progress
            started = visit.check_in_at + timedelta(minutes=order * 5)
            progress = VisitProgress(
                visit_id=visit.id,
                exam_service_id=item.exam_service_id,
                service_point_id=item.service_point_id,
                status="COMPLETED",
                queued_at=started - timedelta(minutes=1),
                started_at=started,
                completed_at=started + timedelta(minutes=2),
            )
            db.add(progress)
            db.flush()
            db.add(
                RouteStep(
                    route_id=route.id, visit_progress_id=progress.id, step_order=order
                )
            )
        db.add(
            RouteDecision(
                route_id=route.id,
                visit_id=visit.id,
                decision_type="ACCEPTED_NEW",
                decided_by_id=actor.id,
                is_proxy_action=True,
                decided_at=visit.check_in_at + timedelta(seconds=30),
            )
        )
        count += 1
    if count:
        db.add(
            SystemLog(
                actor_id=actor_id,
                action_type="DEMO_SEED",
                target_type="visits",
                details={
                    "sample_data_only": True,
                    "created_visits": count,
                    "source": "admin_decision_examples",
                },
            )
        )
    db.flush()
    return count


if __name__ == "__main__":
    with SessionLocal() as db:
        admin = db.query(Account).filter_by(role="SYSTEM_ADMIN", status="ACTIVE").one()
        count = add_decision_examples(db, admin.id)
        db.commit()
        print(f"Added {count} sample visits; existing history unchanged.")
