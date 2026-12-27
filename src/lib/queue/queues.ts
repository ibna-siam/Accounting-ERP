import { Queue, type JobsOptions } from "bullmq";
import { z } from "zod";
import { createRedisConnection } from "./connection";

export const QUEUE_NAMES = {
  SYSTEM_DIAGNOSTICS: "system-diagnostics",
} as const;

export const DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: {
    type: "exponential",
    delay: 1000,
  },
  removeOnComplete: { count: 100 },
  removeOnFail: { count: 500 },
};

export const diagnosticsJobSchema = z.object({
  correlationId: z.string().min(1),
  requestedAt: z.string().datetime(),
  source: z.string().min(1),
});

export type DiagnosticsJobPayload = z.infer<typeof diagnosticsJobSchema>;

export function createDiagnosticsQueue() {
  return new Queue<DiagnosticsJobPayload>(QUEUE_NAMES.SYSTEM_DIAGNOSTICS, {
    connection: createRedisConnection(),
    defaultJobOptions: DEFAULT_JOB_OPTIONS,
  });
}
