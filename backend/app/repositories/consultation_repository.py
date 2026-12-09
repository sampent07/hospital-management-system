from app.models.account import SystemLog
from app.models.clinical import (
    Conclusion,
    Diagnosis,
    Prescription,
    PrescriptionItem,
    TreatmentPlan,
)
from app.models.customer import Appointment
from app.models.package import Package
from app.models.service import ExamService


class ConsultationRepository:
    def __init__(self, db):
        self.db = db

    def receipt(self, request_id):
        return (
            self.db.query(SystemLog)
            .filter_by(id=str(request_id), action_type="CONSULTATION_PRINT_SAVED")
            .first()
        )

    def package(self, package_id):
        return self.db.query(Package).filter_by(id=package_id).first()

    def services(self, ids):
        return self.db.query(ExamService).filter(ExamService.id.in_(ids)).all()

    def add(self, item):
        self.db.add(item)

    def store_content(self, visit, doctor_id, draft, now, final):
        if draft.diagnosis.strip():
            self.add(
                Diagnosis(
                    visit_id=visit.id,
                    doctor_id=doctor_id,
                    icd10_code=draft.icd10_code,
                    diagnosis_description=draft.diagnosis.strip(),
                    diagnosed_at=now,
                )
            )
        if draft.treatment_plan.strip():
            self.add(
                TreatmentPlan(
                    visit_id=visit.id,
                    doctor_id=doctor_id,
                    plan_content=draft.treatment_plan.strip(),
                    started_at=now,
                )
            )
        if draft.drugs:
            prescription = Prescription(
                visit_id=visit.id,
                doctor_id=doctor_id,
                doctor_advice=draft.advice,
                prescribed_at=now,
            )
            self.add(prescription)
            self.db.flush()
            for drug in draft.drugs:
                self.add(
                    PrescriptionItem(
                        prescription_id=prescription.id, **drug.model_dump()
                    )
                )
        if final:
            self.add(
                Conclusion(
                    visit_id=visit.id,
                    doctor_id=doctor_id,
                    conclusion_text=draft.conclusion.strip(),
                    doctor_recommendation=draft.advice,
                    concluded_at=now,
                )
            )
        if draft.follow_up:
            self.add(
                Appointment(
                    patient_id=visit.patient_id,
                    **draft.follow_up.model_dump(),
                    status="SCHEDULED",
                )
            )
