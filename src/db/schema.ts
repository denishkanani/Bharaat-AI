import { relations } from 'drizzle-orm';
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

/* ============================================================================
 * 1. USERS (Authentication, Password Hashing, RBAC)
 * ============================================================================ */
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('member'), // 'admin' | 'developer' | 'member'
  isActive: boolean('is_active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

/* ============================================================================
 * 2. CONVERSATIONS & 3. MESSAGES
 * ============================================================================ */
export const conversations = pgTable(
  'conversations',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull().default('New Conversation'),
    modelId: text('model_id').notNull().default('auto'),
    personaId: text('persona_id').notNull().default('general'),
    pinned: boolean('pinned').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_conversations_owner_uid').on(table.ownerUid)]
);

export const messages = pgTable(
  'messages',
  {
    id: text('id').primaryKey(),
    conversationId: text('conversation_id')
      .references(() => conversations.id, { onDelete: 'cascade' })
      .notNull(),
    ownerUid: text('owner_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull(), // 'user' | 'assistant' | 'system'
    content: text('content').notNull(),
    modelName: text('model_name').notNull().default(''),
    tokenCount: integer('token_count').notNull().default(0),
    ttftMs: integer('ttft_ms'),
    totalTimeMs: integer('total_time_ms'),
    metadataJson: text('metadata_json').notNull().default('{}'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_messages_conversation_id').on(table.conversationId)]
);

/* ============================================================================
 * 4. MODELS, 5. MODEL_VERSIONS & 6. MODEL_CONFIGURATIONS
 * ============================================================================ */
export const models = pgTable('models', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  family: text('family').notNull(), // Qwen, Llama, Mistral, Gemma, DeepSeek, Flux, Whisper, etc.
  modality: text('modality').notNull().default('text'),
  provider: text('provider').notNull().default('ollama'),
  license: text('license').notNull().default('Apache-2.0'),
  parameterCount: text('parameter_count').notNull().default('7B'),
  capabilitiesJson: text('capabilities_json').notNull().default('[]'),
  minRamGb: integer('min_ram_gb').notNull().default(8),
  minVramGb: integer('min_vram_gb').notNull().default(6),
  installed: boolean('installed').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const modelVersions = pgTable(
  'model_versions',
  {
    id: serial('id').primaryKey(),
    modelId: text('model_id')
      .references(() => models.id, { onDelete: 'cascade' })
      .notNull(),
    versionTag: text('version_tag').notNull(),
    quantization: text('quantization').notNull().default('Q4_K_M'),
    storagePath: text('storage_path').notNull().default(''),
    checksumSha256: text('checksum_sha256').notNull().default(''),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_model_versions_model_id').on(table.modelId)]
);

export const modelConfigurations = pgTable(
  'model_configurations',
  {
    id: serial('id').primaryKey(),
    modelId: text('model_id')
      .references(() => models.id, { onDelete: 'cascade' })
      .notNull(),
    ownerUid: text('owner_uid').references(() => users.uid, { onDelete: 'set null' }),
    temperature: doublePrecision('temperature').notNull().default(0.4),
    maxTokens: integer('max_tokens').notNull().default(2048),
    contextLength: integer('context_length').notNull().default(8192),
    quantization: text('quantization').notNull().default('Q4_K_M'),
    kvCacheEnabled: boolean('kv_cache_enabled').notNull().default(true),
    flashAttentionEnabled: boolean('flash_attention_enabled').notNull().default(false),
    continuousBatchingEnabled: boolean('continuous_batching_enabled').notNull().default(false),
    gpuMemoryCapPct: integer('gpu_memory_cap_pct').notNull().default(85),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_model_configs_model_id').on(table.modelId)]
);

/* ============================================================================
 * 7. DATASETS & 8. TRAINING_JOBS
 * ============================================================================ */
export const datasets = pgTable(
  'datasets',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    format: text('format').notNull().default('jsonl'), // jsonl | csv | txt
    pipelineType: text('pipeline_type').notNull().default('pretrained_finetune'),
    rowCount: integer('row_count').notNull().default(0),
    validRows: integer('valid_rows').notNull().default(0),
    duplicateRows: integer('duplicate_rows').notNull().default(0),
    avgTokensPerRow: integer('avg_tokens_per_row').notNull().default(0),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
    storagePath: text('storage_path').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_datasets_owner_uid').on(table.ownerUid)]
);

export const trainingJobs = pgTable(
  'training_jobs',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    datasetId: text('dataset_id').references(() => datasets.id, { onDelete: 'set null' }),
    baseModelId: text('base_model_id').references(() => models.id, { onDelete: 'set null' }),
    pipelineType: text('pipeline_type').notNull().default('pretrained_finetune'),
    adapterMethod: text('adapter_method').notNull().default('qlora-4bit'),
    status: text('status').notNull().default('queued'),
    hyperparamsJson: text('hyperparams_json').notNull().default('{}'),
    metricsJson: text('metrics_json').notNull().default('{}'),
    checkpointPath: text('checkpoint_path').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
  },
  (table) => [index('idx_training_jobs_owner_uid').on(table.ownerUid)]
);

/* ============================================================================
 * 9. EVALUATION_RUNS, 10. EVALUATION_QUESTIONS & 11. EVALUATION_RESULTS
 * ============================================================================ */
export const evaluationQuestions = pgTable('evaluation_questions', {
  id: text('id').primaryKey(),
  bankVersion: text('bank_version').notNull().default('v1.0'),
  domain: text('domain').notNull(), // mathematics | logic | programming | science | problem_solving
  difficulty: text('difficulty').notNull().default('hard'),
  promptText: text('prompt_text').notNull(),
  referenceSolution: text('reference_solution').notNull(),
  rubricJson: text('rubric_json').notNull().default('{}'),
  maxPoints: integer('max_points').notNull().default(20),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const evaluationRuns = pgTable(
  'evaluation_runs',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid').references(() => users.uid, { onDelete: 'set null' }),
    modelId: text('model_id').references(() => models.id, { onDelete: 'set null' }),
    modelVersion: text('model_version').notNull().default('latest'),
    suiteType: text('suite_type').notNull().default('quick_five'), // quick_five | extended | custom
    overallScore: doublePrecision('overall_score').notNull().default(0),
    durationMs: integer('duration_ms').notNull().default(0),
    tokensPerSecond: doublePrecision('tokens_per_second').notNull().default(0),
    peakRamGb: doublePrecision('peak_ram_gb').notNull().default(0),
    peakVramGb: doublePrecision('peak_vram_gb').notNull().default(0),
    status: text('status').notNull().default('completed'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_eval_runs_model_id').on(table.modelId)]
);

export const evaluationResults = pgTable(
  'evaluation_results',
  {
    id: serial('id').primaryKey(),
    runId: text('run_id')
      .references(() => evaluationRuns.id, { onDelete: 'cascade' })
      .notNull(),
    questionId: text('question_id')
      .references(() => evaluationQuestions.id, { onDelete: 'set null' }),
    domain: text('domain').notNull(),
    modelResponse: text('model_response').notNull().default(''),
    score: doublePrecision('score').notNull().default(0),
    maxScore: doublePrecision('max_score').notNull().default(20),
    passed: boolean('passed').notNull().default(false),
    sandboxStdout: text('sandbox_stdout').notNull().default(''),
    errorAnalysis: text('error_analysis').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_eval_results_run_id').on(table.runId)]
);

/* ============================================================================
 * 12. KNOWLEDGE_BASES & 13. DOCUMENTS (rag_documents + rag_chunks + rag_query_logs)
 * ============================================================================ */
export const knowledgeBases = pgTable('knowledge_bases', {
  id: serial('id').primaryKey(),
  ownerUid: text('owner_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  embeddingModel: text('embedding_model').notNull().default('BAAI/bge-base-en-v1.5'),
  vectorBackend: text('vector_backend').notNull().default('faiss_hnsw'),
  rerankerModel: text('reranker_model').notNull().default('BAAI/bge-reranker-v2-m3'),
  defaultVisibility: text('default_visibility').notNull().default('private'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const ragDocuments = pgTable('rag_documents', {
  id: serial('id').primaryKey(),
  kbId: integer('kb_id')
    .references(() => knowledgeBases.id, { onDelete: 'cascade' })
    .notNull(),
  ownerUid: text('owner_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  ownerEmail: text('owner_email').notNull(),
  title: text('title').notNull(),
  filename: text('filename').notNull(),
  fileFormat: text('file_format').notNull(),
  category: text('category').notNull().default('Technical Spec'),
  department: text('department').notNull().default('Engineering'),
  tagsJson: text('tags_json').notNull().default('[]'),
  visibility: text('visibility').notNull().default('private'),
  allowedEmailsJson: text('allowed_emails_json').notNull().default('[]'),
  rawCharCount: integer('raw_char_count').notNull().default(0),
  cleanCharCount: integer('clean_char_count').notNull().default(0),
  chunkCount: integer('chunk_count').notNull().default(0),
  contentHash: text('content_hash').notNull(),
  cleanedContent: text('cleaned_content').notNull(),
  embeddingModel: text('embedding_model').notNull().default('BAAI/bge-base-en-v1.5'),
  embeddingDim: integer('embedding_dim').notNull().default(128),
  indexStatus: text('index_status').notNull().default('indexed'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const ragChunks = pgTable('rag_chunks', {
  id: serial('id').primaryKey(),
  documentId: integer('document_id')
    .references(() => ragDocuments.id, { onDelete: 'cascade' })
    .notNull(),
  kbId: integer('kb_id')
    .references(() => knowledgeBases.id, { onDelete: 'cascade' })
    .notNull(),
  chunkIndex: integer('chunk_index').notNull(),
  content: text('content').notNull(),
  tokenCount: integer('token_count').notNull().default(0),
  pageOrSection: text('page_or_section').notNull().default('Section 1'),
  metadataJson: text('metadata_json').notNull().default('{}'),
  embeddingJson: text('embedding_json').notNull().default('[]'),
  embeddingProvider: text('embedding_provider').notNull().default('local_dense_bge_fallback'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const ragQueryLogs = pgTable('rag_query_logs', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  kbId: integer('kb_id').references(() => knowledgeBases.id, { onDelete: 'set null' }),
  queryText: text('query_text').notNull(),
  searchMode: text('search_mode').notNull().default('hybrid'),
  rerankerEnabled: boolean('reranker_enabled').notNull().default(true),
  citationsCount: integer('citations_count').notNull().default(0),
  verificationScore: integer('verification_score').notNull().default(0),
  latencyMs: integer('latency_ms').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

/* ============================================================================
 * 14. AGENT_TASKS (+ existing agent_runs, agent_memories, agent_schedules)
 * ============================================================================ */
export const agentRuns = pgTable('agent_runs', {
  id: text('id').primaryKey(),
  ownerUid: text('owner_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  mode: text('mode').notNull().default('single'),
  goal: text('goal').notNull(),
  status: text('status').notNull().default('queued'),
  payloadJson: text('payload_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const agentTasks = pgTable(
  'agent_tasks',
  {
    id: text('id').primaryKey(),
    runId: text('run_id').references(() => agentRuns.id, { onDelete: 'cascade' }),
    ownerUid: text('owner_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    agentRole: text('agent_role').notNull().default('orchestrator'),
    toolName: text('tool_name').notNull().default('planner'),
    goal: text('goal').notNull(),
    status: text('status').notNull().default('pending'), // pending | awaiting_approval | running | completed | failed
    requiresApproval: boolean('requires_approval').notNull().default(false),
    approvedByUid: text('approved_by_uid').references(() => users.uid, { onDelete: 'set null' }),
    inputJson: text('input_json').notNull().default('{}'),
    outputJson: text('output_json').notNull().default('{}'),
    durationMs: integer('duration_ms').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_agent_tasks_owner_uid').on(table.ownerUid)]
);

export const agentMemories = pgTable('agent_memories', {
  id: text('id').primaryKey(),
  ownerUid: text('owner_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  kind: text('kind').notNull().default('semantic'),
  scope: text('scope').notNull().default('global'),
  agentRole: text('agent_role').notNull().default('orchestrator'),
  key: text('key').notNull(),
  content: text('content').notNull(),
  tagsJson: text('tags_json').notNull().default('[]'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const agentSchedules = pgTable('agent_schedules', {
  id: text('id').primaryKey(),
  ownerUid: text('owner_uid')
    .references(() => users.uid, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  goal: text('goal').notNull(),
  mode: text('mode').notNull().default('single'),
  cadence: text('cadence').notNull().default('every_15m'),
  enabled: boolean('enabled').notNull().default(true),
  requireApproval: boolean('require_approval').notNull().default(true),
  lastRunAt: timestamp('last_run_at'),
  nextRunAt: timestamp('next_run_at'),
  runCount: integer('run_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

/* ============================================================================
 * 15. GENERATED_MEDIA
 * ============================================================================ */
export const generatedMedia = pgTable(
  'generated_media',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .references(() => users.uid, { onDelete: 'cascade' })
      .notNull(),
    mediaType: text('media_type').notNull(), // image | video | audio
    engine: text('engine').notNull().default('comfyui'),
    modelName: text('model_name').notNull().default(''),
    prompt: text('prompt').notNull().default(''),
    storagePath: text('storage_path').notNull().default(''),
    mimeType: text('mime_type').notNull().default('image/png'),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
    metadataJson: text('metadata_json').notNull().default('{}'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_generated_media_owner_uid').on(table.ownerUid)]
);

/* ============================================================================
 * 16. SYSTEM_LOGS (Security Audit Trail, Injection Blocks, Auth & Ops Events)
 * ============================================================================ */
export const systemLogs = pgTable(
  'system_logs',
  {
    id: serial('id').primaryKey(),
    actorUid: text('actor_uid').references(() => users.uid, { onDelete: 'set null' }),
    actorEmail: text('actor_email').notNull().default('anonymous'),
    category: text('category').notNull(), // auth | security | database | inference | upload | agent | deployment
    severity: text('severity').notNull().default('info'), // info | warn | critical
    action: text('action').notNull(),
    resource: text('resource').notNull().default(''),
    ipAddress: text('ip_address').notNull().default(''),
    detailsJson: text('details_json').notNull().default('{}'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_system_logs_category').on(table.category),
    index('idx_system_logs_created_at').on(table.createdAt),
  ]
);

/* ============================================================================
 * DRIZZLE RELATIONS
 * ============================================================================ */
export const usersRelations = relations(users, ({ many }) => ({
  conversations: many(conversations),
  messages: many(messages),
  datasets: many(datasets),
  trainingJobs: many(trainingJobs),
  evaluationRuns: many(evaluationRuns),
  knowledgeBases: many(knowledgeBases),
  documents: many(ragDocuments),
  queryLogs: many(ragQueryLogs),
  agentRuns: many(agentRuns),
  agentTasks: many(agentTasks),
  agentMemories: many(agentMemories),
  agentSchedules: many(agentSchedules),
  generatedMedia: many(generatedMedia),
  systemLogs: many(systemLogs),
}));

export const conversationsRelations = relations(conversations, ({ one, many }) => ({
  owner: one(users, {
    fields: [conversations.ownerUid],
    references: [users.uid],
  }),
  messages: many(messages),
}));

export const messagesRelations = relations(messages, ({ one }) => ({
  conversation: one(conversations, {
    fields: [messages.conversationId],
    references: [conversations.id],
  }),
  owner: one(users, {
    fields: [messages.ownerUid],
    references: [users.uid],
  }),
}));

export const modelsRelations = relations(models, ({ many }) => ({
  versions: many(modelVersions),
  configurations: many(modelConfigurations),
  trainingJobs: many(trainingJobs),
  evaluationRuns: many(evaluationRuns),
}));

export const modelVersionsRelations = relations(modelVersions, ({ one }) => ({
  model: one(models, {
    fields: [modelVersions.modelId],
    references: [models.id],
  }),
}));

export const modelConfigurationsRelations = relations(modelConfigurations, ({ one }) => ({
  model: one(models, {
    fields: [modelConfigurations.modelId],
    references: [models.id],
  }),
  owner: one(users, {
    fields: [modelConfigurations.ownerUid],
    references: [users.uid],
  }),
}));

export const datasetsRelations = relations(datasets, ({ one, many }) => ({
  owner: one(users, {
    fields: [datasets.ownerUid],
    references: [users.uid],
  }),
  trainingJobs: many(trainingJobs),
}));

export const trainingJobsRelations = relations(trainingJobs, ({ one }) => ({
  owner: one(users, {
    fields: [trainingJobs.ownerUid],
    references: [users.uid],
  }),
  dataset: one(datasets, {
    fields: [trainingJobs.datasetId],
    references: [datasets.id],
  }),
  baseModel: one(models, {
    fields: [trainingJobs.baseModelId],
    references: [models.id],
  }),
}));

export const evaluationRunsRelations = relations(evaluationRuns, ({ one, many }) => ({
  owner: one(users, {
    fields: [evaluationRuns.ownerUid],
    references: [users.uid],
  }),
  model: one(models, {
    fields: [evaluationRuns.modelId],
    references: [models.id],
  }),
  results: many(evaluationResults),
}));

export const evaluationResultsRelations = relations(evaluationResults, ({ one }) => ({
  run: one(evaluationRuns, {
    fields: [evaluationResults.runId],
    references: [evaluationRuns.id],
  }),
  question: one(evaluationQuestions, {
    fields: [evaluationResults.questionId],
    references: [evaluationQuestions.id],
  }),
}));

export const knowledgeBasesRelations = relations(knowledgeBases, ({ one, many }) => ({
  owner: one(users, {
    fields: [knowledgeBases.ownerUid],
    references: [users.uid],
  }),
  documents: many(ragDocuments),
  chunks: many(ragChunks),
}));

export const ragDocumentsRelations = relations(ragDocuments, ({ one, many }) => ({
  knowledgeBase: one(knowledgeBases, {
    fields: [ragDocuments.kbId],
    references: [knowledgeBases.id],
  }),
  owner: one(users, {
    fields: [ragDocuments.ownerUid],
    references: [users.uid],
  }),
  chunks: many(ragChunks),
}));

export const ragChunksRelations = relations(ragChunks, ({ one }) => ({
  document: one(ragDocuments, {
    fields: [ragChunks.documentId],
    references: [ragDocuments.id],
  }),
  knowledgeBase: one(knowledgeBases, {
    fields: [ragChunks.kbId],
    references: [knowledgeBases.id],
  }),
}));

export const agentRunsRelations = relations(agentRuns, ({ one, many }) => ({
  owner: one(users, {
    fields: [agentRuns.ownerUid],
    references: [users.uid],
  }),
  tasks: many(agentTasks),
}));

export const agentTasksRelations = relations(agentTasks, ({ one }) => ({
  run: one(agentRuns, {
    fields: [agentTasks.runId],
    references: [agentRuns.id],
  }),
  owner: one(users, {
    fields: [agentTasks.ownerUid],
    references: [users.uid],
  }),
}));

export const agentMemoriesRelations = relations(agentMemories, ({ one }) => ({
  owner: one(users, {
    fields: [agentMemories.ownerUid],
    references: [users.uid],
  }),
}));

export const agentSchedulesRelations = relations(agentSchedules, ({ one }) => ({
  owner: one(users, {
    fields: [agentSchedules.ownerUid],
    references: [users.uid],
  }),
}));

export const generatedMediaRelations = relations(generatedMedia, ({ one }) => ({
  owner: one(users, {
    fields: [generatedMedia.ownerUid],
    references: [users.uid],
  }),
}));

export const systemLogsRelations = relations(systemLogs, ({ one }) => ({
  actor: one(users, {
    fields: [systemLogs.actorUid],
    references: [users.uid],
  }),
}));
