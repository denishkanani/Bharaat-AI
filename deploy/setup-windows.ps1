<#
.SYNOPSIS
  Bharat AI — Local Windows 10/11 Development Setup & Hardware Inspection Script
.DESCRIPTION
  Inspects Windows OS, CPU, RAM, Disk, NVIDIA GPU/CUDA, Python, and Node.js,
  installs project dependencies, and prepares local self-hosted inference without
  downloading large weights automatically.
#>

$ErrorActionPreference = "Stop"

Write-Host "=== Bharat AI Phase 1: Windows Hardware Inspection ===" -ForegroundColor Cyan
$os = Get-CimInstance Win32_OperatingSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$disk = Get-PSDrive -Name C
Write-Host ("OS:       " + $os.Caption + " (" + $os.Version + ")")
Write-Host ("CPU:      " + $cpu.Name + " (" + $cpu.NumberOfLogicalProcessors + " threads)")
Write-Host ("RAM:      " + [math]::Round($os.TotalVisibleMemorySize / 1MB, 2) + " GB")
Write-Host ("Disk C::  " + [math]::Round($disk.Free / 1GB, 1) + " GB free")

if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
    nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader
} else {
    Write-Host "GPU:      No NVIDIA CUDA GPU detected (CPU GGUF mode recommended)" -ForegroundColor Yellow
}

Write-Host "`n=== Checking Runtimes ===" -ForegroundColor Cyan
node --version
python --version

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "Created .env from .env.example — fill in PostgreSQL credentials before starting." -ForegroundColor Yellow
}

Write-Host "`n=== Installing Node.js & Python Dependencies ===" -ForegroundColor Cyan
npm install
python -m venv backend\.venv
& backend\.venv\Scripts\pip.exe install -r backend\requirements.txt

Write-Host "`n=== Running Verification Tests ===" -ForegroundColor Cyan
npm run lint
npx tsx --test src/utils/securityCore.test.ts src/utils/performanceCore.test.ts

Write-Host "`nSetup complete! Launch dev server with: npm run dev" -ForegroundColor Green
Write-Host "Optional: Pull an open-weight model explicitly when ready: ollama pull qwen2.5:7b-instruct-q4_K_M"
