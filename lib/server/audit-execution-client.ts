import { z } from "zod";
import { executionInputSchema, executionResultSchema, executionPath } from "../audit-execution-contract.ts";

const id = z.string().regex(/^[a-f0-9]{32}$/);
export const executionAttemptSchema = z.object({ input: executionInputSchema, nonce: id, issuedAt: z.number().int().positive().safe() }).strict();
export type ExecutionAttempt = z.infer<typeof executionAttemptSchema>;
const successSchema = z.object({ version: z.literal("audit-execution-v1"), requestId: id, data: executionResultSchema }).strict();
const errorSchema = z.object({ error: z.object({ code: z.string().regex(/^[A-Z_]{1,50}$/), message: z.string().max(200) }).strict() }).strict();
const notStarted: Record<string, number> = {
  EXECUTION_INPUT: 400, EXECUTION_UNAUTHORIZED: 401, EXECUTION_EXPIRED: 401,
  EXECUTION_NOT_FOUND: 404, EXECUTION_METHOD: 405, EXECUTION_BUSY: 429, EXECUTION_QUOTA: 429,
};
export class ExecutionClientError extends Error {
  code: string; dispatchState: "not_dispatched" | "not_started" | "uncertain"; retryAfter?: number;
  constructor(code: string, dispatchState: ExecutionClientError["dispatchState"], retryAfter?: number) {
    super("The audit execution result is unavailable."); this.name = "ExecutionClientError";
    this.code = code; this.dispatchState = dispatchState; this.retryAfter = retryAfter;
  }
}
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
const randomId = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const encode = (value: string) => new TextEncoder().encode(value);
type ClientConfig = {
  environment: "isolated-local"; endpoint: string; keyId: string; key: Uint8Array;
  now?: () => number; fetcher?: (request: Request) => Promise<Response>;
};

