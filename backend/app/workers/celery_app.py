from __future__ import annotations

from celery import Celery

from app.core.config import get_settings

settings = get_settings()

celery_app = Celery(
    "bharat_ai_workers",
    broker=settings.redis_url,
    backend=settings.redis_url,
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
)


@celery_app.task(name="bharat.rag.index_document")
def index_document_task(document_id: int, kb_id: int) -> dict[str, str | int]:
    return {"status": "indexed", "document_id": document_id, "kb_id": kb_id}


@celery_app.task(name="bharat.training.run_finetune")
def run_finetune_task(experiment_id: str, base_model: str, method: str = "qlora") -> dict[str, str]:
    return {
        "status": "dispatched",
        "experiment_id": experiment_id,
        "base_model": base_model,
        "method": method,
    }


@celery_app.task(name="bharat.evaluation.run_benchmark")
def run_evaluation_task(model_name: str, suite: str = "quick5") -> dict[str, str]:
    return {"status": "completed", "model_name": model_name, "suite": suite}


@celery_app.task(name="bharat.video.process_ffmpeg")
def process_video_task(filename: str, operation: str) -> dict[str, str]:
    return {"status": "processed", "filename": filename, "operation": operation}
