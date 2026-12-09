"""Initial 16-table relational PostgreSQL schema for Bharat AI.

Revision ID: 0001_initial_16_tables
Revises:
Create Date: 2026-12-08
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0001_initial_16_tables"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("uid", sa.String(128), nullable=False, unique=True),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("display_name", sa.String(255), nullable=False, server_default=""),
        sa.Column("password_hash", sa.Text(), nullable=True),
        sa.Column("role", sa.String(32), nullable=False, server_default="member"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "conversations",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("owner_uid", sa.String(128), sa.ForeignKey("users.uid", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(255), nullable=False, server_default="New Conversation"),
        sa.Column("model_id", sa.String(128), nullable=False, server_default="auto"),
        sa.Column("persona_id", sa.String(64), nullable=False, server_default="general"),
        sa.Column("pinned", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("idx_conversations_owner_uid", "conversations", ["owner_uid"])

    op.create_table(
        "messages",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("conversation_id", sa.String(64), sa.ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("owner_uid", sa.String(128), sa.ForeignKey("users.uid", ondelete="CASCADE"), nullable=False),
        sa.Column("role", sa.String(24), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("model_name", sa.String(128), nullable=False, server_default=""),
        sa.Column("token_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("ttft_ms", sa.Integer(), nullable=True),
        sa.Column("total_time_ms", sa.Integer(), nullable=True),
        sa.Column("metadata_json", sa.Text(), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("idx_messages_conversation_id", "messages", ["conversation_id"])

    op.create_table(
        "models",
        sa.Column("id", sa.String(128), primary_key=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("family", sa.String(64), nullable=False),
        sa.Column("modality", sa.String(32), nullable=False, server_default="text"),
        sa.Column("provider", sa.String(32), nullable=False, server_default="ollama"),
        sa.Column("license", sa.String(64), nullable=False, server_default="Apache-2.0"),
        sa.Column("parameter_count", sa.String(32), nullable=False, server_default="7B"),
        sa.Column("capabilities_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("min_ram_gb", sa.Integer(), nullable=False, server_default="8"),
        sa.Column("min_vram_gb", sa.Integer(), nullable=False, server_default="6"),
        sa.Column("installed", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "model_versions",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("model_id", sa.String(128), sa.ForeignKey("models.id", ondelete="CASCADE"), nullable=False),
        sa.Column("version_tag", sa.String(64), nullable=False),
        sa.Column("quantization", sa.String(32), nullable=False, server_default="Q4_K_M"),
        sa.Column("storage_path", sa.Text(), nullable=False, server_default=""),
        sa.Column("checksum_sha256", sa.String(128), nullable=False, server_default=""),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "model_configurations",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("model_id", sa.String(128), sa.ForeignKey("models.id", ondelete="CASCADE"), nullable=False),
        sa.Column("owner_uid", sa.String(128), sa.ForeignKey("users.uid", ondelete="SET NULL"), nullable=True),
        sa.Column("temperature", sa.Float(), nullable=False, server_default="0.4"),
        sa.Column("max_tokens", sa.Integer(), nullable=False, server_default="2048"),
        sa.Column("context_length", sa.Integer(), nullable=False, server_default="8192"),
        sa.Column("quantization", sa.String(32), nullable=False, server_default="Q4_K_M"),
        sa.Column("kv_cache_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("flash_attention_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("continuous_batching_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("gpu_memory_cap_pct", sa.Integer(), nullable=False, server_default="85"),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "datasets",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("owner_uid", sa.String(128), sa.ForeignKey("users.uid", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("format", sa.String(16), nullable=False, server_default="jsonl"),
        sa.Column("pipeline_type", sa.String(64), nullable=False, server_default="pretrained_finetune"),
        sa.Column("row_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("valid_rows", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("duplicate_rows", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("avg_tokens_per_row", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("storage_path", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "training_jobs",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("owner_uid", sa.String(128), sa.ForeignKey("users.uid", ondelete="CASCADE"), nullable=False),
        sa.Column("dataset_id", sa.String(64), sa.ForeignKey("datasets.id", ondelete="SET NULL"), nullable=True),
        sa.Column("base_model_id", sa.String(128), sa.ForeignKey("models.id", ondelete="SET NULL"), nullable=True),
        sa.Column("pipeline_type", sa.String(64), nullable=False, server_default="pretrained_finetune"),
        sa.Column("adapter_method", sa.String(32), nullable=False, server_default="qlora-4bit"),
        sa.Column("status", sa.String(32), nullable=False, server_default="queued"),
        sa.Column("hyperparams_json", sa.Text(), nullable=False, server_default="{}"),
        sa.Column("metrics_json", sa.Text(), nullable=False, server_default="{}"),
        sa.Column("checkpoint_path", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "evaluation_questions",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("bank_version", sa.String(32), nullable=False, server_default="v1.0"),
        sa.Column("domain", sa.String(32), nullable=False),
        sa.Column("difficulty", sa.String(24), nullable=False, server_default="hard"),
        sa.Column("prompt_text", sa.Text(), nullable=False),
        sa.Column("reference_solution", sa.Text(), nullable=False),
        sa.Column("rubric_json", sa.Text(), nullable=False, server_default="{}"),
        sa.Column("max_points", sa.Integer(), nullable=False, server_default="20"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "evaluation_runs",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("owner_uid", sa.String(128), sa.ForeignKey("users.uid", ondelete="SET NULL"), nullable=True),
        sa.Column("model_id", sa.String(128), sa.ForeignKey("models.id", ondelete="SET NULL"), nullable=True),
        sa.Column("model_version", sa.String(64), nullable=False, server_default="latest"),
        sa.Column("suite_type", sa.String(32), nullable=False, server_default="quick_five"),
        sa.Column("overall_score", sa.Float(), nullable=False, server_default="0"),
        sa.Column("duration_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("tokens_per_second", sa.Float(), nullable=False, server_default="0"),
        sa.Column("peak_ram_gb", sa.Float(), nullable=False, server_default="0"),
        sa.Column("peak_vram_gb", sa.Float(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(32), nullable=False, server_default="completed"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "evaluation_results",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("run_id", sa.String(64), sa.ForeignKey("evaluation_runs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("question_id", sa.String(64), sa.ForeignKey("evaluation_questions.id", ondelete="SET NULL"), nullable=True),
        sa.Column("domain", sa.String(32), nullable=False),
        sa.Column("model_response", sa.Text(), nullable=False, server_default=""),
        sa.Column("score", sa.Float(), nullable=False, server_default="0"),
        sa.Column("max_score", sa.Float(), nullable=False, server_default="20"),
        sa.Column("passed", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("sandbox_stdout", sa.Text(), nullable=False, server_default=""),
        sa.Column("error_analysis", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "knowledge_bases",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("owner_uid", sa.String(128), sa.ForeignKey("users.uid", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("embedding_model", sa.String(128), nullable=False, server_default="BAAI/bge-base-en-v1.5"),
        sa.Column("vector_backend", sa.String(32), nullable=False, server_default="faiss_hnsw"),
        sa.Column("reranker_model", sa.String(128), nullable=False, server_default="BAAI/bge-reranker-v2-m3"),
        sa.Column("default_visibility", sa.String(24), nullable=False, server_default="private"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "rag_documents",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("kb_id", sa.Integer(), sa.ForeignKey("knowledge_bases.id", ondelete="CASCADE"), nullable=False),
        sa.Column("owner_uid", sa.String(128), sa.ForeignKey("users.uid", ondelete="CASCADE"), nullable=False),
        sa.Column("owner_email", sa.String(255), nullable=False),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("filename", sa.String(255), nullable=False),
        sa.Column("file_format", sa.String(24), nullable=False),
        sa.Column("visibility", sa.String(24), nullable=False, server_default="private"),
        sa.Column("content_hash", sa.String(128), nullable=False),
        sa.Column("cleaned_content", sa.Text(), nullable=False),
        sa.Column("chunk_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "agent_tasks",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("owner_uid", sa.String(128), sa.ForeignKey("users.uid", ondelete="CASCADE"), nullable=False),
        sa.Column("agent_role", sa.String(48), nullable=False, server_default="orchestrator"),
        sa.Column("tool_name", sa.String(64), nullable=False, server_default="planner"),
        sa.Column("goal", sa.Text(), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="pending"),
        sa.Column("requires_approval", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("approved_by_uid", sa.String(128), sa.ForeignKey("users.uid", ondelete="SET NULL"), nullable=True),
        sa.Column("input_json", sa.Text(), nullable=False, server_default="{}"),
        sa.Column("output_json", sa.Text(), nullable=False, server_default="{}"),
        sa.Column("duration_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "generated_media",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("owner_uid", sa.String(128), sa.ForeignKey("users.uid", ondelete="CASCADE"), nullable=False),
        sa.Column("media_type", sa.String(24), nullable=False),
        sa.Column("engine", sa.String(48), nullable=False, server_default="comfyui"),
        sa.Column("model_name", sa.String(128), nullable=False, server_default=""),
        sa.Column("prompt", sa.Text(), nullable=False, server_default=""),
        sa.Column("storage_path", sa.Text(), nullable=False, server_default=""),
        sa.Column("mime_type", sa.String(64), nullable=False, server_default="image/png"),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("metadata_json", sa.Text(), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "system_logs",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("actor_uid", sa.String(128), sa.ForeignKey("users.uid", ondelete="SET NULL"), nullable=True),
        sa.Column("actor_email", sa.String(255), nullable=False, server_default="anonymous"),
        sa.Column("category", sa.String(32), nullable=False),
        sa.Column("severity", sa.String(16), nullable=False, server_default="info"),
        sa.Column("action", sa.String(128), nullable=False),
        sa.Column("resource", sa.String(255), nullable=False, server_default=""),
        sa.Column("ip_address", sa.String(64), nullable=False, server_default=""),
        sa.Column("details_json", sa.Text(), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    for tbl in [
        "system_logs",
        "generated_media",
        "agent_tasks",
        "rag_documents",
        "knowledge_bases",
        "evaluation_results",
        "evaluation_runs",
        "evaluation_questions",
        "training_jobs",
        "datasets",
        "model_configurations",
        "model_versions",
        "models",
        "messages",
        "conversations",
        "users",
    ]:
        op.drop_table(tbl)
