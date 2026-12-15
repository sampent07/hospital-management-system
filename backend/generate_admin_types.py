"""Sinh kiểu TypeScript từ OpenAPI, không kết nối CSDL hoặc thêm thư viện."""

from pathlib import Path

from fastapi import FastAPI

from app.api.v1.admin_router import router
from app.api.v1.auth_router import router as auth_router
from app.api.v1.company_account_router import router as company_account_router
from app.api.v1.company_online_router import router as company_online_router
from app.api.v1.enterprise_router import router as enterprise_router
from app.api.v1.management_router import router as management_router


def typescript(schema: dict) -> str:
    """Đổi schema OpenAPI thành kiểu TypeScript; trả chuỗi, không thay đổi schema."""
    if "$ref" in schema:
        return schema["$ref"].split("/")[-1]
    if "anyOf" in schema or "oneOf" in schema:
        return " | ".join(
            typescript(part) for part in schema.get("anyOf", schema.get("oneOf", []))
        )
    if "const" in schema:
        import json

        return json.dumps(schema["const"])
    if "enum" in schema:
        import json

        return " | ".join(json.dumps(value) for value in schema["enum"])
    kind = str(schema.get("type", ""))
    if kind == "array":
        return f"Array<{typescript(schema['items'])}>"
    if kind == "object":
        if "properties" in schema:
            required = schema.get("required", [])
            return (
                "{\n"
                + "\n".join(
                    f'  "{key}"{"" if key in required else "?"}: {typescript(value)};'
                    for key, value in schema["properties"].items()
                )
                + "\n}"
            )
        extra = schema.get("additionalProperties", {})
        return f"Record<string, {typescript(extra) if isinstance(extra, dict) else 'unknown'}>"
    return {
        "string": "string",
        "integer": "number",
        "number": "number",
        "boolean": "boolean",
        "null": "null",
    }.get(kind, "unknown")


if __name__ == "__main__":
    app = FastAPI()
    app.include_router(router)
    app.include_router(management_router)
    app.include_router(enterprise_router)
    app.include_router(auth_router)
    app.include_router(company_online_router)
    app.include_router(company_account_router)
    schemas = app.openapi()["components"]["schemas"]
    text = "// Tự động sinh bởi backend/generate_admin_types.py. Không sửa tay.\n"
    for name, schema in schemas.items():
        text += f"export type {name} = {typescript(schema)};\n\n"
    destination = (
        Path(__file__).resolve().parents[1]
        / "frontend/web-staff/src/types/admin-api.ts"
    )
    destination.write_text(text, encoding="utf-8")
    print(f"Generated {len(schemas)} OpenAPI types")
