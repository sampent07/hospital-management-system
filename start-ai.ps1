# ===================================================
# Script khởi động AI Service - Hospital Management System
# Chạy: powershell -ExecutionPolicy Bypass -File start-ai.ps1
# ===================================================
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$python = "$root\.venv\Scripts\python.exe"
$aiDir = "$root\ai-service"

Write-Host "=== AI SERVICE: Smart OPD Orchestration ===" -ForegroundColor Cyan
Write-Host "Python: $python" -ForegroundColor Gray
Write-Host "AI Dir: $aiDir" -ForegroundColor Gray
Write-Host ""

Set-Location $aiDir

Write-Host "Khoi dong Uvicorn tren port 8001..." -ForegroundColor Yellow
Write-Host "Docs: http://localhost:8001/docs" -ForegroundColor Green
Write-Host ""

& $python -m uvicorn app.main:app --reload --port 8001
