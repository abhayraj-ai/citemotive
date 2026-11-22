import { z } from "zod";
import { executionResultSchema } from "../audit-execution-contract.ts";
import { createAuditExecutionClient, executionAttemptSchema, ExecutionClientError } from "./audit-execution-client.ts";
import { ApiError, opaqueId } from "./http.ts";
import type { InquiryLease } from "./inquiries.ts";
import type { Database } from "./operator-auth.ts";

const SCOPE = "POST:/api/v1/audits";
const notErasing = `NOT EXISTS (SELECT 1 FROM cm_deletion_records d WHERE d.scope_type='audit' AND d.scope_id=cm_idempotency_records.resource_id AND d.authorized_by IS NOT NULL AND d.state!='requested')`;
const base = { version: z.literal("audit-checkpoint-v1"), auditId: z.string().regex(/^[a-f0-9]{32}$/), attempt: executionAttemptSchema };
const checkpointSchema = z.discriminatedUnion("phase", [
  z.object({ ...base, phase: z.literal("prepared") }).strict(),
  z.object({ ...base, phase: z.literal("dispatched") }).strict(),
  z.object({ ...base, phase: z.literal("result"), result: executionResultSchema }).strict(),
  z.object({ ...base, phase: z.literal("refused"), dispatchState: z.enum(["not_dispatched", "not_started"]) }).strict(),
]);
type Checkpoint = z.infer<typeof checkpointSchema>;
type ExecutionClient = Pick<ReturnType<typeof createAuditExecutionClient>, "prepare" | "execute">;
export type AuditExecutionRecoveryContext = { environment: "isolated-local"; db: Database; client: ExecutionClient; now?: () => number };
type Row = { response_json: string | null; response_status: number | null; resource_type: string | null; resource_id: string | null };
const unavailable = () => new ApiError(503, "AUDIT_UNAVAILABLE", "The audit execution could not be recovered. No automatic replacement scan was started.", { retryable: true });
const uncertain = () => new ApiError(503, "AUDIT_EXECUTION_UNCERTAIN", "The scan may have started, but its result is unavailable. Retrying this request will not start another scan.", { retryable: false });
const refused = () => new ApiError(503, "AUDIT_EXECUTION_NOT_STARTED", "This scan did not start. No replacement scan was attempted.", { retryable: false });

function validate(value: unknown, origin: string): Checkpoint {
  const checkpoint = checkpointSchema.parse(value), { attempt } = checkpoint;
  if (attempt.input.websiteUrl !== origin || attempt.input.expiresAt <= attempt.issuedAt || attempt.input.expiresAt - attempt.issuedAt > 20000)
    throw unavailable();
  if (checkpoint.phase === "result") {
    const result = checkpoint.result, checked = Date.parse(result.checkedAt);
    if (result.websiteUrl !== origin || checked < attempt.issuedAt - 5000 || checked > attempt.input.expiresAt + 5000 ||
        result.sources.some(source => source.observedAt !== null && Date.parse(source.observedAt) < attempt.issuedAt - 5000)) throw unavailable();
  }
  return checkpoint;
}
function serialized(checkpoint: Checkpoint) {
  const raw = JSON.stringify(checkpoint);
  if (new TextEncoder().encode(raw).byteLength > 73728) throw unavailable();
  return raw;
}

// This local-only coordinator owns no public route, quota or reservation policy.
// Call only after acquiring an existing audit reservation. Do not use the
// synthetic creation handler's automatic rescan behavior with a real client.
export async function recoverAuditExecution(c: AuditExecutionRecoveryContext, lease: InquiryLease, origin: string, signal?: AbortSignal) {
  const now = () => {
    const time = (c.now ?? Date.now)();
    if (!Number.isSafeInteger(time) || time < 0) throw unavailable();
    return time;
  };
  try {
    if (c.environment !== "isolated-local" || !/^[a-f0-9]{32}$/.test(lease.id) || !Number.isSafeInteger(lease.generation) || lease.generation < 1) throw unavailable();
    const time = now();
    const row = await c.db.prepare(`SELECT response_json,response_status,resource_type,resource_id FROM cm_idempotency_records
      WHERE id=? AND scope=? AND lease_generation=? AND state='reserved' AND lease_until>? AND expires_at>? AND ${notErasing}`)
      .bind(lease.id, SCOPE, lease.generation, time, time).first<Row>();
    if (!row || row.response_status !== null) throw unavailable();
    let raw = row.response_json;
    let checkpoint: Checkpoint;
    if (raw !== null) {
      if (new TextEncoder().encode(raw).byteLength > 73728) throw unavailable();
      checkpoint = validate(JSON.parse(raw), origin);
      if (row.resource_type !== "audit" || row.resource_id !== checkpoint.auditId) throw unavailable();
    } else {
      if (row.resource_type !== null || row.resource_id !== null || signal?.aborted) throw unavailable();
      checkpoint = validate({ version: "audit-checkpoint-v1", auditId: opaqueId(), phase: "prepared", attempt: c.client.prepare(origin) }, origin);
      const next = serialized(checkpoint), stamp = now();
      const saved = await c.db.prepare(`UPDATE cm_idempotency_records SET response_json=?,resource_type='audit',resource_id=?
        WHERE id=? AND scope=? AND lease_generation=? AND state='reserved' AND lease_until>? AND expires_at>?
        AND response_json IS NULL AND response_status IS NULL AND resource_type IS NULL AND resource_id IS NULL RETURNING id`)
        .bind(next, checkpoint.auditId, lease.id, SCOPE, lease.generation, stamp, stamp).first();
      if (!saved) throw unavailable();
      raw = next;
    }
    const transition = async (next: Checkpoint) => {
      const nextRaw = serialized(validate(next, origin)), stamp = now();
      const updated = await c.db.prepare(`UPDATE cm_idempotency_records SET response_json=?
        WHERE id=? AND scope=? AND lease_generation=? AND state='reserved' AND lease_until>? AND expires_at>?
        AND response_json=? AND response_status IS NULL AND resource_type='audit' AND resource_id=? AND ${notErasing} RETURNING id`)
        .bind(nextRaw, lease.id, SCOPE, lease.generation, stamp, stamp, raw, checkpoint.auditId).first();
      if (!updated) throw unavailable();
      raw = nextRaw; checkpoint = next;
    };
    if (checkpoint.phase === "result") return { auditId: checkpoint.auditId, result: checkpoint.result, checkpoint: raw! };
    if (checkpoint.phase === "dispatched") throw uncertain();
    if (checkpoint.phase === "refused") throw refused();
    const prepared = checkpoint;
    if (signal?.aborted || prepared.attempt.input.expiresAt <= now()) {
      await transition({ ...prepared, phase: "refused", dispatchState: "not_dispatched" });
      throw refused();
    }
    // Acknowledgment is mandatory. An ambiguous write is never permission to send.
    await transition({ ...prepared, phase: "dispatched" });
    let result: z.infer<typeof executionResultSchema>;
    try { result = await c.client.execute(prepared.attempt, signal); }
    catch (error) {
      if (error instanceof ExecutionClientError && error.dispatchState !== "uncertain") {
        await transition({ ...prepared, phase: "refused", dispatchState: error.dispatchState });
        throw refused();
      }
      throw uncertain();
    }
    await transition({ ...prepared, phase: "result", result });
    return { auditId: prepared.auditId, result, checkpoint: raw! };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw unavailable();
  }
}
