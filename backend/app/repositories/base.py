from typing import Any

from sqlalchemy.orm import Session

from app.core.database import Base


class BaseRepository[ModelType: Base]:
    def __init__(self, model: type[ModelType], db: Session):
        self.model = model
        self.db = db

    def get_by_id(self, id: Any) -> ModelType | None:
        return (
            self.db.query(self.model)
            .filter(self.model.__table__.c.id == str(id))
            .first()
        )

    def get_all(self, skip: int = 0, limit: int = 100) -> list[ModelType]:
        return self.db.query(self.model).offset(skip).limit(limit).all()

    def create(self, obj: ModelType) -> ModelType:
        self.db.add(obj)
        self.db.flush()
        return obj

    def update(self, obj: ModelType) -> ModelType:
        self.db.flush()
        return obj

    def delete(self, obj: ModelType) -> None:
        self.db.delete(obj)
        self.db.flush()
