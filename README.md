# Bharat AI

An independent, self-hosted multimodal AI platform exploring local open-weight models, AI-assisted workflows, knowledge retrieval, media tools, and model operations.

> This repository is a software project and learning prototype. Full inference capabilities depend on the local model engines and hardware configured by the person running it.

## Project Focus

Bharat AI brings several AI workflows into one workspace, with an emphasis on local model execution and configurable model routing.

## Main Workspace Areas

- **AI Chat Workspace** — conversations, personas, model selection, and streamed responses.
- **Model Router** — routes tasks according to model capabilities and the configured local engine status.
- **Knowledge Vault (RAG)** — document ingestion, retrieval, and grounded answers with source references.
- **Agent Studio** — agent runs, approval decisions, memory, and scheduled tasks.
- **Code Studio** — coding-oriented workspace and generated artifacts.
- **Prompt Studio** — prompt design and reusable prompt workflows.
- **Media Studio** — image, audio, and video-oriented workflows.
- **Document Intelligence** — document analysis and extraction workflows.
- **Training & Evaluation** — training experiment configuration, evaluation cases, and reports.
- **Model Registry** — local engine discovery and model management.
- **Deep Research** — research workflows and source-backed results.
- **Dataset Manager** — managed dataset workflows.
- **Performance & Settings** — engine status, runtime configuration, and performance monitoring.

## Local Model Ecosystem

The project is designed to integrate with self-hosted tools and open-weight model runtimes, including:

- Ollama
- vLLM
- ComfyUI
- Whisper-based speech recognition
- Kokoro text-to-speech
- FFmpeg media processing

The availability of individual capabilities depends on whether the corresponding local engine is installed, running, and configured. The application reports unavailable engines rather than pretending that a model is online.

## Architecture Overview

- A browser-based workspace provides the user interface.
- A server layer coordinates model routing, agent tasks, retrieval, document processing, and media workflows.
- Local model services perform inference when configured.
- The RAG workflow supports document ingestion, chunk retrieval, and source-grounded responses.
- The project includes authentication, request validation, runtime status checks, and security-related middleware.

## Repository Structure

```text
src/
  components/   Workspace views and user-interface components
  contexts/     Shared application contexts
  data/         Seed data and starter examples
  db/           Database-related modules
  lib/          Shared application utilities
  middleware/   Request and authentication middleware
  server/       Model, agent, RAG, training, and platform services
  services/     Client-side service integrations
  types/        Shared TypeScript types
  utils/        AI, routing, math, and security utilities

backend/
  app/          Separate backend application
  alembic/      Database migration setup
  requirements.txt
```

## Run Locally

### Requirements

- A supported Node.js runtime and npm
- Python environment for the separate backend components, when used
- Local model runtimes for the inference features you want to enable
- Hardware resources appropriate for the selected models

### Start the main application

```bash
npm install
```

Create a local `.env.local` or `.env` file as required by the service being configured. Do not commit API keys, passwords, tokens, or private connection strings.

Start the development server:

```bash
npm run dev
```

The development server normally opens at `http://localhost:3000`.

### Local inference

Install and start only the local engines you intend to use. Then open the Model Registry / Settings area to review the detected engine status and configure the runtime endpoints.

If no compatible local inference engine is reachable, the application can still expose its workspace and built-in deterministic utilities, but it cannot provide live inference from an unavailable model.

## Security Notes

- Keep secrets in local environment files and never commit them.
- Review model and tool permissions before enabling agent actions.
- Run local inference services only on trusted interfaces and networks.
- Review generated code and model output before using it in important environments.

## Current Status

This repository contains an evolving application prototype. Some integrations require local services, database configuration, model files, or environment variables before they can run end to end. A feature appearing in the interface does not mean its external engine is already installed or online.

---

**Repository:** [denishkanani/Bharaat-AI](https://github.com/denishkanani/Bharaat-AI)
