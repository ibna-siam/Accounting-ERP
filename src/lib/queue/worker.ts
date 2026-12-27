import { Worker, type Job } from "bullmq";
import { logger } from "../logger";
import { createRedisConnection } from "./connection";
import { diagnosticsJobSchema, QUEUE_NAMES, type DiagnosticsJobPayload } from "./queues";

export async function processDiagnosticsJob(job: Job<DiagnosticsJobPayload>) {
  const parsed = diagnosticsJobSchema.safeParse(job.data);
  if (!parsed.success) {
    throw new Error(`Invalid job payload: ${parsed.error.message}`);
  }
  logger.info("Processed diagnostics job", {
    module: "worker",
    jobId: job.id,
    correlationId: parsed.data.correlationId,
    source: parsed.data.source,
  });
  return { ok: true, processedAt: new Date().toISOString() };
}

export function startWorker() {
  const worker = new Worker<DiagnosticsJobPayload>(
    QUEUE_NAMES.SYSTEM_DIAGNOSTICS,
    processDiagnosticsJob,
    {
      connection: createRedisConnection(),
      concurrency: 5,
    }
  );

  worker.on("completed", (job) => {
    logger.info("BullMQ job completed", { module: "worker", jobId: job.id });
  });

  worker.on("failed", (job, err) => {
    logger.error("BullMQ job failed", {
      module: "worker",
      jobId: job?.id,
      error: err.message,
    });
  });

  return worker;
}

if (require.main === module) {
  logger.info("Starting standalone BullMQ worker", { module: "worker" });
  const worker = startWorker();
  const shutdown = async () => {
    logger.info("Shutting down BullMQ worker", { module: "worker" });
    await worker.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
