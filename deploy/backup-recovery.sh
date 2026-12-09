#!/usr/bin/env bash
# Bharat AI — PostgreSQL Backup, Recovery & Model Weight Storage Integrity Script
set -euo pipefail

ACTION="${1:-backup}"
BACKUP_DIR="${BHARAT_BACKUP_DIR:-./backups}"
MODEL_STORAGE_DIR="${BHARAT_MODEL_STORAGE:-./data/models}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

mkdir -p "$BACKUP_DIR"

case "$ACTION" in
  backup)
    OUT_SQL="${BACKUP_DIR}/bharat_pg_${TIMESTAMP}.sql.gz"
    echo "Backing up PostgreSQL database '${SQL_DB_NAME:-bharat_ai}' -> ${OUT_SQL}"
    PGPASSWORD="${SQL_PASSWORD:?Set SQL_PASSWORD}" pg_dump \
      -h "${SQL_HOST:-127.0.0.1}" \
      -U "${SQL_USER:-bharat}" \
      -d "${SQL_DB_NAME:-bharat_ai}" \
      --clean --if-exists --no-owner | gzip -9 > "$OUT_SQL"
    sha256sum "$OUT_SQL" > "${OUT_SQL}.sha256"

    if [[ -d "$MODEL_STORAGE_DIR" ]]; then
      MANIFEST="${BACKUP_DIR}/model_weights_${TIMESTAMP}.sha256"
      find "$MODEL_STORAGE_DIR" -type f -exec sha256sum {} + > "$MANIFEST" || true
      echo "Saved model storage checksum manifest -> ${MANIFEST}"
    fi
    echo "Backup completed and checksummed successfully."
    ;;

  restore)
    ARCHIVE="${2:?Provide backup .sql.gz file path to restore}"
    if [[ -f "${ARCHIVE}.sha256" ]]; then
      sha256sum -c "${ARCHIVE}.sha256"
    fi
    echo "Restoring PostgreSQL backup from ${ARCHIVE}..."
    gunzip -c "$ARCHIVE" | PGPASSWORD="${SQL_PASSWORD:?Set SQL_PASSWORD}" psql \
      -h "${SQL_HOST:-127.0.0.1}" \
      -U "${SQL_USER:-bharat}" \
      -d "${SQL_DB_NAME:-bharat_ai}"
    echo "PostgreSQL restore complete."
    ;;

  *)
    echo "Usage: $0 {backup|restore <archive.sql.gz>}"
    exit 1
    ;;
esac
