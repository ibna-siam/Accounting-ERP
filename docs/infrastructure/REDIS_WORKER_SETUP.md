# Redis & BullMQ Worker Setup

**Phase:** Phase 3  
**Date:** 2026-12-21  

---

## 1. Architecture
- **Connection ([connection.ts](file:///d:/Project/Accounting%20ERP/src/lib/queue/connection.ts)):** `ioredis` configured with `maxRetriesPerRequest: null` (required by BullMQ) and `lazyConnect: true` for safe health probing.
- **Queues ([queues.ts](file:///d:/Project/Accounting%20ERP/src/lib/queue/queues.ts)):** Defines `QUEUE_NAMES.SYSTEM_DIAGNOSTICS`, exponential backoff retry defaults (`3` attempts, `1000ms` initial delay), and Zod payload validation (`diagnosticsJobSchema`).
- **Standalone Worker ([worker.ts](file:///d:/Project/Accounting%20ERP/src/lib/queue/worker.ts)):** Runs outside the Next.js request lifecycle (intended for Railway/Render) with `SIGINT`/`SIGTERM` graceful shutdown and structured JSON logging.

## 2. Manual Setup Required
- Provision a managed Redis instance (e.g., Upstash / Railway Redis / Render Key Value) and set `REDIS_URL` in `.env` and worker hosting environment variables.
