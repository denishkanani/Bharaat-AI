#!/usr/bin/env bash
# Bharat AI — Production Linux Deployment Script (CPU or NVIDIA CUDA GPU auto-detect)
set -euo pipefail

echo "=== Bharat AI Linux Production Deployer ==="
uname -a
echo "CPU Cores: $(nproc)"
free -h | awk '/^Mem:/ {print "Memory: " $2 " total, " $7 " available"}'
df -h / | awk 'NR==2 {print "Disk (/): " $4 " available of " $2}'

if [[ ! -f ".env" ]]; then
  echo "ERROR: .env file missing. Copy .env.example to .env and configure SQL_PASSWORD + BHARAT_DOMAIN."
  exit 1
fi

COMPOSE_FILES=(-f deploy/docker-compose.cpu.yml)
if command -v nvidia-smi >/dev/null 2>&1 && nvidia-smi >/dev/null 2>&1; then
  echo "NVIDIA GPU detected — enabling CUDA GPU container profile (vLLM + ComfyUI + Faster-Whisper)."
  COMPOSE_FILES+=(-f deploy/docker-compose.gpu.yml)
else
  echo "No NVIDIA GPU detected — deploying CPU-optimized self-hosted stack."
fi

docker compose "${COMPOSE_FILES[@]}" pull
docker compose "${COMPOSE_FILES[@]}" up -d --remove-orphans

echo "=== Verifying Health Endpoint ==="
sleep 4
curl -fsS http://127.0.0.1:3000/api/health || echo "Web server still warming up — check docker compose logs web"
echo "Deployment complete. Never downloads large model weights without explicit operator action."
