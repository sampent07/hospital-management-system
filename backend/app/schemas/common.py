from typing import Any

from pydantic import BaseModel


class StandardErrorResponse(BaseModel):
    code: str
    message: str
    details: dict[str, Any] = {}


class MessageResponse(BaseModel):
    success: bool = True
    message: str


class PaginatedResponse[T](BaseModel):
    items: list[T]
    total: int
    page: int
    page_size: int