// Trusted configuration alone selects the destination/key. No Node APIs or
// runtime bindings; this module is not imported by any active application route.
export function createAuditExecutionClient(config: ClientConfig) {
  let endpoint: URL;
  try { endpoint = new URL(config.endpoint); } catch { throw new ExecutionClientError("CLIENT_CONFIGURATION", "not_dispatched"); }
  const localHttp = endpoint.protocol === "http:" && endpoint.hostname === "127.0.0.1" && !!endpoint.port;
  if (config.environment !== "isolated-local" || (endpoint.protocol !== "https:" && !localHttp) || endpoint.username || endpoint.password ||
      endpoint.pathname !== executionPath || endpoint.search || endpoint.hash || endpoint.href !== config.endpoint ||
      !/^[a-z0-9-]{1,32}$/.test(config.keyId) || !(config.key instanceof Uint8Array) || config.key.byteLength < 32 || config.key.byteLength > 64)
    throw new ExecutionClientError("CLIENT_CONFIGURATION", "not_dispatched");
  const target = endpoint.href, keyId = config.keyId, key = new Uint8Array(config.key);
  const now = config.now ?? Date.now, fetcher = config.fetcher ?? (request => fetch(request));
  return Object.freeze({
    prepare(websiteUrl: string, durationMs = 20000): ExecutionAttempt {
      const issuedAt = now();
      if (!Number.isSafeInteger(issuedAt) || !Number.isInteger(durationMs) || durationMs < 1 || durationMs > 20000)
        throw new ExecutionClientError("EXECUTION_INPUT", "not_dispatched");
      const parsed = executionInputSchema.safeParse({ version: "audit-execution-v1", requestId: randomId(), websiteUrl, expiresAt: issuedAt + durationMs });
      if (!parsed.success) throw new ExecutionClientError("EXECUTION_INPUT", "not_dispatched");
      // The owning app must persist this identity before execute().
      return Object.freeze({ input: Object.freeze(parsed.data), nonce: randomId(), issuedAt });
    },
    async execute(attempt: ExecutionAttempt, signal?: AbortSignal) {
      const parsed = executionAttemptSchema.safeParse(attempt), time = now();
      if (!parsed.success || !Number.isSafeInteger(time) || parsed.data.issuedAt > time + 5000 ||
          parsed.data.input.expiresAt <= time || parsed.data.input.expiresAt <= parsed.data.issuedAt ||
          parsed.data.input.expiresAt - parsed.data.issuedAt > 20000 || signal?.aborted)
        throw new ExecutionClientError("EXECUTION_NOT_DISPATCHED", "not_dispatched");
      const snapshot = parsed.data, body = JSON.stringify(snapshot.input);
      let signature: string;
      try {
        const digest = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encode(body))));
        const signingKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
        signature = hex(new Uint8Array(await crypto.subtle.sign("HMAC", signingKey,
          encode(["audit-execution-v1", "POST", executionPath, keyId, String(snapshot.issuedAt), snapshot.nonce, digest].join("\n")))));
      } catch { throw new ExecutionClientError("CLIENT_SIGNING", "not_dispatched"); }
      const remaining = Math.min(21000, snapshot.input.expiresAt - now() + 1000);
      if (remaining <= 1000 || signal?.aborted) throw new ExecutionClientError("EXECUTION_NOT_DISPATCHED", "not_dispatched");
      const controller = new AbortController(), end = performance.now() + remaining;
      const cancel = () => controller.abort();
      signal?.addEventListener("abort", cancel, { once: true });
      let response: Response | undefined, reader: ReadableStreamDefaultReader<Uint8Array> | undefined, timer: ReturnType<typeof setTimeout> | undefined;
      const interrupted = new Promise<never>((_, reject) => {
        controller.signal.addEventListener("abort", () => reject(new ExecutionClientError("EXECUTION_INTERRUPTED", "uncertain")), { once: true });
        timer = setTimeout(cancel, remaining);
      });
      void interrupted.catch(() => {});
      try {
        if (signal?.aborted) throw new ExecutionClientError("EXECUTION_NOT_DISPATCHED", "not_dispatched");
        const request = new Request(target, { method: "POST", redirect: "manual", credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer", signal: controller.signal,
          headers: { "content-type": "application/json", "x-citemotive-key-id": keyId, "x-citemotive-issued-at": String(snapshot.issuedAt),
            "x-citemotive-nonce": snapshot.nonce, "x-citemotive-signature": signature }, body });
        // Exactly one dispatch; no redirect following or automatic retry.
        const pending = fetcher(request).then(result => {
          if (controller.signal.aborted) { void result.body?.cancel().catch(() => {}); throw new ExecutionClientError("EXECUTION_INTERRUPTED", "uncertain"); }
          return result;
        });
        response = await Promise.race([pending, interrupted]);
        if (response.redirected || response.url !== target || (response.status >= 300 && response.status < 400) ||
            response.headers.get("content-type")?.split(";", 1)[0].trim() !== "application/json" || response.headers.has("content-encoding") || !response.body)
          throw new ExecutionClientError("EXECUTION_RESPONSE", "uncertain");
        const length = response.headers.get("content-length");
        if (length !== null && (!/^\d+$/.test(length) || Number(length) > 65536)) throw new ExecutionClientError("EXECUTION_RESPONSE", "uncertain");
        reader = response.body.getReader(); const chunks: Uint8Array[] = []; let total = 0;
        while (true) {
          const chunk = await Promise.race([reader.read(), interrupted]);
          if (chunk.done) break;
          total += chunk.value.byteLength;
          if (total > 65536 || performance.now() >= end) throw new ExecutionClientError("EXECUTION_RESPONSE", "uncertain");
          chunks.push(chunk.value);
        }
        if (performance.now() >= end || signal?.aborted) throw new ExecutionClientError("EXECUTION_INTERRUPTED", "uncertain");
        const data = new Uint8Array(total); let offset = 0;
        for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.byteLength; }
        const decoded: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data));
        if (response.status !== 200) {
          const error = errorSchema.safeParse(decoded);
          if (!error.success) throw new ExecutionClientError("EXECUTION_RESPONSE", "uncertain");
          const code = error.data.error.code, retryHeader = response.headers.get("retry-after") ?? "";
          const retryAfter = /^\d{1,5}$/.test(retryHeader) && Number(retryHeader) >= 1 && Number(retryHeader) <= 86400 ? Number(retryHeader) : undefined;
          throw new ExecutionClientError(code, notStarted[code] === response.status ? "not_started" : "uncertain", retryAfter);
        }
        const result = successSchema.parse(decoded);
        if (result.requestId !== snapshot.input.requestId || result.data.websiteUrl !== snapshot.input.websiteUrl ||
            Date.parse(result.data.checkedAt) < snapshot.issuedAt - 5000 || Date.parse(result.data.checkedAt) > now() + 5000 ||
            result.data.sources.some(source => source.observedAt && Date.parse(source.observedAt) < snapshot.issuedAt - 5000))
          throw new ExecutionClientError("EXECUTION_RESPONSE", "uncertain");
        return result.data;
      } catch (error) {
        if (error instanceof ExecutionClientError) throw error;
        throw new ExecutionClientError("EXECUTION_UNAVAILABLE", "uncertain");
      } finally {
        clearTimeout(timer); signal?.removeEventListener("abort", cancel); controller.abort();
        if (reader) { void reader.cancel().catch(() => {}); try { reader.releaseLock(); } catch {} }
        else if (response) void response.body?.cancel().catch(() => {});
      }
    },
  });
}
