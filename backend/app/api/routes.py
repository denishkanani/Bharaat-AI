from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from app.ml.llm.engine import stream_open_weight_chat
from app.monitoring.telemetry import monitor
from app.schemas.contracts import ChatRequest, JobSubmissionOut, OptimizationConfigSchema
from app.security.auth import AuthenticatedUser, require_auth
from app.services.container import services
from app.workers.celery_app import run_evaluation_task, run_finetune_task

router = APIRouter(prefix="/api/v1", tags=["bharat-ai"])
active_optimization = OptimizationConfigSchema()


@router.get("/health")
def health() -> dict[str, object]:
    return {
        "ok": True,
        "paid_third_party_apis": False,
        "hardware": monitor.probe_hardware().model_dump(),
    }


@router.post("/chat/stream")
async def chat_stream(req: ChatRequest) -> StreamingResponse:
    route = (
        {"task": "manual", "model": req.model_name}
        if req.routing_mode == "manual" and req.model_name
        else services.route_prompt(req.messages[-1].content)
    )
    payload = [m.model_dump() for m in req.messages]
    return StreamingResponse(
        stream_open_weight_chat(payload, route["model"], req.temperature, req.max_tokens),
        media_type="text/event-stream",
    )


@router.get("/monitoring/performance")
def get_performance() -> dict[str, object]:
    return {
        "hardware": monitor.probe_hardware().model_dump(),
        "aggregates": monitor.summary(),
        "optimization": active_optimization.model_dump(),
    }


@router.put("/monitoring/optimization")
def update_optimization(
    cfg: OptimizationConfigSchema,
    _user: AuthenticatedUser = Depends(require_auth),
) -> OptimizationConfigSchema:
    global active_optimization
    active_optimization = cfg
    return active_optimization


@router.post("/jobs/training", response_model=JobSubmissionOut)
def dispatch_training(
    experiment_id: str,
    base_model: str,
    _user: AuthenticatedUser = Depends(require_auth),
) -> JobSubmissionOut:
    task = run_finetune_task.delay(experiment_id, base_model)
    return JobSubmissionOut(task_id=str(task.id), queue="training", status="queued")


@router.post("/jobs/evaluation", response_model=JobSubmissionOut)
def dispatch_evaluation(
    model_name: str,
    _user: AuthenticatedUser = Depends(require_auth),
) -> JobSubmissionOut:
    task = run_evaluation_task.delay(model_name)
    return JobSubmissionOut(task_id=str(task.id), queue="evaluation", status="queued")
