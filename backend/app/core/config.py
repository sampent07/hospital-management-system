from pydantic_settings import BaseSettings
from typing import List
from pathlib import Path


PROJECT_ROOT_ENV = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    PROJECT_NAME: str = "Smart OPD Orchestration Platform"
    API_V1_STR: str = "/api/v1"
    
    # Cấu hình Database (Hỗ trợ SQLite cho local dev và PostgreSQL qua psycopg2 khi chạy Docker)
    DATABASE_URL: str = "sqlite:///./hospital.db"
    
    # Bảo mật JWT
    SECRET_KEY: str = "smart-opd-super-secret-key-change-in-production-2026"
    ALGORITHM: str = "HS256"
    DEMO_MODE: bool = False
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 10080  # 7 ngày (tránh hết hạn phiên khi test/demo)
    PATIENT_DEMO_VERIFICATION_TTL_MINUTES: int = 10

    # OTP delivery: demo mode returns the code to the UI; Gmail SMTP is opt-in.
    OTP_EMAIL_ENABLED: bool = False
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_APP_PASSWORD: str = ""
    SMTP_FROM_EMAIL: str = ""
    SMTP_FROM_NAME: str = "Smart OPD"
    
    # CORS
    BACKEND_CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://localhost:3001",
        "http://localhost:5173",
        "http://localhost:5174",
        "*"
    ]
    
    # Dịch vụ AI Service
    AI_SERVICE_URL: str = "http://localhost:8001"
    
    # CẤU HÌNH NGHIỆP VỤ BẤT BIẾN (Theo DOMAIN_RULES.md)
    AI_INFERENCE_TIMEOUT_MS: int = 500  # Thời gian tối đa 1 lần suy luận AI
    ROUTE_COMPUTE_TIMEOUT_MS: int = 3000  # Thời gian tối đa tính toàn bộ lộ trình
    REALTIME_PROPAGATION_SECONDS: int = 2  # Mục tiêu cập nhật realtime tới UI
    ROUTE_MIN_IMPROVEMENT_MINUTES: int = 3  # Chỉ đề xuất lộ trình mới khi tiết kiệm >= 3 phút
    ROUTE_RECALC_COOLDOWN_SECONDS: int = 30  # Giãn cách giữa 2 lần tính lại
    WAIT_RETRY_SECONDS: int = 60  # Thử lại sau khi hàng đợi đầy
    STATUS_UNDO_WINDOW_SECONDS: int = 60  # Cửa sổ thời gian cho phép hoàn tác trạng thái
    IN_PROGRESS_AUTO_COMPLETE_SECONDS: int = 3600  # Tự hoàn tất sau 60 phút
    OVERDUE_FACTOR: float = 1.5  # Hệ số cảnh báo quá hạn
    FACILITY_TIMEZONE: str = "Asia/Ho_Chi_Minh"  # Múi giờ cơ sở
    
    class Config:
        case_sensitive = True
        env_file = PROJECT_ROOT_ENV
        extra = "allow"


settings = Settings()
